// =====================================================================
// J.A.R.V.I.S. · Pruebas del barrido del Guardián (Fase 6A-2)
// Autor: Maldonado Jorge Matias
// =====================================================================
import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { esAprobada, evaluar, type Fila, huellaDe, ipPrivada, juntarAvisos, mismoSitio, muestraCambio, partesDe, publicadoDespues, type Resultado, scriptsExternos, sumarAprobada, visitar } from "../_compartido/guardian-barrido.ts";
import { normalizarRepo } from "../_compartido/guardian.ts";
import { informeGuardian } from "../_compartido/herramientas/guardian.ts";

const AHORA = new Date("2026-12-08T15:00:00Z");
const BUENA = "a".repeat(64), OTRA = "b".repeat(64);
const fila = (x: Partial<Fila> = {}): Fila => ({
  id: 1, nombre: "Ventas", url: "https://demo.github.io/", repo: null, estado: "ok", problema: null, seguidos: 0, avisado: null,
  huella_buena: BUENA, scripts_buenos: ["cdn.jsdelivr.net"], ...x,
});
const sano = (x: Partial<Resultado> = {}): Resultado => ({
  ok: true, http: 200, ms: 180, huella: BUENA, scripts: ["cdn.jsdelivr.net"], redirige: null, error: null, ...x,
});
const caida: Resultado = { ok: false, http: 503, ms: 90, huella: null, scripts: [], redirige: null, error: "HTTP 503" };
const de = { publicoReciente: false, dia: true, ahora: AHORA };
const noche = { ...de, dia: false };

Deno.test("guardián: scripts externos (solo de otros dominios, sin repetir)", () => {
  const html = `<script src="js/app.js"></script><SCRIPT type=module src='https://cdn.jsdelivr.net/npm/x@1/x.js'></SCRIPT>
    <script src=//malo.example.ru/m.js></script><script src="https://www.demo.github.io/a.js"></script>
    <script src="https://cdn.jsdelivr.net/otro.js"></script><script>var src="https://no-cuenta.com/x.js"</script>`;
  assertEquals(scriptsExternos(html, "https://demo.github.io/"), ["cdn.jsdelivr.net", "malo.example.ru"]);
});

Deno.test("guardián: huella estable ante espacios y mismo sitio", async () => {
  assertEquals(await huellaDe("<p>hola</p>\n\n  <b>x</b>"), await huellaDe("<p>hola</p> <b>x</b>"));
  assert(mismoSitio("www.demo.com", "demo.com"));
  assert(!mismoSitio("demo.com.evil.ru", "demo.com"));
  assert(!mismoSitio("otrodemo.com", "demo.com"));
});

Deno.test("guardián: IP internas", () => {
  for (const ip of ["10.1.2.3", "127.0.0.1", "169.254.169.254", "172.20.0.1", "192.168.0.5", "100.64.0.1", "::1", "fd00::1", "::ffff:10.0.0.1"]) assert(ipPrivada(ip), ip);
  for (const ip of ["185.199.108.153", "8.8.8.8", "2606:50c0:8000::153"]) assert(!ipPrivada(ip), ip);
});

Deno.test("guardián: todo bien → ok y sin aviso", () => {
  const e = evaluar(fila(), sano(), de);
  assertEquals(e.cambios.estado, "ok");
  assertEquals(e.aviso, null);
});

Deno.test("guardián: la primera visita sana fija la versión buena", () => {
  const e = evaluar(fila({ huella_buena: null, scripts_buenos: null, estado: null }), sano({ huella: OTRA }), de);
  assertEquals(e.cambios.huella_buena, OTRA);
  assertEquals(e.cambios.estado, "ok");
});

Deno.test("guardián: caída avisa recién al segundo barrido, aunque sea de noche, y una sola vez", () => {
  const e1 = evaluar(fila(), caida, noche);
  assertEquals([e1.cambios.estado, e1.cambios.seguidos, e1.aviso], ["aviso", 1, null]);
  assertEquals(e1.cambios.problema_desde, noche.ahora.toISOString(), "anota cuándo apareció");
  const e2 = evaluar(fila({ problema: "caida", seguidos: 1, estado: "aviso" }), caida, noche);
  assertEquals(e2.cambios.estado, "alerta");
  assert(e2.aviso?.grave && e2.aviso.texto.includes("Ventas no responde") && e2.aviso.texto.includes("Qué hacer"));
  assertEquals(e2.cambios.avisado, "caida");
  assertEquals("problema_desde" in e2.cambios, false, "mientras sigue el mismo problema, se conserva la hora");
  const e3 = evaluar(fila({ problema: "caida", seguidos: 2, estado: "alerta", avisado: "caida" }), caida, noche);
  assertEquals(e3.aviso, null);
  // Vuelve: avisa que se normalizó (era grave, así que también de noche)
  const e4 = evaluar(fila({ problema: "caida", seguidos: 3, estado: "alerta", avisado: "caida" }), sano(), noche);
  assert(e4.aviso?.texto.includes("volvió a la normalidad"));
  assertEquals(e4.cambios.avisado, null);
  assertEquals(e4.cambios.problema_desde, null);
});

Deno.test("guardián: script de un sitio nuevo es alerta aunque haya una publicación", () => {
  const r = sano({ huella: OTRA, scripts: ["cdn.jsdelivr.net", "malo.example.ru"] });
  const e = evaluar(fila({ problema: "scripts", seguidos: 1 }), r, { ...de, publicoReciente: true });
  assertEquals(e.cambios.estado, "alerta");
  assertEquals(e.autoAprobado, false);
  assert(e.aviso?.texto.includes("malo.example.ru"));
});

Deno.test("guardián: redirección a otro dominio es alerta", () => {
  const r: Resultado = { ...caida, http: 302, error: null, redirige: "estafa.example.com" };
  const e = evaluar(fila({ problema: "redirige", seguidos: 1 }), r, de);
  assertEquals(e.cambios.problema, "redirige");
  assert(e.aviso?.texto.includes("estafa.example.com"));
});

Deno.test("guardián: cambio con publicación reciente se acepta solo; sin publicación, avisa de día", () => {
  const solo = evaluar(fila(), sano({ huella: OTRA }), { ...de, publicoReciente: true });
  assertEquals([solo.autoAprobado, solo.cambios.estado, solo.cambios.huella_buena, solo.aviso], [true, "ok", OTRA, null]);
  const dia = evaluar(fila(), sano({ huella: OTRA }), de);
  assertEquals(dia.cambios.estado, "aviso");
  assert(dia.aviso && !dia.aviso.grave && dia.aviso.texto.includes("Aprobar esta versión"));
  // De noche queda pendiente: no se marca como avisado y sale en el primer barrido de la mañana
  const n = evaluar(fila(), sano({ huella: OTRA }), noche);
  assertEquals([n.aviso, n.cambios.avisado], [null, undefined]);
});

Deno.test("guardián: lentitud es leve (de día, al segundo barrido)", () => {
  const e = evaluar(fila({ problema: "lento", seguidos: 1, estado: "aviso" }), sano({ ms: 4200 }), de);
  assertEquals(e.cambios.estado, "aviso");
  assert(e.aviso && !e.aviso.grave && e.aviso.texto.includes("4200 ms"));
  assertEquals(evaluar(fila({ problema: "lento", seguidos: 1 }), sano({ ms: 4200 }), noche).aviso, null);
});

Deno.test("guardián: la visita no sigue redirecciones a otro dominio ni manda credenciales", async () => {
  const pedidos: { url: string; init?: RequestInit }[] = [];
  const falso = ((url: string, init?: RequestInit) => {
    pedidos.push({ url, init });
    if (url === "https://demo.github.io/") return Promise.resolve(new Response(null, { status: 301, headers: { location: "https://www.demo.github.io/inicio" } }));
    if (url === "https://www.demo.github.io/inicio") return Promise.resolve(new Response(null, { status: 302, headers: { location: "https://estafa.example.com/" } }));
    return Promise.resolve(new Response("nunca", { status: 200 }));
  }) as typeof fetch;
  const r = await visitar("https://demo.github.io/", falso);
  assertEquals(r.redirige, "estafa.example.com");
  assertEquals(pedidos.map((p) => p.url), ["https://demo.github.io/", "https://www.demo.github.io/inicio"]);
  assertEquals(pedidos[0].init?.redirect, "manual");
  assertEquals(pedidos[0].init?.credentials, "omit");
});

Deno.test("guardián: visita sana y página demasiado grande", async () => {
  const ok = await visitar("https://demo.github.io/", (() => Promise.resolve(new Response(`<script src="https://cdn.jsdelivr.net/x.js"></script>`))) as typeof fetch);
  assertEquals([ok.ok, ok.scripts], [true, ["cdn.jsdelivr.net"]]);
  const grande = await visitar("https://demo.github.io/", (() => Promise.resolve(new Response("x".repeat(3 * 1024 * 1024)))) as typeof fetch);
  assertEquals([grande.ok, grande.error], [false, "la página pesa más de 2 MB"]);
  const http = await visitar("http://demo.github.io/", (() => Promise.reject(new Error("no debería pedir"))) as typeof fetch);
  assertEquals(http.ok, false);
});

Deno.test("guardián: repositorio en formato dueño/nombre", () => {
  assertEquals(normalizarRepo("https://github.com/usuario/mi-app.git"), "usuario/mi-app");
  assertEquals(normalizarRepo("  "), null);
  let fallo = false;
  try { normalizarRepo("usuario/mi app"); } catch { fallo = true; }
  assert(fallo);
});

Deno.test("guardián: lo que ve el modelo no tiene nombres ni direcciones", () => {
  const inf = informeGuardian([
    { categoria: "ventas", activo: true, estado: "ok", problema: null, ms: 200, ultima_revision: "2026-12-08T14:50:00Z" },
    { categoria: "ventas", activo: true, estado: "alerta", problema: "scripts", ms: null, ultima_revision: "2026-12-08T14:55:00Z" },
    { categoria: "flota", activo: false, estado: null, problema: null, ms: null, ultima_revision: null },
  ], AHORA);
  const texto = JSON.stringify(inf);
  assert(texto.includes("VENTAS 1") && texto.includes("VENTAS 2") && texto.includes("posible intrusión"));
  assertEquals([inf.vigiladas, inf.alertas, inf.en_linea], [2, 1, 1]);
  assert(!texto.includes("http"));
});

Deno.test("guardián: el repositorio se guarda con el nombre exacto de GitHub", async () => {
  const { repoCanonico } = await import("../_compartido/guardian.ts");
  const { ErrorGitHub } = await import("../_compartido/github.ts");
  const repo = (full: string) => ({ repo: full, nombre: "", descripcion: null, privado: false, ultimo_push: null, url: "", issues_abiertos: 0, pages: false });
  Deno.env.set("GITHUB_TOKEN", "token-de-prueba");
  try {
    assertEquals(await repoCanonico("usuario/j.a.r.v.i.s", () => Promise.resolve(repo("usuario/J.A.R.V.I.S"))), "usuario/J.A.R.V.I.S");
    let error = "";
    try { await repoCanonico("usuario/no-existe", () => Promise.resolve(null)); } catch (e) { error = (e as Error).message; }
    assert(error.includes("no encuentro el repositorio"));
    // GitHub caído: se guarda como se escribió
    assertEquals(await repoCanonico("usuario/app", () => Promise.reject(new ErrorGitHub("GitHub no respondió a tiempo"))), "usuario/app");
    assertEquals(await repoCanonico(null), null);
  } finally {
    Deno.env.delete("GITHUB_TOKEN");
  }
});

// ---------------------------------------------------------------------
// Avisos sin repetición (arreglo de los avisos repetidos)
// ---------------------------------------------------------------------
Deno.test("guardián: el mismo cambio no se vuelve a avisar dentro de las 24 horas, aunque se haya borrado la marca", () => {
  const hace2h = new Date(AHORA.getTime() - 2 * 3600e3).toISOString();
  const e = evaluar(fila({ avisado: null, aviso_tipo: "cambio", aviso_en: hace2h }), sano({ huella: OTRA }), de);
  assertEquals(e.aviso, null);
  assertEquals(e.cambios.avisado, "cambio"); // queda marcado como avisado, sin mandar nada
  assertEquals(e.cambios.aviso_en, undefined); // la hora del último aviso real no se toca

  const hace25h = new Date(AHORA.getTime() - 25 * 3600e3).toISOString();
  const otraVez = evaluar(fila({ aviso_tipo: "cambio", aviso_en: hace25h }), sano({ huella: OTRA }), de);
  assert(otraVez.aviso?.texto.includes("cambió"));
  assertEquals(otraVez.cambios.aviso_tipo, "cambio");
  assertEquals(otraVez.cambios.aviso_en, AHORA.toISOString());
});

Deno.test("guardián: lo grave espera 3 horas y un problema distinto avisa enseguida", () => {
  const hace1h = new Date(AHORA.getTime() - 3600e3).toISOString();
  const caidaOtraVez = evaluar(fila({ problema: "caida", seguidos: 1, aviso_tipo: "caida", aviso_en: hace1h }), caida, de);
  assertEquals(caidaOtraVez.aviso, null);
  const hace4h = new Date(AHORA.getTime() - 4 * 3600e3).toISOString();
  assert(evaluar(fila({ problema: "caida", seguidos: 1, aviso_tipo: "caida", aviso_en: hace4h }), caida, de).aviso?.grave);
  // Avisado un cambio hace un rato: una caída sí se avisa
  assert(evaluar(fila({ problema: "caida", seguidos: 1, aviso_tipo: "cambio", aviso_en: hace1h }), caida, de).aviso?.grave);
});

Deno.test("guardián: se acepta solo lo publicado después de la versión aprobada", () => {
  const aprobado = "2026-12-07T10:00:00Z";
  assert(publicadoDespues(["2026-12-08T03:19:00Z"], aprobado, AHORA)); // publicado después, aunque no en la última hora: vale
  assert(!publicadoDespues(["2026-12-06T10:00:00Z"], aprobado, AHORA)); // anterior a la aprobación: no
  assert(!publicadoDespues([null, undefined, "roto"], aprobado, AHORA));
  assert(!publicadoDespues(["2027-01-01T00:00:00Z"], aprobado, AHORA)); // fecha futura: no
  // Sin fecha de aprobación: solo la última hora
  assert(publicadoDespues([new Date(AHORA.getTime() - 30 * 60e3).toISOString()], null, AHORA));
  assert(!publicadoDespues([new Date(AHORA.getTime() - 3 * 3600e3).toISOString()], null, AHORA));
});

Deno.test("guardián: los avisos de un barrido salen juntos en un mensaje", () => {
  assertEquals(juntarAvisos(["uno", "dos", "tres"]), ["uno\n\ndos\n\ntres"]);
  assertEquals(juntarAvisos([]), []);
  const largos = juntarAvisos(["a".repeat(3000), "b".repeat(3000)]);
  assertEquals(largos.length, 2); // no entran juntos: dos mensajes
  assert(largos.every((m) => m.length <= 3900));
});

Deno.test("barrido: recuerda varias versiones aprobadas (si la página alterna, no vuelve a avisar)", () => {
  const A = "c".repeat(64);
  const f = fila({ huella_buena: BUENA, huellas_buenas: [BUENA, A] });
  assertEquals(esAprobada(f, A), true);
  assertEquals(esAprobada(f, OTRA), false);
  assertEquals(evaluar(f, sano({ huella: A }), de).cambios.problema, null);
  assertEquals(evaluar(f, sano({ huella: OTRA }), de).cambios.problema, "cambio");
  // La lista: la nueva primero, sin repetir, máximo 5
  assertEquals(sumarAprobada([A, BUENA], BUENA), [BUENA, A]);
  assertEquals(sumarAprobada(["1", "2", "3", "4", "5"], "6"), ["6", "1", "2", "3", "4"]);
  assertEquals(sumarAprobada(null, null), []);
  // Primera visita: guarda la versión y sus trozos
  const primera = evaluar(fila({ huella_buena: null }), sano({ huella: A, html: "<p>hola</p>" }), de).cambios;
  assertEquals(primera.huellas_buenas, [A]);
  assert(Array.isArray(primera.partes_buenas) && (primera.partes_buenas as string[]).length === 2);
});

Deno.test("barrido: el aviso de cambio dice qué parte cambió", () => {
  const antes = "<html><body><h1>Caja</h1><p>Precio 100</p></body></html>";
  const buenas = partesDe(antes);
  assertEquals(muestraCambio(antes, null), null);
  assertEquals(muestraCambio(antes, buenas), "mismas partes, en otro orden");
  const m = muestraCambio(antes.replace("Precio 100", "Precio 120"), buenas)!;
  assert(m.startsWith("1 parte(s) distinta(s)") && m.includes("<p>Precio 120"), m);
  assertEquals(muestraCambio("<html><body><h1>Caja</h1></body></html>", buenas), "se quitaron 2 parte(s), sin partes nuevas");
  assert(muestraCambio("<p>" + "x".repeat(500) + "</p>", buenas)!.length < 220, "la muestra es corta");
});
