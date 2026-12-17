// =====================================================================
// J.A.R.V.I.S. · Pruebas de la web (navegador común)
// Autor: Maldonado Jorge Matias
// =====================================================================
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { abrir, conSesion, sesion, enMinutos } = require("./comun.js");

const WA = "https://wa.me/5493515551234?text=Llego%20tarde";

test("inicio de sesión: borra datos viejos, pide código y después la app de autenticación", async () => {
  const j = await abrir({
    auth: (ruta, q) => {
      if (ruta === "/auth/v1/otp") return {};
      if (ruta === "/auth/v1/verify") { const s = sesion("aal1"); return { ...s, user: { ...s.user, factors: [] } }; }
      if (ruta === "/auth/v1/user") return { ...sesion().user, factors: [] };
      if (ruta === "/auth/v1/factors" && q.method() === "POST") {
        return { id: "f1", type: "totp", friendly_name: "Jarvis", totp: { qr_code: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>', secret: "SECRETOPRUEBA", uri: "otpauth://x" } };
      }
    },
  });
  try {
    await j.pagina.addInitScript(() => { localStorage.setItem("jarvis_key", "AIzaVIEJA"); localStorage.setItem("jarvis_historial", "[1]"); });
    await j.pagina.goto(j.url);
    await j.pagina.waitForSelector("#formEmail:not([hidden])");
    assert.equal(await j.pagina.evaluate(() => localStorage.getItem("jarvis_key")), null, "la clave vieja se borra del navegador");
    await j.pagina.fill("#loginEmail", "yo@ejemplo.com");
    await j.pagina.click("#formEmail button");
    await j.pagina.waitForSelector("#formCodigo:not([hidden])");
    await j.pagina.fill("#loginCodigo", "123456");
    await j.pagina.click("#formCodigo button:not([type])");
    await j.pagina.waitForSelector("#pasoMfaAlta:not([hidden])");
    await j.pagina.waitForFunction(() => document.querySelector("#mfaSecreto").textContent.includes("SECRETOPRUEBA"));
    assert.deepEqual(j.errores, []);
  } finally { await j.cerrar(); }
});

test("chat: la respuesta del modelo se muestra como texto, nunca como HTML", async () => {
  const j = await abrir({
    chat: () => [["estado", { texto: "CONSULTANDO" }], ["texto", { t: "Veintiocho grados, " }], ["texto", { t: '<img src=x onerror="window.__xss=1">señor.' }],
      ["fin", { texto: 'Veintiocho grados, <img src=x onerror="window.__xss=1">señor.', aviso: null, adjuntos: [] }]],
  });
  try {
    await conSesion(j.pagina);
    await j.pagina.goto(j.url);
    await j.pagina.waitForSelector("#vistaApp:not([hidden])");
    await j.pagina.fill("#txt", "¿Cómo está el clima?");
    await j.pagina.press("#txt", "Enter");
    await j.pagina.waitForFunction(() => [...document.querySelectorAll("#msgs > div")].some((d) => d.textContent.includes("Veintiocho")));
    await j.pagina.waitForTimeout(300);
    assert.equal(await j.pagina.evaluate(() => window.__xss), undefined, "no se ejecuta código del modelo");
    assert.equal(await j.pagina.locator("#msgs img").count(), 0, "no aparece ninguna etiqueta HTML del modelo");
    assert.deepEqual(j.registro.chats, ["¿Cómo está el clima?"]);
    assert.deepEqual(j.errores, []);
  } finally { await j.cerrar(); }
});

test("confirmar en la web: sin huella, abre wa.me en otra pestaña y no llama a nada nativo", async () => {
  let confirmados = 0;
  const j = await abrir({
    rest: { "/rest/v1/acciones_pendientes": [{ id: "11111111-1111-1111-1111-111111111111", tipo: "enviar_whatsapp", resumen: "Abrir WhatsApp con un mensaje para Carlos Gómez", detalle: ["Mensaje: «Llego tarde»"], vence: enMinutos(60) }] },
    acciones: (c) => { if (c.accion === "confirmar") { confirmados++; return { estado: "confirmada", resultado: { abrir: WA } }; } },
  });
  try {
    await conSesion(j.pagina);
    await j.pagina.goto(j.url);
    await j.pagina.waitForSelector("[data-accion] button");
    const ventana = j.pagina.waitForEvent("popup");
    await j.pagina.click('[data-accion] button:has-text("Confirmar")');
    const pop = await ventana;
    await pop.waitForLoadState().catch(() => {});
    assert.equal(confirmados, 1);
    assert.ok(pop.url().startsWith("https://wa.me/5493515551234"));
    assert.equal(await j.pagina.evaluate(() => window.__nativo), undefined);
    assert.deepEqual(j.errores, []);
  } finally { await j.cerrar(); }
});

test("Cerebro: se abre, dibuja (con rayos de sinapsis) y no da errores", async () => {
  const j = await abrir({ viewport: { width: 1280, height: 760 } });
  const p = j.pagina;
  try {
    await conSesion(p);
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");
    await p.click('[data-panel="panelCerebro"]');
    await p.waitForTimeout(1500);
    // Algo se dibujó en el centro del lienzo
    const brillante = await p.evaluate(() => {
      const c = document.querySelector("#canvasCerebro");
      const d = c.getContext("2d").getImageData(c.width / 2 - 20, c.height * .4 - 20, 40, 40).data;
      let max = 0; for (let i = 0; i < d.length; i += 4) max = Math.max(max, d[i] + d[i + 1] + d[i + 2]);
      return max;
    });
    assert.ok(brillante > 600, "el núcleo se ve");
    assert.deepEqual(j.errores, []);
  } finally { await j.cerrar(); }
});

test("Cerebro: los agentes muestran su estado real y atienden las consultas del Guardián", async () => {
  const sitios = [{ id: 1, nombre: "Ventas", categoria: "ventas", url: "https://demo.github.io/", activo: true, estado: "ok", ultima_revision: new Date().toISOString() }];
  const incidentes = [{ id: 2, nombre: "Ventas", sitio_id: 1, tipos: ["cambio", "scripts"], gravedad: 90, medidas: ["silenciar_app"], creado: new Date().toISOString() }];
  const j = await abrir({ viewport: { width: 412, height: 915 }, rest: { "/rest/v1/vigia_sitios": () => sitios, "/rest/v1/incidentes": () => incidentes } });
  const p = j.pagina;
  try {
    await conSesion(p);
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");
    await p.click('[data-panel="panelCerebro"]');
    await p.waitForFunction(() => /analista · 1 incidente · 90/.test(document.querySelector("#consolaCerebro").textContent));
    const consola = await p.textContent("#consolaCerebro");
    assert.match(consola, /vigía · vigilando · 1 app/);
    assert.match(consola, /respuesta · 1 medida lista/);
    // Una consulta que usa proponer_medida pasa por el agente Respuesta (solo el nombre de la función)
    await p.evaluate(async () => (await import("./js/cerebro.js")).traza({ tipo: "herramienta", nombre: "proponer_medida" }));
    await p.waitForFunction(() => /proponer_medida\(\)/.test(document.querySelector("#consolaCerebro").textContent));
    assert.deepEqual(j.errores, []);
  } finally { await j.cerrar(); }
});

test("onda de voz: aparece solo mientras Jarvis habla; Acerca de muestra el logo y el contacto", async () => {
  const j = await abrir();
  try {
    const p = j.pagina;
    await conSesion(p);
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");
    const opacidad = () => p.$eval("#ondas", (c) => Number(getComputedStyle(c).opacity));
    assert.ok((await opacidad()) < .05, "en reposo la onda no se ve");

    await p.evaluate(async () => (await import("./js/ui.js")).setEstado("hablando", "RESPONDIENDO"));
    await p.waitForTimeout(700);
    assert.ok((await opacidad()) > .8, "mientras habla, la onda se ve");

    await p.evaluate(async () => (await import("./js/ui.js")).setEstado("", "EN LÍNEA"));
    await p.waitForTimeout(1200);
    assert.ok((await opacidad()) < .05, "al terminar de hablar, la onda se va");

    // Logo en el encabezado y tarjeta "Acerca de" en Ajustes
    assert.ok(await p.isVisible('header img[alt^="JMM"]'), "logo en el encabezado");
    await p.click("#btnConfig");
    const acerca = await p.textContent(".acerca");
    assert.match(acerca, /Maldonado Jorge Matias/);
    assert.match(acerca, /JMM Gestiones & Tecnología/);
    assert.equal(await p.getAttribute('.acerca a', "href"), "mailto:jorgematiasmaldonado@gmail.com");
    assert.deepEqual(j.errores, []);
  } finally {
    await j.cerrar();
  }
});
