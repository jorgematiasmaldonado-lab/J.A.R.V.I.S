// =====================================================================
// J.A.R.V.I.S. · Pruebas del vigía de las bases (Fase 6C)
// Autor: Maldonado Jorge Matias
// =====================================================================

import { assert, assertEquals, assertFalse } from "jsr:@std/assert@1.0.13";
import {
  descubrir, descubrirApp, enlacesScripts, evaluar, fraseResumen, leerFirestore, leerSupabase, codigoError, motivoRed, probarFirestore,
  probarSupabase, type Resultado, tablasOpenApi, textoAviso,
} from "../_compartido/vigia-bases.ts";
import { type FilaBase, informeBases } from "../_compartido/herramientas/bases.ts";

const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const jwt = (payload: Record<string, unknown>) => `${b64({ alg: "HS256", typ: "JWT" })}.${b64(payload)}.firmaFalsaDePrueba123`;
const REF = "abcdefghijklmnopqrst";

Deno.test("vigía de las bases: descubre Supabase con clave anon y tablas del código", () => {
  const anon = jwt({ role: "anon", ref: REF, iss: "supabase" });
  const js = `const sb = createClient("https://${REF}.supabase.co", "${anon}");
    sb.from('ventas').select('*'); sb.from("stock").insert(x); sb.storage.from('fotos').upload(a);
    fetch(URL + "/rest/v1/registros?select=id");`;
  const d = descubrir([js]);
  assertEquals(d.motor, "supabase");
  assertEquals(d.proyecto, REF);
  assertEquals(d.clave, anon);
  assertEquals(d.objetos, ["registros", "stock", "ventas"]); // el bucket de storage no es una tabla
  assertFalse(d.servicio);
});

Deno.test("vigía de las bases: clave de servicio se marca y NUNCA se guarda", () => {
  const servicio = jwt({ role: "service_role", ref: REF });
  const d = descubrir([`createClient("https://${REF}.supabase.co", "sb_publishable_AbCdEf0123456789xyz"); const s = "${servicio}";`]);
  assert(d.servicio);
  assertEquals(d.clave, "sb_publishable_AbCdEf0123456789xyz");
  assertFalse(JSON.stringify(d).includes(servicio));
  const falsa = ["sb", "secret", "Z".repeat(20)].join("_"); // armada en partes: en el repositorio no hay ninguna clave
  const d2 = descubrir([`k = "${falsa}"; u = "https://${REF}.supabase.co"`]);
  assert(d2.servicio);
  assertEquals(d2.clave, null);
  assertFalse(JSON.stringify(d2).includes("sb_secret_"));
});

Deno.test("vigía de las bases: descubre Firebase y sus colecciones", () => {
  const js = `const firebaseConfig = { apiKey: "AIza${"x".repeat(35)}", projectId: "mi-proyecto-1" };
    getDocs(collection(db, 'moviles')); getDoc(doc(fs, "usuarios", id)); firestore.collection('controles').get();`;
  const d = descubrir([js]);
  assertEquals(d.motor, "firebase");
  assertEquals(d.proyecto, "mi-proyecto-1");
  assertEquals(d.objetos, ["controles", "moviles", "usuarios"]);
  assertEquals(descubrir(["<html>sin base</html>"]).motor, "ninguna");
});

Deno.test("vigía de las bases: solo sigue scripts del mismo sitio", () => {
  const html = `<script src="/js/app.js"></script><script src="https://cdn.otro.com/lib.js"></script>
    <script type="module">import { a } from './js/mod.js';</script>`;
  assertEquals(enlacesScripts(html, "https://miapp.com/", true), ["https://miapp.com/js/app.js", "https://miapp.com/js/mod.js"]);
  const mod = `import x from "./datos.js"; import "https://esm.sh/paquete"; const m = await import('../otro.js'); import y from "paquete";`;
  assertEquals(enlacesScripts(mod, "https://miapp.com/js/app.js", false), ["https://miapp.com/js/datos.js", "https://miapp.com/otro.js"]);
});

Deno.test("vigía de las bases: lectura de las respuestas (solo cantidades)", () => {
  assertEquals(leerSupabase(200, "0-0/25"), { tipo: "expuesta", filas: 25 });
  assertEquals(leerSupabase(200, "*/0"), { tipo: "vacia" });
  assertEquals(leerSupabase(401, null), { tipo: "protegida" });
  assertEquals(leerSupabase(404, null), { tipo: "no_existe" });
  assertEquals(leerSupabase(500, null).tipo, "error");
  assertEquals(leerSupabase(500, null, "42P17"), { tipo: "error", motivo: "HTTP 500 · 42P17" });
  assertEquals(codigoError({ code: "PGRST301", message: "algo con datos" }), "PGRST301");
  assertEquals(codigoError({ code: "<b>x</b>" }), "");
  assertEquals(leerFirestore(200, [{ result: { aggregateFields: { n: { integerValue: "7" } } } }]), { tipo: "expuesta", filas: 7 });
  assertEquals(leerFirestore(200, [{ result: { aggregateFields: { n: { integerValue: "0" } } } }]), { tipo: "vacia" });
  assertEquals(leerFirestore(403, [{ error: { status: "PERMISSION_DENIED", message: "Missing or insufficient permissions." } }]), { tipo: "protegida" });
  // Una clave restringida no prueba que las reglas estén bien
  assertEquals(leerFirestore(403, { error: { status: "PERMISSION_DENIED", message: "Requests from referer are blocked. API key..." } }).tipo, "error");
  assertEquals(tablasOpenApi({ paths: { "/": {}, "/ventas": {}, "/rpc/hacer": {}, "/stock": {} } }), ["ventas", "stock"]);
});

Deno.test("vigía de las bases: evaluar decide el estado", () => {
  const d = { motor: "supabase" as const, proyecto: REF, clave: "k", objetos: [], servicio: false };
  const m = (e: [string, Resultado][]) => new Map(e);
  const ok = evaluar(d, m([["a", { tipo: "protegida" }], ["b", { tipo: "vacia" }]]));
  assertEquals([ok.estado, ok.graves.length], ["ok", 0]);
  const mal = evaluar(d, m([["clientes", { tipo: "expuesta", filas: 120 }], ["b", { tipo: "vacia" }]]));
  assertEquals(mal.estado, "alerta");
  assertEquals(mal.graves.map((g) => g.clave), ["tabla:clientes"]);
  const pub = evaluar(d, m([["catalogo", { tipo: "expuesta", filas: 30 }]]));
  assertEquals([pub.estado, pub.graves.length], ["aviso", 0]);
  const serv = evaluar({ ...d, servicio: true }, m([["a", { tipo: "protegida" }]]));
  assertEquals([serv.estado, serv.graves[0].clave], ["alerta", "servicio"]);
  assertEquals(evaluar({ ...d, clave: null }, m([])).estado, "sin_datos");
  const err = evaluar(d, m([["a", { tipo: "error", motivo: "HTTP 400" }], ["b", { tipo: "error", motivo: "HTTP 400" }]]));
  assertEquals([err.estado, err.detalle], ["sin_datos", "No pude probar ninguna tabla (HTTP 400)."]);
  assertEquals(evaluar({ motor: "ninguna", proyecto: null, clave: null, objetos: [], servicio: false }, m([])).estado, "ok");
});

Deno.test("vigía de las bases: aviso de Telegram y resumen sin nombres", () => {
  const t = textoAviso("Mi App", "firebase", [{ clave: "tabla:x", texto: '"x" se puede leer sin iniciar sesión (3 filas).' }]);
  assert(t.includes("Mi App") && t.includes("Firestore"));
  const f = fraseResumen([
    { estado: "alerta", expuestas: [{ nombre: "clientes", filas: 9 }], clave_servicio: true },
    { estado: "aviso", expuestas: [], clave_servicio: false },
    { estado: "ok", expuestas: [], clave_servicio: false },
  ])!;
  assert(f.includes("1 app con la base expuesta") && f.includes("1 tabla abierta") && f.includes("clave de servicio"));
  assertFalse(f.includes("clientes"));
  assertEquals(fraseResumen([{ estado: "ok", expuestas: [], clave_servicio: false }]), null);
});

Deno.test("vigía de las bases: las pruebas piden solo el conteo (limit=0), nunca filas", async () => {
  const pedidos: { url: string; metodo: string; cuerpo: string | null; h: Headers }[] = [];
  const pedir = ((u: string, i: RequestInit) => {
    pedidos.push({ url: u, metodo: i.method ?? "GET", cuerpo: (i.body as string) ?? null, h: new Headers(i.headers) });
    if (u.includes("supabase")) return Promise.resolve(new Response(null, { status: 206, headers: { "content-range": "0-0/4" } }));
    return Promise.resolve(new Response(JSON.stringify([{ result: { aggregateFields: { n: { integerValue: "2" } } } }]), { status: 200 }));
  }) as typeof fetch;
  const anon = jwt({ role: "anon", ref: REF });
  assertEquals(await probarSupabase(REF, anon, "ventas", pedir), { tipo: "expuesta", filas: 4 });
  assertEquals(pedidos[0].metodo, "GET");
  assert(pedidos[0].url.endsWith("?select=*&limit=0"));
  assertEquals(pedidos[0].h.get("prefer"), "count=exact");
  assertEquals(pedidos[0].h.get("authorization"), `Bearer ${anon}`);
  await probarSupabase(REF, "sb_publishable_abcdefghij123", "ventas", pedir);
  assertEquals(pedidos[1].h.get("authorization"), null); // la clave nueva no va como Bearer
  // Un error trae solo el código, nunca el mensaje
  const conError = ((_u: string) => Promise.resolve(new Response(JSON.stringify({ code: "XX000", message: "detalle interno" }), { status: 500 }))) as typeof fetch;
  assertEquals(await probarSupabase(REF, anon, "ventas", conError), { tipo: "error", motivo: "HTTP 500 · XX000" });
  assertEquals(await probarFirestore("proy-1", "AIzaX", "moviles", "https://miapp.com/", pedir), { tipo: "expuesta", filas: 2 });
  assert(pedidos[2].url.includes(":runAggregationQuery") && pedidos[2].cuerpo!.includes('"count"'));
});

Deno.test("vigía de las bases: descubrirApp recorre los módulos del sitio", async () => {
  const anon = jwt({ role: "anon", ref: REF });
  const sitio: Record<string, string> = {
    "https://miapp.com/": `<script type="module" src="/js/app.js"></script>`,
    "https://miapp.com/js/app.js": `import { sb } from "./cliente.js"; sb.from('pedidos').select();`,
    "https://miapp.com/js/cliente.js": `export const sb = createClient("https://${REF}.supabase.co", "${anon}");`,
  };
  const pedir = ((u: string) => {
    const t = sitio[u];
    return Promise.resolve(t === undefined ? new Response("no", { status: 404 }) : new Response(t, {
      status: 200, headers: { "content-type": u.endsWith("/") ? "text/html" : "text/javascript" },
    }));
  }) as typeof fetch;
  const d = await descubrirApp("https://miapp.com/", pedir);
  assertEquals([d.motor, d.proyecto, d.clave, d.objetos], ["supabase", REF, anon, ["pedidos"]]);
});

Deno.test("vigía de las bases: el motivo de un error de red nunca trae la dirección", () => {
  const e = new TypeError("error sending request for url (https://x.googleapis.com/v1?key=AIzaSECRETO)");
  assertEquals(motivoRed(e), "sin conexión (TypeError)");
  assertEquals(motivoRed(new DOMException("t", "TimeoutError")), "no respondió en 10 s");
  assertEquals(motivoRed(new Error("dns error: failed to lookup")), "no se encontró el servidor");
});

Deno.test("estado_bases: al modelo no le llegan nombres de apps ni de tablas", () => {
  const filas: FilaBase[] = [
    { sitio_id: 1, motor: "supabase", estado: "alerta", expuestas: [{ nombre: "clientes_secretos", filas: 40 }], protegidas: 2, vacias: 1, errores: 0, clave_servicio: false, revisado: new Date().toISOString() },
    { sitio_id: 2, motor: "firebase", estado: "ok", expuestas: [], protegidas: 5, vacias: 0, errores: 0, clave_servicio: false, revisado: null },
  ];
  const inf = informeBases(filas, new Map([[1, "ventas"], [2, "personal"]]));
  const texto = JSON.stringify(inf);
  assertFalse(texto.includes("clientes_secretos"));
  assertEquals(inf.con_alerta, 1);
  assert(texto.includes("VENTAS") && texto.includes('"tablas_abiertas":1'));
});
