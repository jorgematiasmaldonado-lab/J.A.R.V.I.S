// =====================================================================
// J.A.R.V.I.S. · Pruebas de la pantalla Guardián (Fase 6A-1)
// Autor: Maldonado Jorge Matias
// =====================================================================
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { abrir, conSesion } = require("./comun.js");

// Datos de demostración: categorías, sin nombres de clientes
const SITIOS = [
  { id: 1, nombre: "Gestión", categoria: "gestion", url: "https://demo-gestion.github.io/", activo: true, estado: null, ms: null, ultima_revision: null, detalle: null },
  { id: 2, nombre: "<img src=x onerror=alert(1)>", categoria: "ventas", url: "https://demo-ventas.github.io/", activo: true, estado: null, ms: null, ultima_revision: null, detalle: null },
  { id: 3, nombre: "Flota", categoria: "flota", url: "https://demo-flota.github.io/", activo: false, estado: null, ms: null, ultima_revision: null, detalle: null },
];

test("guardián: pestaña propia, apps en órbita, alta, edición y baja por el servidor", async () => {
  let lista = SITIOS.map((s) => ({ ...s }));
  const j = await abrir({
    rest: { "/rest/v1/vigia_sitios": () => lista },
    acciones: (c) => {
      if (c.accion === "guardian_guardar" && c.url.startsWith("http://")) return { __estado: 400, error: "url_invalida", mensaje: "la dirección tiene que empezar con https://" };
      if (c.accion === "guardian_guardar") { lista.push({ ...SITIOS[0], id: 9, nombre: c.nombre, url: c.url }); return { id: 9 }; }
      if (c.accion === "guardian_borrar") { lista = lista.filter((s) => s.id !== c.id); return { ok: true }; }
      return {};
    },
  });
  const p = j.pagina;
  p.on("dialog", (d) => d.accept());
  try {
    await conSesion(p);
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");
    await p.click('.pestana[data-panel="panelGuardian"]');
    await p.waitForSelector("#panelGuardian:not([hidden])");
    await p.waitForFunction(() => document.querySelector("#gdChips").textContent.includes("SISTEMAS 2"));
    assert.match(await p.textContent("#consolaGuardian"), /esperando el primer barrido/);
    assert.equal(await p.locator("#panelGuardian img").count(), 0, "los nombres nunca se interpretan como HTML");
    // El canvas dibuja (no queda en blanco)
    await p.waitForFunction(() => {
      const c = document.querySelector("#canvasGuardian");
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let n = 0; for (let i = 3; i < d.length; i += 400) if (d[i]) n++;
      return n > 50;
    }, null, { timeout: 5000 });

    // Alta con dirección mala: muestra el motivo del servidor
    await p.click("#btnGuardianApps");
    await p.waitForSelector("#gdAdmin:not([hidden])");
    assert.equal(await p.locator("#gdLista > div").count(), 3);
    await p.fill("#gdNombre", "Stock");
    await p.selectOption("#gdCategoria", "stock");
    await p.fill("#gdUrl", "http://demo-stock.github.io/");
    await p.click("#gdGuardar");
    await p.waitForFunction(() => document.querySelector("#gdMsg").textContent.includes("https://"));
    // Alta correcta
    await p.fill("#gdUrl", "https://demo-stock.github.io/");
    await p.click("#gdGuardar");
    await p.waitForFunction(() => document.querySelector("#gdChips").textContent.includes("SISTEMAS 3"));
    const alta = j.registro.acciones.filter((a) => a.accion === "guardian_guardar").at(-1);
    assert.deepEqual(alta, { accion: "guardian_guardar", nombre: "Stock", categoria: "stock", url: "https://demo-stock.github.io/", activo: true });

    // Edición: manda el id
    await p.click('#gdLista button[aria-label="Editar Gestión"]');
    assert.equal(await p.inputValue("#gdNombre"), "Gestión");
    await p.fill("#gdNombre", "Gestión 2");
    await p.click("#gdGuardar");
    await p.waitForFunction(() => document.querySelector("#gdMsg").textContent.includes("Cambios guardados"));
    assert.equal(j.registro.acciones.filter((a) => a.accion === "guardian_guardar").at(-1).id, 1);

    // Baja
    await p.click('#gdLista button[aria-label="Dejar de vigilar Flota"]');
    await p.waitForFunction(() => !document.querySelector("#gdLista").textContent.includes("Flota"));
    assert.ok(j.registro.acciones.some((a) => a.accion === "guardian_borrar" && a.id === 3));

    // Al salir de la pestaña, la animación se detiene
    await p.click('.pestana[data-panel="panelChat"]');
    assert.ok(await p.isHidden("#panelGuardian"));
    // El único error esperado es el 400 que simulamos para la dirección con http://
    assert.deepEqual(j.errores.filter((e) => !e.includes("status of 400")), []);
  } finally { await j.cerrar(); }
});

test("guardián: sin apps cargadas, invita a sumar la primera", async () => {
  const j = await abrir({ rest: { "/rest/v1/vigia_sitios": [] } });
  const p = j.pagina;
  try {
    await conSesion(p);
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");
    await p.click('.pestana[data-panel="panelGuardian"]');
    await p.waitForFunction(() => document.querySelector("#consolaGuardian").textContent.includes("APPS"));
    assert.match(await p.textContent("#gdChips"), /SISTEMAS 0/);
    assert.deepEqual(j.errores, []);
  } finally { await j.cerrar(); }
});

test("guardián: el módulo está en la caché de la app", () => {
  assert.match(fs.readFileSync(`${__dirname}/../../web/sw.js`, "utf8"), /"js\/guardian\.js"/);
});
