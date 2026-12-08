// =====================================================================
// J.A.R.V.I.S. · Pruebas de la web: piezas compartidas
// Autor: Maldonado Jorge Matias
//
// Arma una copia de web/ con una configuración de PRUEBA, la sirve en
// localhost y simula Supabase (y, si hace falta, el celular). No usa
// ninguna clave ni dato real: todo lo que "responde el servidor" está
// escrito acá.
//
// Variable opcional JARVIS_PAQUETES: carpeta con los paquetes de npm de
// Tailwind y supabase-js ya descomprimidos (tw/ y sb/), para correr sin
// internet. Sin ella, se bajan del CDN real y el navegador verifica el SRI.
// =====================================================================
const { chromium } = require("playwright");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");

const RAIZ_WEB = path.resolve(__dirname, "../../web");
const URL_SUPABASE = "https://prueba.supabase.co";
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };

/** Copia web/ a una carpeta temporal y completa los marcadores con valores de prueba. */
function prepararSitio() {
  const destino = fs.mkdtempSync(path.join(os.tmpdir(), "jarvis-web-"));
  fs.cpSync(RAIZ_WEB, destino, { recursive: true });
  for (const f of ["index.html", "js/config.js", "sw.js"]) {
    const ruta = path.join(destino, f);
    fs.writeFileSync(ruta, fs.readFileSync(ruta, "utf8")
      .replaceAll("__SUPABASE_URL__", URL_SUPABASE)
      .replaceAll("__SUPABASE_CLAVE_PUBLICA__", "sb_publishable_prueba")
      .replaceAll("__VERSION__", "prueba"));
  }
  return destino;
}

const TIPOS = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".json": "application/json", ".mjs": "text/javascript" };

/** Servidor estático mínimo. Devuelve { url, cerrar }. */
function servir(carpeta) {
  const srv = http.createServer((q, s) => {
    let f = path.join(carpeta, decodeURIComponent(q.url.split("?")[0]));
    if (!f.startsWith(carpeta)) { s.writeHead(403); return s.end(); }
    if (f.endsWith("/")) f += "index.html";
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end(); }
    s.writeHead(200, { "content-type": TIPOS[path.extname(f)] || "application/octet-stream" });
    s.end(fs.readFileSync(f));
  });
  return new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok({ url: `http://localhost:${srv.address().port}/`, cerrar: () => srv.close() })));
}

// ---------------------------------------------------------------------
// Sesión falsa (con MFA completo: aal2)
// ---------------------------------------------------------------------
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
// "amr": hora de cada verificación (email y TOTP); "dias" la hace más vieja (vencimiento de 7 días, Fase 5)
const amr = (dias) => {
  const t = Math.floor(Date.now() / 1000 - dias * 86400);
  return [{ method: "otp", timestamp: t - 30 }, { method: "totp", timestamp: t }];
};
const jwt = (aal, dias = 0) => `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: "u1", aal, amr: amr(dias), exp: 9999999999, role: "authenticated", email: "yo@ejemplo.com", session_id: "s1" })}.ZmlybWE`;
const USUARIO = { id: "u1", email: "yo@ejemplo.com", aud: "authenticated", role: "authenticated", factors: [{ id: "f", factor_type: "totp", status: "verified" }] };
const sesion = (aal = "aal2", dias = 0) => ({ access_token: jwt(aal, dias), refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: 9999999999, user: USUARIO });

/**
 * Abre un navegador con Supabase simulado.
 * opciones.rest:     { "/rest/v1/tabla": datos | (pedido) => datos }
 * opciones.acciones: (cuerpo) => respuesta de jarvis-acciones
 * opciones.chat:     (cuerpo) => [[evento, datos], …] de jarvis-chat
 * opciones.auth:     (ruta, pedido) => respuesta, o undefined para la de siempre
 * opciones.escala:   píxeles por punto de las capturas (1 por defecto)
 */
async function abrir(opciones = {}) {
  const sitio = prepararSitio();
  const servidor = await servir(sitio);
  const navegador = await chromium.launch();
  const ctx = await navegador.newContext({ viewport: opciones.viewport ?? { width: 390, height: 844 }, deviceScaleFactor: opciones.escala ?? 1 });
  const pagina = await ctx.newPage();
  const errores = [];
  pagina.on("pageerror", (e) => errores.push(e.message));
  pagina.on("console", (m) => m.type() === "error" && errores.push(m.text()));
  const registro = { pedidos: [], acciones: [], chats: [] };

  const paquetes = process.env.JARVIS_PAQUETES;
  if (paquetes) {
    await ctx.route("https://cdn.jsdelivr.net/**", (r) => r.fulfill({
      status: 200,
      headers: { "content-type": "application/javascript", "access-control-allow-origin": "*" },
      body: fs.readFileSync(r.request().url().includes("tailwindcss")
        ? `${paquetes}/tw/package/dist/index.global.js`
        : `${paquetes}/sb/package/dist/umd/supabase.js`),
    }));
  }
  await ctx.route("https://wa.me/**", (r) => r.fulfill({ status: 200, body: "WhatsApp (simulado)", headers: { "content-type": "text/plain" } }));

  await ctx.route(`${URL_SUPABASE}/**`, async (r) => {
    const q = r.request(), u = new URL(q.url()), ruta = u.pathname, m = q.method();
    if (m === "OPTIONS") return r.fulfill({ status: 204, headers: CORS });
    registro.pedidos.push(`${m} ${ruta}${u.search}`);
    const json = (o, s = 200) => r.fulfill({ status: s, body: JSON.stringify(o ?? null), headers: { ...CORS, "content-type": "application/json" } });
    if (m === "HEAD") return r.fulfill({ status: 200, headers: { ...CORS, "content-range": "0-0/0" } });
    if (ruta.startsWith("/auth/v1/")) {
      const propia = opciones.auth?.(ruta, q);
      if (propia !== undefined) return json(propia);
      if (ruta === "/auth/v1/user") return json(USUARIO);
      if (ruta === "/auth/v1/logout") return r.fulfill({ status: 204, headers: CORS });
      if (ruta === "/auth/v1/factors") return json({ all: USUARIO.factors, totp: USUARIO.factors });
      return json({});
    }
    if (ruta.startsWith("/rest/v1/")) {
      const d = opciones.rest?.[ruta];
      if (d !== undefined) return json(typeof d === "function" ? d(q) : d);
      if (ruta === "/rest/v1/ajustes") return json({ nombre_trato: "señor" });
      return json([]);
    }
    if (ruta === "/functions/v1/jarvis-acciones") {
      const cuerpo = JSON.parse(q.postData() || "{}");
      registro.acciones.push(cuerpo);
      const resp = opciones.acciones?.(cuerpo);
      if (resp instanceof Error) return json({ error: resp.message }, 400);
      // { __estado: 401, ... } simula una respuesta de error del servidor
      if (resp?.__estado) { const { __estado, ...resto } = resp; return json(resto, __estado); }
      return json(resp ?? {});
    }
    if (ruta === "/functions/v1/jarvis-chat") {
      const cuerpo = JSON.parse(q.postData() || "{}");
      registro.chats.push(cuerpo.mensaje);
      const eventos = opciones.chat?.(cuerpo) ?? [["fin", { texto: "Entendido, señor.", aviso: null, adjuntos: [] }]];
      return r.fulfill({ status: 200, headers: { ...CORS, "content-type": "text/event-stream" }, body: eventos.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join("") });
    }
    return json({ error: "no simulado" }, 404);
  });

  const cerrar = async () => {
    await navegador.close();
    servidor.cerrar();
    fs.rmSync(sitio, { recursive: true, force: true });
  };
  return { navegador, ctx, pagina, errores, registro, url: servidor.url, cerrar };
}

/** Deja una sesión ya iniciada (con MFA) antes de cargar la página. */
async function conSesion(pagina, { dias = 0 } = {}) {
  await pagina.addInitScript((s) => localStorage.setItem("jarvis_sesion", JSON.stringify(s)), sesion("aal2", dias));
}

/**
 * Simula Capacitor (la app de Android). Cada llamada nativa queda en
 * window.__nativo. window.__huella decide si la huella se acepta.
 */
async function comoApp(pagina) {
  await pagina.addInitScript(() => {
    window.__nativo = [];
    window.__huella = true;
    window.Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => "android",
      nativePromise: (pl, me, op) => {
        window.__nativo.push({ pl, me, op });
        if (pl === "LocalNotifications") {
          if (me === "checkPermissions") return Promise.resolve({ display: "prompt" });
          if (me === "requestPermissions") return Promise.resolve({ display: "granted" });
          if (me === "getPending") return Promise.resolve({ notifications: [{ id: 99 }] });
          return Promise.resolve({});
        }
        if (me === "voces") return Promise.resolve({ voces: [{ nombre: "es-ar-x-voz1", idioma: "es-AR", red: false }] });
        if (me === "verificarIdentidad") return Promise.resolve(window.__huella ? { ok: true } : { ok: false, motivo: "Cancelado" });
        if (me === "bloqueo") return Promise.resolve({ bloqueado: !!window.__bloqueado, responder: true });
        if (me === "escuchaEstado") return Promise.resolve({ activo: false, desde: 420, hasta: 1380, bloqueado: true, corriendo: false, escuchando: false, superposicion: false, ultima: 0, xiaomi: true, pantallaCompleta: false });
        if (me === "escuchaConfigurar") return Promise.resolve({ ...op, corriendo: true, escuchando: true, superposicion: false, ultima: 0, xiaomi: true, pantallaCompleta: false });
        if (me === "contactosCelular") return Promise.resolve({ contactos: [
          { nombre: "Tío Beto", telefonos: ["3541 11-2233"] },
          { nombre: "Roberto Sosa", telefonos: ["351 444-5566"] },
          { nombre: "Ana Ríos", telefonos: ["3541 22-3344", "351 777-8899"] },
          { nombre: "Hola Mundo SRL", telefonos: ["0800 333 4444"] },
        ] });
        if (me === "llamadasEstado") return Promise.resolve({ activo: false, siempre: false, voz: true, permisoTelefono: false, permisoNumero: false, permisoContactos: false, permisoAtender: false, puedeAtender: true, auriculares: false, escucha: false });
        if (me === "llamadasConfigurar") return Promise.resolve({ activo: op.activo, siempre: op.siempre, voz: op.voz, permisoTelefono: true, permisoNumero: true, permisoContactos: true, permisoAtender: !!window.__permisoAtender, puedeAtender: true, auriculares: false, escucha: false });
        if (me === "llamadasProbar") return new Promise((ok) => setTimeout(() => ok({}), 30));
        if (me === "bateria") return Promise.resolve({ nivel: 80, cargando: false });
        if (me === "hablar") return new Promise((ok) => setTimeout(() => ok({ cortada: false }), 50));
        return Promise.resolve({});
      },
      nativeCallback: (pl, me, op, cb) => {
        window.__nativo.push({ pl, me, op });
        if (me === "addListener") { (window.__eventos ??= {})[op.eventName] = cb; return "ev-" + op.eventName; }
        if (me === "palabraPrueba") {
          setTimeout(() => cb({ tipo: "cargando" }), 10);
          setTimeout(() => cb({ tipo: "listo" }), 30);
          setTimeout(() => cb({ tipo: "parcial", texto: "hola jarvis" }), 60);
          setTimeout(() => cb({ tipo: "detectada", texto: "hola jarvis" }), 70);
          return "cb2";
        }
        setTimeout(() => cb({ tipo: "listo" }), 20);
        setTimeout(() => cb({ tipo: "parcial", texto: "qué hora" }), 60);
        setTimeout(() => cb({ tipo: "final", texto: "qué hora es" }), 100);
        setTimeout(() => cb({ tipo: "fin" }), 120);
        return "cb1";
      },
    };
  });
}

const enMinutos = (m) => new Date(Date.now() + m * 60_000).toISOString();

module.exports = { abrir, conSesion, comoApp, sesion, enMinutos, URL_SUPABASE };
