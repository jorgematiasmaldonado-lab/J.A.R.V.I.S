// =====================================================================
// J.A.R.V.I.S. · Pruebas de la pestaña Actividad (Defensa D1)
// Autor: Maldonado Jorge Matias
//
// La línea de arriba muestra el último control de la cadena del registro:
// verde si está íntegro, rojo si alguien lo alteró. Texto siempre como texto.
// =====================================================================
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { abrir, conSesion } = require("./comun.js");

const FILAS = [
  { id: 3, tipo: "chat", herramienta: null, ok: true, canal: "web", creado: new Date().toISOString(), parametros: { llamadas_llm: 1 }, resultado: null },
];

/** Abre Actividad con un control del registro simulado (o ninguno). */
async function verActividad(control) {
  const j = await abrir({
    rest: {
      "/rest/v1/actividad": (q) => (q.url().includes("herramienta=eq.registro") ? (control ? [control] : []) : FILAS),
    },
  });
  await conSesion(j.pagina);
  await j.pagina.goto(j.url);
  await j.pagina.waitForSelector("#vistaApp:not([hidden])");
  await j.pagina.click('.pestana[data-panel="panelActividad"]');
  await j.pagina.waitForSelector("#actCadena:not([hidden])");
  return j;
}

test("actividad D1: sin controles todavía, avisa cuándo es el primero", async () => {
  const j = await verActividad(null);
  try {
    assert.match(await j.pagina.textContent("#actCadena"), /primer control es mañana/);
    assert.deepEqual(j.errores, []);
  } finally {
    await j.cerrar();
  }
});

test("actividad D1: registro íntegro en verde", async () => {
  const j = await verActividad({ ok: true, creado: new Date().toISOString(), resultado: { detalle: "íntegro · 120 fila(s) · código fila 120 · a1b2c3d4e5f6" } });
  try {
    const linea = j.pagina.locator("#actCadena");
    assert.match(await linea.textContent(), /✓ Registro íntegro · 120 fila\(s\) · código fila 120 · a1b2c3d4e5f6/);
    assert.match(await linea.getAttribute("class"), /text-green-300/);
    await j.pagina.waitForFunction(() => document.querySelector("#actLista").textContent.includes("Conversación") || document.querySelectorAll("#actLista > div").length > 0);
  } finally {
    await j.cerrar();
  }
});

test("actividad D1: registro alterado en rojo, con el detalle como texto", async () => {
  const j = await verActividad({ ok: false, creado: new Date().toISOString(), resultado: { detalle: "falta la fila 42 <img src=x onerror=alert(1)>" } });
  try {
    const linea = j.pagina.locator("#actCadena");
    assert.match(await linea.textContent(), /⚠ Registro alterado: falta la fila 42 <img/);
    assert.match(await linea.getAttribute("class"), /text-red-300/);
    assert.equal(await j.pagina.locator("#actCadena img").count(), 0, "el detalle nunca se interpreta como HTML");
    assert.deepEqual(j.errores, []);
  } finally {
    await j.cerrar();
  }
});
