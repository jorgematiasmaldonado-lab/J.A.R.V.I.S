// =====================================================================
// J.A.R.V.I.S. · Pruebas: contactos del celular (Fase 4E)
// (Capacitor simulado: no hace falta un celular)
// Autor: Maldonado Jorge Matias
// =====================================================================
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { abrir, conSesion, comoApp } = require("./comun.js");

async function preguntar(p, texto) {
  await p.fill("#txt", texto);
  await p.press("#txt", "Enter");
  await p.waitForFunction((t) => [...document.querySelectorAll("#msgs > div")].some((d) => d.textContent === t), texto);
}

test("contactos: apagados no viaja ninguno; encendidos viajan solo los que coinciden con lo que dijo", async () => {
  const cuerpos = [];
  const j = await abrir({ chat: (c) => { cuerpos.push(c); return [["fin", { texto: "Listo, señor.", aviso: null, adjuntos: [] }]]; } });
  const p = j.pagina;
  try {
    await conSesion(p);
    await comoApp(p);
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");

    await preguntar(p, "mandale a beto que llego tarde");
    await p.waitForFunction(() => document.querySelectorAll("#msgs > div").length >= 3);
    await p.waitForTimeout(200);
    assert.equal(cuerpos.at(-1).contactos_celular, undefined, "apagado: no viaja nada");

    await p.click("#btnConfig");
    assert.equal(await p.isVisible("#secContactos"), true);
    await p.check("#ctcActivo");
    await p.waitForFunction(() => document.getElementById("ctcEstado").textContent.startsWith("4 contactos"));
    await p.click("#btnCerrarModal");

    await preguntar(p, "hola, mandale a Beto que llego tarde");
    await p.waitForTimeout(300);
    const enviados = cuerpos.at(-1).contactos_celular;
    assert.deepEqual(enviados, [{ nombre: "Tío Beto", telefonos: ["3541 11-2233"] }], "solo el que nombró (no «Hola Mundo», no los demás)");

    await preguntar(p, "y a ana rios tambien");
    await p.waitForTimeout(300);
    const nombres = cuerpos.at(-1).contactos_celular.map((c) => c.nombre);
    assert.ok(nombres.includes("Ana Ríos") && nombres.includes("Tío Beto"), "también los de la charla reciente: " + nombres);
    assert.ok(!nombres.includes("Roberto Sosa"));
    assert.deepEqual(j.errores, []);
  } finally { await j.cerrar(); }
});
