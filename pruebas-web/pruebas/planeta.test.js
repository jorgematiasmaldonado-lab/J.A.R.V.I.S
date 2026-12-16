// =====================================================================
// J.A.R.V.I.S. · Pruebas del planeta holográfico (Fase 9A)
// Autor: Maldonado Jorge Matias
//
// · three.js no se descarga antes de entrar (login).
// · Sin WebGL: no hay planeta, no hay errores y el Guardián queda igual.
// · Con WebGL (por software): se pone en alerta con la misma cuenta que el
//   chip «ALERTAS», muestra el nombre como texto y se pausa en otra pestaña.
// Datos de demostración: nombres genéricos, sin datos de clientes.
// =====================================================================
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { abrir, conSesion } = require("./comun.js");

const GL = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
const sitio = (id, nombre, estado) => ({
  id, nombre, categoria: "gestion", url: `https://demo${id}.github.io/`, activo: true, estado, ms: 300,
  ultima_revision: new Date().toISOString(), detalle: estado === "alerta" ? "no responde" : null,
});
const EN_CALMA = [1, 2, 3].map((i) => sitio(i, "App " + i, "ok"));

test("planeta: three.js no se descarga en el login", async () => {
  const j = await abrir();
  const pedidos = [];
  j.pagina.on("request", (r) => pedidos.push(r.url()));
  try {
    await j.pagina.goto(j.url);
    await j.pagina.waitForSelector("#vistaLogin:not([hidden])");
    await j.pagina.waitForTimeout(500);
    assert.ok(!pedidos.some((u) => u.includes("three")), "three.js solo se carga después de entrar");
    assert.equal(await j.pagina.locator("#planeta").count(), 0);
    assert.deepEqual(j.errores, []);
  } finally {
    await j.cerrar();
  }
});

test("planeta: sin WebGL la app queda igual y sin errores", async () => {
  const j = await abrir({ rest: { "/rest/v1/vigia_sitios": EN_CALMA } });
  const p = j.pagina;
  // El navegador "no puede" dibujar en 3D
  await p.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (tipo, ...resto) {
      return /webgl/i.test(tipo) ? null : original.call(this, tipo, ...resto);
    };
  });
  try {
    await conSesion(p);
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");
    await p.waitForFunction(() => document.documentElement.dataset.planeta === "no");
    assert.equal(await p.locator("#planeta").count(), 0);
    await p.click('.pestana[data-panel="panelGuardian"]');
    await p.waitForFunction(() => document.querySelector("#canvasGuardian").dataset.nucleo === "clasico");
    await p.waitForTimeout(800);
    assert.equal(await p.evaluate(() => document.querySelector("#canvasGuardian").dataset.nucleo), "clasico");
    assert.deepEqual(j.errores, []);
  } finally {
    await j.cerrar();
  }
});

test("planeta: alerta real, nombre como texto, núcleo del Guardián y pausa en otra pestaña", async () => {
  let lista = EN_CALMA;
  const j = await abrir({ args: GL, rest: { "/rest/v1/vigia_sitios": () => lista } });
  const p = j.pagina;
  const planeta = () => p.evaluate(() => {
    const c = document.querySelector("#planeta");
    return c && { alerta: c.dataset.alerta, estado: c.dataset.estado, oculto: c.hidden, hud: c.querySelector(".planeta-hud").textContent };
  });
  try {
    await conSesion(p);
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");
    await p.waitForFunction(() => document.querySelector("#planeta")?.dataset.estado === "activo", null, { timeout: 15000 });
    await p.waitForFunction(() => document.querySelector(".planeta-hud")?.textContent.includes("3 SISTEMAS · 3 EN LÍNEA"));
    assert.equal((await planeta()).alerta, "0");

    // Una app en alerta, con un nombre que intenta colarse como HTML
    lista = [...EN_CALMA.slice(0, 2), sitio(3, "<img src=x onerror=alert(1)>", "alerta")];
    await p.click('.pestana[data-panel="panelGuardian"]');
    await p.waitForFunction(() => document.querySelector("#canvasGuardian").dataset.nucleo === "planeta", null, { timeout: 15000 });
    await p.waitForFunction(() => document.querySelector("#gdChips").textContent.includes("ALERTAS 1"));
    const enGuardian = await planeta();
    assert.equal(enGuardian.oculto, true, "en el Guardián el planeta de fondo se oculta");
    assert.equal(enGuardian.estado, "pausado", "y deja de dibujar");
    assert.equal(enGuardian.alerta, "1", "el Guardián le pasa la alerta al planeta");

    await p.click('.pestana[data-panel="panelChat"]');
    await p.waitForFunction(() => document.querySelector("#planeta")?.dataset.estado === "activo");
    const enChat = await planeta();
    assert.equal(enChat.alerta, "1");
    assert.match(enChat.hud, /⚠ ALERTA · <IMG SRC=X ONERROR=ALERT\(1\)>/);
    assert.equal(await p.locator("#planeta img").count(), 0, "el nombre nunca se interpreta como HTML");

    // Otra pestaña (Hoy): se oculta y se pausa
    await p.click('.pestana[data-panel="panelHoy"]');
    const enHoy = await planeta();
    assert.equal(enHoy.oculto, true);
    assert.equal(enHoy.estado, "pausado");
    assert.deepEqual(j.errores, []);
  } finally {
    await j.cerrar();
  }
});
