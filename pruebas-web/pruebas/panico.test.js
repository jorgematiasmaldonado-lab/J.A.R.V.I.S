// =====================================================================
// J.A.R.V.I.S. · Pruebas del botón de pánico y de la sesión cerrada
// Autor: Maldonado Jorge Matias
// =====================================================================
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { abrir, conSesion, comoApp } = require("./comun.js");

const RESPUESTA = { confirmaciones: 1, sesiones: 2, mensaje: "Listo: se cerraron todas las sesiones de Jarvis y Telegram quedó en pausa." };

test("pánico en la web: hay que escribir CERRAR; después vuelve al inicio de sesión con el aviso", async () => {
  const j = await abrir({ acciones: (c) => (c.accion === "panico" ? RESPUESTA : c.accion === "conexiones" ? { telegram: true, telegram_configurado: true } : {}) });
  const p = j.pagina;
  try {
    await conSesion(p);
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");
    await p.click("#btnConfig");
    assert.ok(await p.isDisabled("#btnPanico"), "sin la palabra, el botón está bloqueado");
    await p.fill("#panicoPalabra", "cerra");
    assert.ok(await p.isDisabled("#btnPanico"));
    await p.fill("#panicoPalabra", "cerrar");
    assert.ok(await p.isEnabled("#btnPanico"), "con CERRAR (en minúsculas también) se habilita");
    await p.click("#btnPanico");
    await p.waitForSelector("#vistaLogin:not([hidden])");
    await p.waitForFunction(() => document.querySelector("#loginMsg").textContent.includes("se cerraron todas"));
    const pedido = j.registro.acciones.find((a) => a.accion === "panico");
    assert.deepEqual(pedido, { accion: "panico", confirmacion: "CERRAR" });
    assert.equal(await p.evaluate(() => localStorage.getItem("jarvis_sesion")), null, "la sesión local se borra");
    assert.deepEqual(j.errores, []);
  } finally { await j.cerrar(); }
});

test("pánico en la app: sin huella no se hace nada", async () => {
  const j = await abrir({ acciones: (c) => (c.accion === "panico" ? RESPUESTA : {}) });
  const p = j.pagina;
  try {
    await conSesion(p);
    await comoApp(p);
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");
    await p.click("#btnConfig");
    await p.evaluate(() => { window.__huella = false; });
    await p.fill("#panicoPalabra", "CERRAR");
    await p.click("#btnPanico");
    await p.waitForFunction(() => document.querySelector("#panicoMsg").textContent.includes("no se verificó"));
    assert.equal(j.registro.acciones.filter((a) => a.accion === "panico").length, 0);
    await p.evaluate(() => { window.__huella = true; });
    await p.fill("#panicoPalabra", "CERRAR");
    await p.click("#btnPanico");
    await p.waitForSelector("#vistaLogin:not([hidden])");
    assert.ok((await p.evaluate(() => window.__nativo)).some((x) => x.me === "verificarIdentidad" && x.op.motivo.includes("Cerrar todas")));
  } finally { await j.cerrar(); }
});

test("si el pánico se activó desde otro equipo, este también vuelve al inicio de sesión", async () => {
  const j = await abrir({ acciones: (c) => (c.accion === "agenda_hoy" ? new Error("x") : {}) });
  const p = j.pagina;
  try {
    await conSesion(p);
    await p.route("**/functions/v1/jarvis-acciones", (r) => r.request().method() === "OPTIONS" ? r.fallback()
      : r.fulfill({ status: 401, headers: { "access-control-allow-origin": "*", "content-type": "application/json" },
        body: JSON.stringify({ error: "sesion_cerrada", mensaje: "La sesión se cerró con el botón de pánico. Inicie sesión de nuevo" }) }));
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");
    await p.click("#btnConfig"); // consulta las conexiones → 401 sesion_cerrada
    await p.waitForSelector("#vistaLogin:not([hidden]) #formEmail:not([hidden])", { timeout: 10000 });
    assert.equal(await p.evaluate(() => localStorage.getItem("jarvis_sesion")), null);
  } finally { await j.cerrar(); }
});

test("Telegram en pausa: Ajustes lo dice y ofrece Reactivar", async () => {
  let pausado = true;
  const j = await abrir({ acciones: (c) => {
    if (c.accion === "conexiones") return { telegram: !pausado, telegram_pausado: pausado, telegram_configurado: true };
    if (c.accion === "telegram_reactivar") { pausado = false; return { ok: true }; }
    return {};
  } });
  const p = j.pagina;
  try {
    await conSesion(p);
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");
    await p.click("#btnConfig");
    await p.waitForFunction(() => document.querySelector("#conexTelegramEstado").textContent.includes("En pausa"));
    assert.equal((await p.textContent("#btnTelegram")).trim(), "Reactivar");
    await p.click("#btnTelegram");
    await p.waitForFunction(() => document.querySelector("#conexTelegramEstado").textContent.startsWith("Vinculado"));
    assert.ok(j.registro.acciones.some((a) => a.accion === "telegram_reactivar"));
  } finally { await j.cerrar(); }
});

test("Ajustes muestra la salud del sistema y los problemas como texto", async () => {
  const j = await abrir({ acciones: (c) => c.accion === "conexiones" ? {
    telegram: true, telegram_configurado: true, salud_hora: "2026-12-07T11:00:00Z", copia_ultima: "2026-12-06T07:00:00Z",
    salud: [{ nombre: "Modelo", ok: true, detalle: "responde" }, { nombre: "Google", ok: false, detalle: "<b>perdí</b> el permiso", arreglo: "Reconecte." }],
  } : {} });
  const p = j.pagina;
  try {
    await conSesion(p);
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");
    await p.click("#btnConfig");
    await p.waitForFunction(() => document.querySelector("#conexSaludEstado").textContent.includes("1 problema"));
    assert.ok((await p.textContent("#conexSaludEstado")).includes("Última copia de seguridad"));
    assert.equal(await p.textContent("#conexSaludLista li"), "Google: <b>perdí</b> el permiso. Reconecte.");
    assert.equal(await p.locator("#conexSaludLista b").count(), 0);
  } finally { await j.cerrar(); }
});

test("sesión vencida (más de 7 días desde la verificación): vuelve al inicio con el aviso", async () => {
  const j = await abrir({});
  const p = j.pagina;
  try {
    await conSesion(p, { dias: 8 });
    await p.goto(j.url);
    await p.waitForSelector("#vistaLogin:not([hidden])");
    await p.waitForFunction(() => document.querySelector("#loginMsg").textContent.includes("cada 7 días"));
    assert.ok(await p.isVisible("#formEmail"), "pide el email para iniciar sesión de nuevo");
    assert.equal(await p.evaluate(() => localStorage.getItem("jarvis_sesion")), null, "la sesión local se borra");
    assert.deepEqual(j.errores, []);
  } finally { await j.cerrar(); }
});

test("sesión de hace 6 días: sigue entrando", async () => {
  const j = await abrir({});
  const p = j.pagina;
  try {
    await conSesion(p, { dias: 6 });
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");
    assert.deepEqual(j.errores, []);
  } finally { await j.cerrar(); }
});

test("el servidor avisa que la sesión venció: sale y lo explica", async () => {
  const j = await abrir({ acciones: () => ({ __estado: 401, error: "sesion_vencida", mensaje: "Por seguridad, cada 7 días hay que volver a iniciar sesión" }) });
  const p = j.pagina;
  try {
    await conSesion(p);
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");
    await p.click("#btnConfig");
    await p.waitForSelector("#vistaLogin:not([hidden])");
    await p.waitForFunction(() => document.querySelector("#loginMsg").textContent.includes("cada 7 días"));
  } finally { await j.cerrar(); }
});
