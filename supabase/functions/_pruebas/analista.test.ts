// =====================================================================
// J.A.R.V.I.S. · Pruebas del Analista (Fase 7A)
// Autor: Maldonado Jorge Matias
// =====================================================================
import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import {
  agrupar, type DatosVigias, debeAvisar, explicacionPorReglas, explicarConModelo, gravedadDe, hechosParaModelo,
  juntarSenales, necesitaExplicacion, SENALES, textoAviso,
} from "../_compartido/analista.ts";
import type { OpcionesGenerar, ProveedorLLM, ResultadoGenerar } from "../_compartido/llm/tipos.ts";

const vacio = (x: Partial<DatosVigias> = {}): DatosVigias => ({
  sitios: [], codigo: [], bases: [], sensores: [], registroAlterado: false, accesosRechazadosHora: 0, ...x,
});
const sitio = (id: number, x: Record<string, unknown> = {}) => ({
  id, nombre: `Ventas Secretas ${id}`, categoria: "ventas", repo: `dueno/ventas-${id}`, problema: null, seguidos: 0, ...x,
});

Deno.test("Analista: solo cuenta problemas del Guardián ya confirmados", () => {
  const s = juntarSenales(vacio({
    sitios: [
      sitio(1, { problema: "caida", seguidos: 1 }), // falta un barrido
      sitio(2, { problema: "caida", seguidos: 2 }),
      sitio(3, { problema: "cambio", seguidos: 1 }),
      sitio(4, { problema: "rarisimo", seguidos: 9 }), // desconocido: se ignora
    ],
  }));
  assertEquals(s.map((x) => `${x.activo}:${x.tipo}`), ["sitio:2:caida", "sitio:3:cambio"]);
});

Deno.test("Analista: el código se suma a la app de su repositorio; sin app, es su propio activo", () => {
  const s = juntarSenales(vacio({
    sitios: [sitio(1)],
    codigo: [
      { repo: "Dueno/Ventas-1", claves: 1, codigo_graves: 0, libs_criticas: 0, libs_altas: 3 },
      { repo: "dueno/suelto", claves: 0, codigo_graves: 2, libs_criticas: 1, libs_altas: 5 },
    ],
  }));
  assertEquals(s.map((x) => `${x.activo}:${x.tipo}`), [
    "sitio:1:clave_expuesta", "sitio:1:lib_alta", "repo:dueno/suelto:codigo_grave", "repo:dueno/suelto:lib_critica",
  ]);
  assertEquals(s[2].nombre, "suelto");
});

Deno.test("Analista: bases, sensores y Jarvis", () => {
  const s = juntarSenales(vacio({
    sitios: [sitio(1), sitio(2)],
    bases: [
      { sitio_id: 1, estado: "alerta", clave_servicio: true },
      { sitio_id: 2, estado: "alerta", clave_servicio: false },
      { sitio_id: 99, estado: "alerta", clave_servicio: true }, // app que ya no existe
    ],
    sensores: [{ sitio_id: 2, estado: "alerta" }, { sitio_id: 1, estado: "ok" }],
    registroAlterado: true,
    accesosRechazadosHora: 4, // bajo el umbral
  }));
  assertEquals(s.map((x) => `${x.activo}:${x.tipo}`), [
    "sitio:1:clave_servicio", "sitio:2:tabla_expuesta", "sitio:2:sensor_alerta", "jarvis:registro_alterado",
  ]);
  assertEquals(juntarSenales(vacio({ accesosRechazadosHora: 5 }))[0].tipo, "accesos_rechazados");
});

Deno.test("Analista: gravedad = la mayor + 10 por tipo distinto, hasta 100", () => {
  assertEquals(gravedadDe([]), 0);
  assertEquals(gravedadDe(["lento"]), 20);
  assertEquals(gravedadDe(["lento", "lento"]), 20);
  assertEquals(gravedadDe(["cambio", "lento"]), 40);
  assertEquals(gravedadDe(["registro_alterado", "accesos_rechazados"]), 100);
});

Deno.test("Analista: agrupa por activo y ordena de más grave a más leve", () => {
  const g = agrupar(juntarSenales(vacio({
    sitios: [sitio(1, { problema: "lento", seguidos: 2 }), sitio(2, { problema: "scripts", seguidos: 3 })],
    sensores: [{ sitio_id: 2, estado: "alerta" }],
  })));
  assertEquals(g.map((x) => x.activo), ["sitio:2", "sitio:1"]);
  assertEquals(g[0].tipos, ["scripts", "sensor_alerta"]);
  assertEquals(g[0].gravedad, 100);
  assertEquals(g[1].gravedad, 20);
});

Deno.test("Analista: Telegram solo con 2+ tipos o gravedad 90+, y una vez por nivel", () => {
  const base = { estado: "abierto" as const, avisado_gravedad: null };
  assertEquals(debeAvisar({ ...base, tipos: ["caida"], gravedad: 70 }), false); // una sola señal: avisa el vigía
  assertEquals(debeAvisar({ ...base, tipos: ["scripts"], gravedad: 90 }), true);
  assertEquals(debeAvisar({ ...base, tipos: ["cambio", "lento"], gravedad: 40 }), true);
  assertEquals(debeAvisar({ ...base, tipos: ["cambio", "lento"], gravedad: 40, avisado_gravedad: 40 }), false);
  assertEquals(debeAvisar({ ...base, tipos: ["caida", "cambio"], gravedad: 80, avisado_gravedad: 40 }), true);
  assertEquals(debeAvisar({ estado: "descartado", tipos: ["scripts"], gravedad: 100, avisado_gravedad: null }), false);
});

Deno.test("Analista: explica desde gravedad 50 y de nuevo si la gravedad cambia", () => {
  assertEquals(necesitaExplicacion({ estado: "abierto", gravedad: 40, explicado_gravedad: null }), false);
  assertEquals(necesitaExplicacion({ estado: "abierto", gravedad: 70, explicado_gravedad: null }), true);
  assertEquals(necesitaExplicacion({ estado: "abierto", gravedad: 70, explicado_gravedad: 70 }), false);
  assertEquals(necesitaExplicacion({ estado: "abierto", gravedad: 80, explicado_gravedad: 70 }), true);
  assertEquals(necesitaExplicacion({ estado: "resuelto", gravedad: 80, explicado_gravedad: null }), false);
});

Deno.test("Analista: la explicación por reglas siempre está y nombra la urgencia", () => {
  const t = explicacionPorReglas({ nombre: "Caja", tipos: ["scripts", "cambio"], gravedad: 100 });
  assert(t.startsWith("Caja: "));
  assert(t.includes(SENALES.scripts.texto));
  assert(t.includes("urgente"));
  assert(textoAviso({ nombre: "Caja", gravedad: 100, explicacion: t }).includes("gravedad 100/100"));
});

Deno.test("Analista: a Gemini no le llega el nombre, la dirección ni el repositorio", async () => {
  const datos = vacio({
    sitios: [sitio(7, { problema: "redirige", seguidos: 2, repo: "dueno/caja-secreta" })],
    codigo: [{ repo: "dueno/caja-secreta", claves: 1, codigo_graves: 0, libs_criticas: 0, libs_altas: 0 }],
  });
  const [g] = agrupar(juntarSenales(datos));
  const hechos = JSON.stringify(hechosParaModelo(g));
  for (const prohibido of ["Ventas Secretas", "caja-secreta", "dueno/", "http"]) {
    assert(!hechos.toLowerCase().includes(prohibido.toLowerCase()), `se filtró: ${prohibido}`);
  }
  assert(hechos.includes("[APP_1]"));

  let visto = "";
  const proveedor: ProveedorLLM = {
    nombre: "falso", modelo: "falso",
    generar(op: OpcionesGenerar): Promise<ResultadoGenerar> {
      visto = op.sistema + JSON.stringify(op.contenidos);
      return Promise.resolve({ partes: [], texto: "  [APP_1] fue redirigida y además expone una clave.  ", llamadas: [] });
    },
  };
  const t = await explicarConModelo(g, proveedor);
  assertEquals(t, "Ventas Secretas 7 fue redirigida y además expone una clave.");
  assert(!visto.includes("Ventas Secretas") && !visto.includes("caja-secreta"));
});

Deno.test("Analista: si Gemini falla o no responde, devuelve null (quedan las reglas)", async () => {
  const [g] = agrupar(juntarSenales(vacio({ registroAlterado: true })));
  assertEquals(hechosParaModelo(g).activo, "Jarvis (el asistente)");
  const falla: ProveedorLLM = { nombre: "f", modelo: "f", generar: () => Promise.reject(new Error("429")) };
  const mudo: ProveedorLLM = { nombre: "m", modelo: "m", generar: () => Promise.resolve({ partes: [], texto: " ", llamadas: [] }) };
  const consola = console.error;
  console.error = () => {};
  try {
    assertEquals(await explicarConModelo(g, falla), null);
  } finally {
    console.error = consola;
  }
  assertEquals(await explicarConModelo(g, mudo), null);
});

Deno.test("Respuesta: manuales sin repetir (máx. 6) y catálogo según el incidente", async () => {
  const { MANUALES, medidasPara, pasosPara } = await import("../_compartido/respuesta.ts");
  for (const t of Object.keys(SENALES)) assert(MANUALES[t as keyof typeof MANUALES]?.length, `falta el manual de ${t}`);
  const p = pasosPara(["scripts", "cambio", "caida", "inventado"]);
  assertEquals(p.length, 6);
  assertEquals(p[0], MANUALES.scripts[0]);
  assertEquals(new Set(p).size, p.length);
  assertEquals(medidasPara({ tipos: ["registro_alterado"], sitio_id: null }), ["cerrar_sesiones"]);
  assertEquals(medidasPara({ tipos: ["scripts", "sensor_alerta"], sitio_id: 3 }), ["aprobar_version", "silenciar_app"]);
  assertEquals(medidasPara({ tipos: ["caida"], sitio_id: 3 }), ["silenciar_app"]);
  assertEquals(medidasPara({ tipos: ["clave_expuesta"], sitio_id: null }), []);
});
