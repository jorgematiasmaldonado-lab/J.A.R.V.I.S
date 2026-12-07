// =====================================================================
// J.A.R.V.I.S. · Pruebas del vigía del código (Fase 6B)
// Autor: Maldonado Jorge Matias
// =====================================================================

import { assert, assertEquals, assertFalse } from "jsr:@std/assert@1.0.13";
import { fraseResumen, type Lecturas, nuevosGraves, resumirRepo, textoAviso } from "../_compartido/vigia-codigo.ts";
import { type FilaCodigo, informeCodigo } from "../_compartido/herramientas/codigo.ts";
import { gravedadDe } from "../_compartido/github.ts";

const vacio = (): Lecturas => ({
  librerias: { fuente: "ok", avisos: [] }, claves: { fuente: "ok", avisos: [] }, codigo: { fuente: "ok", avisos: [] }, revisor: null,
});

Deno.test("vigía del código: gravedades de GitHub normalizadas", () => {
  assertEquals(gravedadDe("critical"), "critica");
  assertEquals(gravedadDe("high"), "alta");
  assertEquals(gravedadDe("error"), "alta");
  assertEquals(gravedadDe("moderate"), "media");
  assertEquals(gravedadDe("warning"), "media");
  assertEquals(gravedadDe("note"), "baja");
  assertEquals(gravedadDe(undefined), "baja");
});

Deno.test("vigía del código: repositorio limpio queda en ok, sin detalle", () => {
  const r = resumirRepo(vacio());
  assertEquals(r.estado, "ok");
  assertEquals(r.detalle, null);
  assertEquals(r.graves, []);
});

Deno.test("vigía del código: clave expuesta y librería crítica son graves; lo demás, aviso", () => {
  const l = vacio();
  l.claves = { fuente: "ok", avisos: [{ numero: 4, tipo: "Google API Key" }] };
  l.librerias = { fuente: "ok", avisos: [
    { numero: 1, gravedad: "critica", paquete: "lodash" }, { numero: 2, gravedad: "alta", paquete: "x" }, { numero: 3, gravedad: "baja", paquete: "y" },
  ] };
  l.codigo = { fuente: "ok", avisos: [{ numero: 7, gravedad: "alta", regla: "XSS" }, { numero: 8, gravedad: "media", regla: "z" }] };
  const r = resumirRepo(l);
  assertEquals(r.estado, "alerta");
  assertEquals([r.claves, r.libs_criticas, r.libs_altas, r.libs_otras, r.codigo_graves, r.codigo_otros], [1, 1, 1, 1, 1, 1]);
  assertEquals(r.graves.map((g) => g.clave), ["clave:4", "lib:1"]);
  assert(r.detalle!.includes("1 clave expuesta"));
  assert(r.detalle!.includes("3 librerías con fallas (1 crítica)"));

  const solo = vacio();
  solo.codigo = { fuente: "ok", avisos: [{ numero: 9, gravedad: "alta", regla: "r" }] };
  assertEquals(resumirRepo(solo).estado, "aviso");
  assertEquals(resumirRepo(solo).graves, []);
});

Deno.test("vigía del código: repositorio privado con el revisor diario en falla = clave posible", () => {
  const l = vacio();
  l.claves = { fuente: "apagado", avisos: [] };
  l.codigo = { fuente: "apagado", avisos: [] };
  l.revisor = { fuente: "ok", avisos: [{ corrida: 555, resultado: "encontro", fecha: "2026-12-07T10:00:00Z" }] };
  const r = resumirRepo(l);
  assertEquals(r.estado, "alerta");
  assertEquals(r.claves, 1);
  assertEquals(r.graves[0].clave, "accion:555");
  l.revisor = { fuente: "ok", avisos: [{ corrida: 556, resultado: "limpio", fecha: "" }] };
  assertEquals(resumirRepo(l).estado, "ok");
});

Deno.test("vigía del código: sin nada activado o sin permiso del token → sin_datos", () => {
  const apagado: Lecturas = {
    librerias: { fuente: "apagado", avisos: [] }, claves: { fuente: "apagado", avisos: [] }, codigo: { fuente: "apagado", avisos: [] }, revisor: null,
  };
  const r = resumirRepo(apagado);
  assertEquals(r.estado, "sin_datos");
  assert(r.detalle!.includes("sin revisiones activadas"));
  const sinPermiso = vacio();
  sinPermiso.claves = { fuente: "sin_permiso", avisos: [] };
  const s = resumirRepo(sinPermiso);
  assertEquals(s.estado, "sin_datos");
  assert(s.detalle!.includes("faltan permisos"));
});

Deno.test("vigía del código: avisa una sola vez por grave", () => {
  const l = vacio();
  l.claves = { fuente: "ok", avisos: [{ numero: 1, tipo: "a" }, { numero: 2, tipo: "b" }] };
  const g = resumirRepo(l).graves;
  assertEquals(nuevosGraves(g, []).length, 2);
  assertEquals(nuevosGraves(g, ["clave:1"]).map((x) => x.clave), ["clave:2"]);
  assertEquals(nuevosGraves(g, ["clave:1", "clave:2"]), []);
});

Deno.test("vigía del código: el aviso de Telegram dice qué hacer y nunca trae la clave", () => {
  const l = vacio();
  l.claves = { fuente: "ok", avisos: [{ numero: 1, tipo: "GitHub Personal Access Token" }] };
  l.librerias = { fuente: "ok", avisos: Array.from({ length: 7 }, (_, i) => ({ numero: i + 10, gravedad: "critica" as const, paquete: `p${i}` })) };
  const t = textoAviso("usuario/app", resumirRepo(l).graves);
  assert(t.startsWith("🔴 Vigía del código: usuario/app"));
  assert(t.includes("Revoque esa clave YA"));
  assert(t.includes("Claude Code"));
  assert(t.includes("y 3 más"));
});

Deno.test("vigía del código: la frase del resumen lleva solo cantidades", () => {
  const f = (estado: string, extra: Partial<FilaCodigo> = {}) => ({
    estado, claves: 0, libs_criticas: 0, libs_altas: 0, libs_otras: 0, codigo_graves: 0, codigo_otros: 0, fuentes: { librerias: "ok" }, ...extra,
  }) as Parameters<typeof fraseResumen>[0][number];
  assertEquals(fraseResumen([f("ok"), f("ok")]), null);
  const frase = fraseResumen([f("ok"), f("alerta", { claves: 1 }), f("aviso", { libs_altas: 2, codigo_otros: 1 })])!;
  assertEquals(frase, "Vigía del código: 2 repositorios con avisos (1 clave expuesta, 2 librerías con fallas, 1 aviso de código). El detalle está en Guardián.");
  assert(fraseResumen([f("sin_datos", { fuentes: { claves: "sin_permiso" } } as Partial<FilaCodigo>)])!.includes("faltan permisos"));
});

Deno.test("estado_codigo: al modelo no le llegan nombres de repositorios", () => {
  const fila = (repo: string, estado: string, extra: Partial<FilaCodigo> = {}): FilaCodigo => ({
    repo, privado: false, estado, claves: 0, libs_criticas: 0, libs_altas: 0, libs_otras: 0, codigo_graves: 0, codigo_otros: 0,
    fuentes: {}, revisado: "2026-12-07T10:00:00Z", ...extra,
  });
  const filas = [
    fila("dueno/hotdog-ventas", "alerta", { claves: 1 }), fila("dueno/caja-ventas", "ok"),
    fila("dueno/proyecto-secreto", "aviso", { libs_altas: 2, privado: true }), fila("dueno/otro", "ok"),
  ];
  const cat = new Map([["dueno/hotdog-ventas", "ventas"], ["dueno/caja-ventas", "ventas"]]);
  const inf = informeCodigo(filas, cat, new Date("2026-12-07T10:30:00Z"));
  const texto = JSON.stringify(inf);
  for (const n of ["hotdog", "caja", "secreto", "dueno"]) assertFalse(texto.includes(n), n);
  assertEquals(inf.con_alerta, 1);
  assertEquals(inf.revisado_hace_min, 30);
  const detalle = inf.detalle as { repositorio: string }[];
  assertEquals(detalle.map((d) => d.repositorio), ["VENTAS 1", "REPOSITORIO 1"]);
});

// ---------------------------------------------------------------------
// Lectores de GitHub contra un servidor de prueba local
// ---------------------------------------------------------------------
Deno.test("github: los avisos de claves descartan el valor y se distinguen apagado / sin permiso", async () => {
  const ac = new AbortController();
  const pedidos: string[] = [];
  const srv = Deno.serve({ hostname: "127.0.0.1", port: 0, signal: ac.signal, onListen: () => {} }, (req) => {
    const u = new URL(req.url);
    pedidos.push(req.method + " " + u.pathname + u.search);
    const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json" } });
    if (u.pathname === "/repos/d/a/secret-scanning/alerts") {
      return json([{ number: 3, secret_type: "google_api_key", secret_type_display_name: "Google API Key", secret: "AIzaVALORFALSOQUENOSEDEBEVER" }]);
    }
    if (u.pathname === "/repos/d/a/dependabot/alerts") return json([{ number: 1, security_advisory: { severity: "critical" }, dependency: { package: { name: "lodash" } } }]);
    if (u.pathname === "/repos/d/a/code-scanning/alerts") return json({ message: "no analysis found" }, 404);
    if (u.pathname === "/repos/d/b/dependabot/alerts") return json({ message: "Resource not accessible by personal access token" }, 403);
    if (u.pathname === "/repos/d/b/secret-scanning/alerts") return json({ message: "Secret scanning is disabled on this repository." }, 404);
    if (u.pathname === "/repos/d/b/code-scanning/alerts") return json({ message: "Advanced Security must be enabled" }, 403);
    if (u.pathname === "/repos/d/b/actions/workflows/revisar-claves.yml/runs") {
      return json({ total_count: 1, workflow_runs: [{ id: 99, conclusion: "failure", updated_at: "2026-12-07T09:20:00Z" }] });
    }
    return json({ message: "Not Found" }, 404);
  });
  const puerto = (srv.addr as Deno.NetAddr).port;
  Deno.env.set("GITHUB_TOKEN", "token-de-prueba");
  Deno.env.set("GITHUB_API_URL", `http://127.0.0.1:${puerto}`);
  try {
    const { leerRepo, resumirRepo } = await import("../_compartido/vigia-codigo.ts");
    const a = await leerRepo("d/a", false);
    assertEquals(a.claves, { fuente: "ok", avisos: [{ numero: 3, tipo: "Google API Key" }] });
    assertFalse(JSON.stringify(a).includes("VALORFALSO"));
    assertEquals(a.codigo.fuente, "apagado");
    assertEquals(a.revisor, null);
    assertEquals(resumirRepo(a).estado, "alerta");
    assert(pedidos.some((p) => p.includes("secret-scanning/alerts?state=open") && p.includes("hide_secret=true")));

    const b = await leerRepo("d/b", true);
    assertEquals(b.librerias.fuente, "sin_permiso");
    assertEquals(b.claves.fuente, "apagado");
    assertEquals(b.codigo.fuente, "apagado");
    assertEquals(b.revisor, { fuente: "ok", avisos: [{ corrida: 99, resultado: "encontro", fecha: "2026-12-07T09:20:00Z" }] });
    const rb = resumirRepo(b);
    assertEquals(rb.claves, 1);
    assertEquals(rb.estado, "alerta");
    assert(pedidos.every((p) => p.startsWith("GET ")));
  } finally {
    Deno.env.delete("GITHUB_TOKEN");
    Deno.env.delete("GITHUB_API_URL");
    ac.abort();
    await srv.finished;
  }
});
