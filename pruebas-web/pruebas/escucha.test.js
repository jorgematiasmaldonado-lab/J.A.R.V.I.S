// =====================================================================
// J.A.R.V.I.S. · Pruebas: escucha permanente y celular bloqueado (Fase 4B-2)
// (Capacitor simulado: no hace falta un celular)
// Autor: Maldonado Jorge Matias
// =====================================================================
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { abrir, conSesion, comoApp } = require("./comun.js");

test("escucha: Ajustes la activa con horario; al oír Jarvis bloqueado, vista mínima y servidor en modo bloqueado", async () => {
  const cuerpos = [];
  const j = await abrir({
    chat: (c) => { cuerpos.push(c); return [["texto", { t: "Son las diez, señor." }], ["fin", { texto: "Son las diez, señor.", aviso: null, adjuntos: [] }]]; },
  });
  const p = j.pagina;
  try {
    await conSesion(p);
    await comoApp(p);
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");

    // Ajustes: la sección aparece en la app y guarda el horario
    await p.click("#btnConfig");
    assert.equal(await p.isVisible("#secEscucha"), true);
    await p.waitForFunction(() => document.getElementById("escEstado").textContent === "apagada");
    await p.fill("#escDesde", "08:30");
    await p.check("#escActivo");
    await p.waitForFunction(() => window.__nativo.some((x) => x.me === "escuchaConfigurar" && x.op.activo));
    const conf = (await p.evaluate(() => window.__nativo)).filter((x) => x.me === "escuchaConfigurar").pop().op;
    assert.deepEqual(conf, { activo: true, desde: 510, hasta: 1380, bloqueado: true });
    assert.equal(await p.isVisible("#escSuperposicion"), true, "pide Mostrar sobre otras apps");
    assert.equal(await p.isVisible("#escPantallaCompleta"), true, "pide pantalla completa");
    assert.equal(await p.isVisible("#escXiaomi"), true, "muestra los permisos de Xiaomi");
    await p.click("#escPermisoXiaomi");
    await p.waitForFunction(() => window.__nativo.some((x) => x.me === "abrirPermisosApp"));
    await p.click("#btnCerrarModal");

    // Oyó "Jarvis" con el celular bloqueado
    await p.waitForFunction(() => !!window.__eventos?.despertar);
    await p.evaluate(() => { window.__bloqueado = true; window.__eventos.despertar({ bloqueado: true, responder: true }); });
    await p.waitForSelector("#vistaBloqueo:not([hidden])");
    await p.waitForFunction(() => document.getElementById("vbRespuesta").textContent.includes("Son las diez"), null, { timeout: 8000 });
    assert.equal(await p.textContent("#vbPregunta"), "«qué hora es»");
    assert.equal(cuerpos.at(-1).bloqueado, true, "el servidor sabe que está bloqueado");

    // Desbloqueó: vuelve la app completa y lo que sigue ya no va bloqueado
    await p.evaluate(() => { window.__bloqueado = false; window.__eventos.bloqueo({ bloqueado: false }); });
    await p.waitForSelector("#vistaBloqueo", { state: "hidden" });
    assert.equal(await p.textContent("#vbRespuesta"), "", "no queda nada a la vista");
    await p.fill("#txt", "hola");
    await p.press("#txt", "Enter");
    await p.waitForFunction(() => [...document.querySelectorAll("#msgs > div")].some((d) => d.textContent === "hola"));
    await p.waitForTimeout(300);
    assert.equal(cuerpos.at(-1).mensaje, "hola");
    assert.equal(cuerpos.at(-1).bloqueado, undefined);
    assert.deepEqual(j.errores, []);
  } finally { await j.cerrar(); }
});

test("escucha: en el navegador no aparece y no manda el modo bloqueado", async () => {
  const j = await abrir({});
  const p = j.pagina;
  try {
    await conSesion(p);
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");
    await p.click("#btnConfig");
    assert.equal(await p.isVisible("#secEscucha"), false);
    assert.equal(await p.isVisible("#vistaBloqueo"), false);
    assert.deepEqual(j.errores, []);
  } finally { await j.cerrar(); }
});
