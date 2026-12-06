// =====================================================================
// J.A.R.V.I.S. · Pruebas de la web dentro de la app de Android
// (Capacitor simulado: no hace falta un celular)
// Autor: Maldonado Jorge Matias
// =====================================================================
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { abrir, conSesion, comoApp, enMinutos } = require("./comun.js");

const WA = "https://wa.me/5493515551234?text=Llego%20tarde";

test("app: avisos en el celular, huella en Confirmar, voz nativa y voces en Ajustes", async () => {
  const enUnaHora = enMinutos(60), enDosHoras = enMinutos(120);
  let confirmados = 0;
  const j = await abrir({
    rest: {
      "/rest/v1/recordatorios": [
        { id: 7, texto: "Llamar al seguro", cuando: enUnaHora, estado: "pendiente", origen: "chat" },
        { id: 8, texto: "Ya avisado", cuando: enUnaHora, estado: "avisado", origen: "chat" }],
      "/rest/v1/acciones_pendientes": [{ id: "11111111-1111-1111-1111-111111111111", tipo: "enviar_whatsapp", resumen: "Abrir WhatsApp con un mensaje para Carlos Gómez", detalle: ["Mensaje: «Llego tarde»"], vence: enUnaHora }],
    },
    acciones: (c) => {
      if (c.accion === "agenda_hoy") return { conectado: true, eventos: [{ titulo: "Reunión de jefes", lugar: "Cuartel", dia: "hoy", hora: "10:00", inicio: enDosHoras }] };
      if (c.accion === "confirmar") { confirmados++; return { estado: "confirmada", resultado: { abrir: WA } }; }
    },
    chat: () => [["fin", { texto: "Son las diez, señor. Todo en orden.", aviso: null, adjuntos: [] }]],
  });
  const p = j.pagina;
  const nativo = () => p.evaluate(() => window.__nativo);
  try {
    await conSesion(p);
    await comoApp(p);
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");
    await p.waitForFunction(() => window.__nativo.some((n) => n.me === "schedule"), null, { timeout: 8000 });
    let n = await nativo();
    const prog = n.find((x) => x.me === "schedule").op.notifications;
    assert.ok(n.some((x) => x.me === "requestPermissions"), "pide permiso de notificaciones");
    assert.ok(n.some((x) => x.me === "createChannel" && x.op.visibility === 0), "canal privado en la pantalla bloqueada");
    assert.ok(n.some((x) => x.me === "cancel" && x.op.notifications[0].id === 99), "borra los avisos viejos");
    assert.equal(prog.length, 2);
    assert.ok(prog.some((a) => a.body === "Llamar al seguro" && a.schedule.at === enUnaHora), "programa el recordatorio pendiente");
    const reu = prog.find((a) => a.body.startsWith("Reunión de jefes"));
    assert.ok(reu && Date.parse(reu.schedule.at) === Date.parse(enDosHoras) - 600_000 && reu.body.includes("Cuartel"), "reunión: 10 minutos antes");
    assert.equal(await p.evaluate(async () => (await navigator.serviceWorker?.getRegistrations?.())?.length ?? 0), 0, "sin service worker en la app");

    // Huella cancelada: no se ejecuta nada
    await p.waitForSelector("[data-accion] button");
    await p.evaluate(() => { window.__huella = false; });
    await p.click('[data-accion] button:has-text("Confirmar")');
    await p.waitForFunction(() => document.querySelector("[data-accion]").textContent.includes("no se verificó su identidad"));
    assert.equal(confirmados, 0);
    // Con huella: se confirma una vez y se abre WhatsApp
    await p.evaluate(() => { window.__huella = true; });
    await p.click('[data-accion] button:has-text("Confirmar")');
    await p.waitForFunction(() => document.querySelector("[data-accion]").textContent.includes("Se abrió WhatsApp"));
    n = await nativo();
    assert.equal(confirmados, 1);
    assert.ok(n.some((x) => x.me === "abrirExterno" && x.op.url === WA));
    assert.ok(n.some((x) => x.me === "verificarIdentidad" && x.op.motivo.includes("Carlos Gómez")));

    // Voz: micrófono del celular → chat → respuesta con la voz del celular
    await p.evaluate(() => { window.__nativo = []; });
    await p.click("#reactor");
    await p.waitForFunction(() => window.__nativo.some((x) => x.me === "hablar" && x.op.texto.includes("diez")), null, { timeout: 8000 });
    n = await nativo();
    assert.ok(j.registro.chats.includes("qué hora es"));
    assert.ok(n.some((x) => x.me === "escuchar" && x.op.idioma === "es-AR"));

    await p.click("#btnConfig");
    assert.ok((await p.textContent("#cfgVoz")).includes("es-ar-x-voz1"), "Ajustes muestra las voces del celular");

    // Fase 4B-1: prueba de la palabra "Jarvis" (Vosk simulado)
    assert.equal(await p.isVisible("#secPalabra"), true, "la prueba aparece en la app");
    await p.selectOption("#palModo", "gramatica");
    await p.click("#palBoton");
    await p.waitForFunction(() => document.getElementById("palDetecciones").textContent === "1");
    assert.equal(await p.textContent("#palOido"), "hola jarvis");
    assert.ok((await p.textContent("#palLista")).includes("hola jarvis"));
    assert.equal(await p.textContent("#palBateria"), "80→80%");
    n = await nativo();
    assert.ok(n.some((x) => x.me === "palabraPrueba" && x.op.modo === "gramatica"));
    // Al cerrar Ajustes, la prueba se detiene sola
    await p.click("#btnCerrarModal");
    await p.waitForFunction(() => window.__nativo.some((x) => x.me === "palabraParar"));
    assert.equal(await p.textContent("#palBoton"), "▶ Empezar");
    assert.ok((await p.textContent("#palResumen")).includes("1 detecciones"));
    assert.deepEqual(j.errores, []);
  } finally { await j.cerrar(); }
});
