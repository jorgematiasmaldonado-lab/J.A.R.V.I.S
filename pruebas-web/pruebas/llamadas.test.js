// =====================================================================
// J.A.R.V.I.S. · Pruebas: llamadas (Fase 4C)
// (Capacitor simulado: no hace falta un celular)
// Autor: Maldonado Jorge Matias
// =====================================================================
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { abrir, conSesion, comoApp } = require("./comun.js");

test("llamadas: Ajustes las activa con la voz elegida, avisa qué permiso falta y prueba el anuncio", async () => {
  const j = await abrir({});
  const p = j.pagina;
  try {
    await conSesion(p);
    await comoApp(p);
    await p.addInitScript(() => {
      localStorage.setItem("jarvis_voz", "es-ar-x-voz1");
      localStorage.setItem("jarvis_rate", "1.1");
      localStorage.setItem("jarvis_pitch", "0.8");
    });
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");
    await p.click("#btnConfig");
    assert.equal(await p.isVisible("#secLlamadas"), true);
    await p.waitForFunction(() => document.getElementById("llmEstado").textContent === "apagado");
    assert.equal(await p.isDisabled("#llmSiempre"), true, "apagado: las opciones quedan quietas");

    await p.check("#llmActivo");
    await p.waitForFunction(() => window.__nativo.some((x) => x.me === "llamadasConfigurar" && x.op.activo));
    const conf = (await p.evaluate(() => window.__nativo)).filter((x) => x.me === "llamadasConfigurar").pop().op;
    assert.deepEqual(conf, { activo: true, siempre: false, voz: true, nombreVoz: "es-ar-x-voz1", velocidad: 1.1, tono: 0.8 });
    await p.waitForFunction(() => document.getElementById("llmEstado").textContent === "anuncia solo con auriculares o auto");
    assert.equal(await p.isVisible("#llmSinEscucha"), true, "sin escucha permanente no puede atender por voz");
    assert.equal(await p.textContent("#llmPermisosTxt"), "Falta el permiso para: atender y cortar llamadas.");

    // Sin voz: ya no pide el permiso de atender
    await p.uncheck("#llmVoz");
    await p.waitForFunction(() => document.getElementById("llmPermisos").hidden);
    assert.equal(await p.isVisible("#llmSinEscucha"), false);

    await p.click("#llmProbar");
    await p.waitForFunction(() => window.__nativo.some((x) => x.me === "llamadasProbar"));
    assert.deepEqual(j.errores, []);
  } finally { await j.cerrar(); }
});

test("llamadas: en el navegador no aparece", async () => {
  const j = await abrir({});
  const p = j.pagina;
  try {
    await conSesion(p);
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");
    await p.click("#btnConfig");
    assert.equal(await p.isVisible("#secLlamadas"), false);
    assert.deepEqual(j.errores, []);
  } finally { await j.cerrar(); }
});
