// =====================================================================
// J.A.R.V.I.S. · Pruebas de la Fase 4D: usar Jarvis sin conexión
// (Hoy guardada, respuestas sin internet y cola que pregunta antes)
// Autor: Maldonado Jorge Matias
// =====================================================================
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { abrir, conSesion, enMinutos } = require("./comun.js");

const enviar = async (p, texto) => { await p.fill("#txt", texto); await p.press("#txt", "Enter"); };
const chatDice = (p, texto) => p.waitForFunction((t) => document.getElementById("msgs").textContent.includes(t), texto, { timeout: 8000 });
const guardado = (p, clave) => p.evaluate((c) => JSON.parse(localStorage.getItem(c) ?? "null"), clave);

test("sin conexión: responde lo básico, anota el resto y pregunta antes de mandarlo", async () => {
  const enUnaHora = enMinutos(60);
  const j = await abrir({
    rest: { "/rest/v1/recordatorios": [{ id: 7, texto: "Llamar al seguro", cuando: enUnaHora, estado: "pendiente", origen: "chat" }] },
    chat: () => [["fin", { texto: "Mensaje enviado, señor.", aviso: null, adjuntos: [] }]],
  });
  const p = j.pagina;
  try {
    await conSesion(p);
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");
    // Al entrar con red se guarda Hoy en el equipo
    await p.waitForFunction(() => (localStorage.getItem("jarvis_hoy_offline") ?? "").includes("Llamar al seguro"));

    await j.ctx.setOffline(true);
    await p.waitForFunction(() => document.getElementById("estado").textContent === "SIN CONEXIÓN");
    const chatsAntes = j.registro.chats.length;

    await enviar(p, "¿Qué hora es?");
    await chatDice(p, "Son las ");
    await enviar(p, "¿Qué recordatorios tengo?");
    await chatDice(p, "Llamar al seguro, hoy a las");
    await enviar(p, "Escribile a Carlos que llego tarde");
    await chatDice(p, "Lo anoté y se lo mando cuando vuelva la señal");
    assert.equal(j.registro.chats.length, chatsAntes, "sin red no se manda nada al servidor");
    assert.deepEqual((await guardado(p, "jarvis_cola")).map((m) => m.texto), ["Escribile a Carlos que llego tarde"]);

    // Hoy muestra lo guardado, con el aviso arriba
    await p.click('[data-panel="panelHoy"]');
    await p.waitForSelector("#hoySinConexion:not([hidden])");
    assert.match(await p.textContent("#hoySinConexion"), /SIN CONEXIÓN · Datos guardados el/);
    assert.ok((await p.textContent("#panelHoy")).includes("Llamar al seguro"));
    await p.click('[data-panel="panelChat"]');

    // Vuelve la señal: pregunta antes de mandar
    await j.ctx.setOffline(false);
    await chatDice(p, "Tengo 1 mensaje pendiente: «Escribile a Carlos que llego tarde». ¿Los envío?");
    assert.equal(j.registro.chats.length, chatsAntes, "no manda nada sin permiso");
    await p.click('#msgs button:has-text("Enviar")');
    await chatDice(p, "Mensaje enviado, señor.");
    assert.deepEqual(j.registro.chats.slice(chatsAntes), ["Escribile a Carlos que llego tarde"]);
    assert.equal(await guardado(p, "jarvis_cola"), null, "la cola quedó vacía");

    // Con red, Hoy vuelve a venir del servidor
    await p.click('[data-panel="panelHoy"]');
    await p.waitForSelector("#hoySinConexion", { state: "hidden" });
    assert.deepEqual(j.errores.filter((e) => !/ERR_INTERNET_DISCONNECTED|Failed to fetch|net::/.test(e)), []);
  } finally {
    await j.cerrar();
  }
});

test("sin conexión al abrir: entra a lo guardado, descarta la cola y al salir no queda nada", async () => {
  const j = await abrir();
  const p = j.pagina;
  try {
    await conSesion(p);
    // Simula abrir la app sin señal (la página igual se sirve, como desde la app o el service worker)
    await p.addInitScript(() => {
      if (sessionStorage.getItem("prueba_lista")) return;
      sessionStorage.setItem("prueba_lista", "1");
      window.__enLinea = false;
      Object.defineProperty(Navigator.prototype, "onLine", { configurable: true, get: () => window.__enLinea !== false });
      localStorage.setItem("jarvis_hoy_offline", JSON.stringify({ guardado: Date.now() - 3600e3, partes: { tareas: [{ id: 1 }, { id: 2 }] } }));
      localStorage.setItem("jarvis_cola", JSON.stringify([{ texto: "Agendá el dentista", ts: Date.now() }]));
    });
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");
    await chatDice(p, "Sin conexión, señor. Puedo decirle la hora");
    assert.equal(await p.textContent("#estado"), "SIN CONEXIÓN");
    assert.ok(!j.registro.pedidos.some((x) => x.includes("/rest/v1/")), "sin red no pide nada al servidor");
    await enviar(p, "qué tengo pendiente");
    await chatDice(p, "Tiene 2 tareas pendientes.");
    assert.equal((await guardado(p, "jarvis_cola")).length, 1, "la cola sigue esperando");

    // Lo guardado vence a las 48 horas
    const vencido = await p.evaluate(async () => {
      const m = await import("./js/sinconexion.js");
      m.guardarHoy("tareas", [1], Date.now() - m.VIGENCIA_MS - 1000);
      return m.leerHoy();
    });
    assert.equal(vencido, null);
    await p.evaluate(() => localStorage.setItem("jarvis_hoy_offline", JSON.stringify({ guardado: Date.now(), partes: {} })));

    // Vuelve la señal: valida la sesión y pregunta por la cola
    await p.evaluate(() => { window.__enLinea = true; window.dispatchEvent(new Event("online")); });
    await chatDice(p, "Toque el reactor y hábleme.");
    await chatDice(p, "Tengo 1 mensaje pendiente");
    await p.click('#msgs button:has-text("Descartar")');
    await chatDice(p, "Listo, descartados.");
    assert.equal(await guardado(p, "jarvis_cola"), null);
    assert.equal(j.registro.chats.length, 0, "lo descartado no se manda");

    // Cerrar sesión borra lo guardado en el equipo
    await p.waitForFunction(() => localStorage.getItem("jarvis_hoy_offline"));
    await p.click("#btnConfig");
    await p.click("#btnSalir");
    await p.waitForSelector("#vistaLogin:not([hidden])");
    assert.equal(await guardado(p, "jarvis_hoy_offline"), null);
    assert.deepEqual(j.errores, []);
  } finally {
    await j.cerrar();
  }
});
