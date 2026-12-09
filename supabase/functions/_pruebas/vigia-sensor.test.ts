// =====================================================================
// J.A.R.V.I.S. · Pruebas del sensor de las bases (Fase 6C parte 2)
// Autor: Maldonado Jorge Matias
// =====================================================================

import { assert, assertEquals, assertFalse, assertThrows } from "jsr:@std/assert@1.0.13";
import { cifrar, derivarClaves } from "../_compartido/cifrado.ts";
import { usarClavesDePrueba } from "../_compartido/seudonimos.ts";
import { consultarSensor, evaluarSensor, huellaToken, leerRespuesta, sqlSensor, textoAvisoSensor } from "../_compartido/vigia-sensor.ts";
import { fraseSensores } from "../_compartido/vigia-bases.ts";
import { type FilaBase, informeBases } from "../_compartido/herramientas/bases.ts";

// Clave maestra solo para pruebas (32 bytes en cero, en base64)
const MAESTRA = btoa(String.fromCharCode(...new Uint8Array(32)));
const lectura = (x: Partial<ReturnType<typeof base>> = {}) => ({ ...base(), ...x });
const base = () => ({ sin_rls: [] as string[], politicas_abiertas: [] as string[], funciones_anon: [] as string[], usuarios: 4, nuevos_24h: 0, ingresos_1h: 1 });

Deno.test("sensor: el SQL lleva solo la huella, nunca la contraseña", async () => {
  const h = await huellaToken("contraseña-secreta");
  assertEquals(h.length, 64);
  const sql = sqlSensor(h);
  assert(sql.includes(h));
  assertFalse(sql.includes("contraseña-secreta"));
  assert(sql.includes("security definer") && sql.includes("set search_path = ''"));
  assert(sql.includes("revoke all on public.jarvis_sensor_llave from public, anon, authenticated"));
  assertThrows(() => sqlSensor("'; drop table x; --"));
});

Deno.test("sensor: lectura de la respuesta, solo nombres válidos y números", () => {
  assertEquals(leerRespuesta(404, { code: "PGRST202" }).tipo, "sin_instalar");
  assertEquals(leerRespuesta(401, { code: "42501" }).tipo, "no_autorizado");
  assertEquals(leerRespuesta(500, null), { tipo: "error", motivo: "HTTP 500" });
  const r = leerRespuesta(200, { sin_rls: ["ventas", "<script>", 3], politicas_abiertas: [], funciones_anon: ["f"], usuarios: 5, nuevos_24h: -1, ingresos_1h: "x" });
  assertEquals(r, { tipo: "ok", lectura: { sin_rls: ["ventas"], politicas_abiertas: [], funciones_anon: ["f"], usuarios: 5, nuevos_24h: null, ingresos_1h: null } });
});

Deno.test("sensor: decide el estado", () => {
  const ok = (l = lectura()) => ({ tipo: "ok" as const, lectura: l });
  assertEquals(evaluarSensor(ok(), false, "2026-12-09").estado, "ok");
  const sinRls = evaluarSensor(ok(lectura({ sin_rls: ["clientes"] })), false, "2026-12-09");
  assertEquals([sinRls.estado, sinRls.graves[0].clave], ["alerta", "sinrls:clientes"]);
  const nuevos = evaluarSensor(ok(lectura({ nuevos_24h: 2 })), false, "2026-12-09");
  assertEquals([nuevos.estado, nuevos.graves[0].clave], ["alerta", "nuevos:2026-12-09"]);
  assertEquals(evaluarSensor(ok(lectura({ nuevos_24h: 2 })), true, "2026-12-09").estado, "ok"); // registro abierto: es normal
  assertEquals(evaluarSensor(ok(lectura({ politicas_abiertas: ["catalogo"] })), false, "d").estado, "aviso");
  assertEquals(evaluarSensor({ tipo: "sin_instalar" }, false, "d").estado, "sin_instalar");
  assertEquals(evaluarSensor({ tipo: "no_autorizado" }, false, "d").estado, "error");
  const t = textoAvisoSensor("Mi App", [...sinRls.graves, ...nuevos.graves]);
  assert(t.includes("Mi App") && t.includes("RLS") && t.includes("Authentication"));
});

Deno.test("sensor: la consulta manda la contraseña descifrada solo al proyecto de la app", async () => {
  const c = await derivarClaves(MAESTRA);
  usarClavesDePrueba(c);
  try {
    const guardado = await cifrar(c, "tok-123");
    const pedidos: { url: string; cuerpo: string; h: Headers }[] = [];
    const pedir = ((u: string, i: RequestInit) => {
      pedidos.push({ url: u, cuerpo: i.body as string, h: new Headers(i.headers) });
      return Promise.resolve(new Response(JSON.stringify({ sin_rls: [], politicas_abiertas: [], funciones_anon: [], usuarios: 2, nuevos_24h: 0, ingresos_1h: 0 }), { status: 200 }));
    }) as typeof fetch;
    const r = await consultarSensor("abcdefghijklmnopqrst", "sb_publishable_xyz1234567", guardado, pedir);
    assertEquals(r.tipo, "ok");
    assertEquals(pedidos[0].url, "https://abcdefghijklmnopqrst.supabase.co/rest/v1/rpc/sensor_jarvis");
    assertEquals(JSON.parse(pedidos[0].cuerpo), { token: "tok-123" });
    assertEquals(pedidos[0].h.get("authorization"), null);
    assertEquals((await consultarSensor("abcdefghijklmnopqrst", "k", "v1.basura", pedir)).tipo, "error");
  } finally {
    usarClavesDePrueba(null);
  }
});

Deno.test("sensor: resumen y herramienta solo con cantidades", () => {
  const f = fraseSensores([{ estado: "alerta", sin_rls: ["clientes"], nuevos_24h: 3 }, { estado: "error", sin_rls: [], nuevos_24h: null }])!;
  assert(f.includes("1 app con alerta") && f.includes("1 tabla sin RLS") && f.includes("3 usuarios nuevos") && f.includes("no responde"));
  assertFalse(f.includes("clientes"));
  assertEquals(fraseSensores([{ estado: "ok", sin_rls: [], nuevos_24h: 0 }]), null);
  const filas: FilaBase[] = [{ sitio_id: 1, motor: "supabase", estado: "ok", expuestas: [], protegidas: 3, vacias: 0, errores: 0, clave_servicio: false, revisado: null }];
  const inf = informeBases(filas, new Map([[1, "ventas"]]), new Date(), [
    { sitio_id: 1, estado: "alerta", sin_rls: ["clientes_secretos"], politicas_abiertas: [], funciones_anon: [], usuarios: 3, nuevos_24h: 0 },
  ]);
  const texto = JSON.stringify(inf);
  assertFalse(texto.includes("clientes_secretos"));
  assert(texto.includes('"tablas_sin_rls":1') && texto.includes('"sensores_con_alerta":1'));
});
