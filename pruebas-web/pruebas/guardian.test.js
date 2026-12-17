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
    assert.deepEqual(alta, { accion: "guardian_guardar", nombre: "Stock", categoria: "stock", url: "https://demo-stock.github.io/", activo: true, repo: "", registro_abierto: false });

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

test("guardián 6A-2: estados reales, tarjeta de alerta, aprobar y revisar ahora", async () => {
  const hace = (min) => new Date(Date.now() - min * 60e3).toISOString();
  let lista = [
    { id: 1, nombre: "Gestión", categoria: "gestion", url: "https://demo-gestion.github.io/", repo: "demo/gestion", activo: true, estado: "ok", problema: null, ms: 180, ultima_revision: hace(3), detalle: null, huella: "a" },
    { id: 2, nombre: "Ventas", categoria: "ventas", url: "https://demo-ventas.github.io/", repo: null, activo: true, estado: "alerta", problema: "scripts", ms: 240, ultima_revision: hace(3), detalle: "script de un sitio nuevo: malo.example.ru", huella: "b" },
    { id: 3, nombre: "Flota", categoria: "flota", url: "https://demo-flota.github.io/", repo: null, activo: true, estado: "aviso", problema: "lento", ms: 4100, ultima_revision: hace(3), detalle: "responde lento: 4100 ms", huella: "c" },
  ];
  const j = await abrir({
    rest: { "/rest/v1/vigia_sitios": () => lista },
    acciones: (c) => {
      if (c.accion === "guardian_aprobar") { lista = lista.map((s) => (s.id === c.id ? { ...s, estado: "ok", problema: null, detalle: null } : s)); return { ok: true }; }
      if (c.accion === "guardian_revisar") return { revisadas: 3, ok: 2, avisos: 1, alertas: 0, enviados: 0, aprobadas_solas: 0 };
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
    await p.waitForSelector("#gdAlerta:not([hidden])");
    const tarjeta = await p.textContent("#gdAlerta");
    assert.match(tarjeta, /ALERTA · VENTAS/);
    assert.match(tarjeta, /malo\.example\.ru/);
    assert.match(await p.textContent("#gdChips"), /ALERTAS 1/);
    assert.match(await p.textContent("#consolaGuardian"), /último barrido hace 3 min/);
    // Aprobar desde la tarjeta
    await p.click("#gdAlerta button");
    await p.waitForSelector("#gdAlerta", { state: "hidden" });
    assert.ok(j.registro.acciones.some((a) => a.accion === "guardian_aprobar" && a.id === 2));
    // Revisar ahora
    await p.click("#btnGuardianRevisar");
    await p.waitForFunction(() => document.querySelector("#consolaGuardian").textContent.includes("barrido manual"));
    // La lista muestra el estado y el repositorio
    await p.click("#btnGuardianApps");
    const texto = await p.textContent("#gdLista");
    assert.match(texto, /en línea · 180 ms/);
    assert.match(texto, /demo\/gestion/);
    assert.match(texto, /responde lento/);
    await p.click('#gdLista button[aria-label="Editar Gestión"]');
    assert.equal(await p.inputValue("#gdRepo"), "demo/gestion");
    assert.deepEqual(j.errores, []);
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

test("guardián: vigía del código (Fase 6B) muestra cantidades, nunca HTML ni claves", async () => {
  const hace = (min) => new Date(Date.now() - min * 60e3).toISOString();
  const lista = [
    { id: 1, nombre: "Gestión", categoria: "gestion", url: "https://demo-gestion.github.io/", repo: "demo/gestion", activo: true, estado: "ok", problema: null, ms: 180, ultima_revision: hace(3), detalle: null, huella: "a" },
  ];
  const codigo = [
    { repo: "demo/gestion", privado: false, estado: "alerta", detalle: "1 clave expuesta", claves: 1, libs_criticas: 0, libs_altas: 0, libs_otras: 0, codigo_graves: 0, codigo_otros: 0, fuentes: { claves: "ok" }, revisado: hace(10) },
    { repo: "demo/<img src=x onerror=alert(1)>", privado: true, estado: "aviso", detalle: "2 librerías con fallas", claves: 0, libs_criticas: 0, libs_altas: 2, libs_otras: 0, codigo_graves: 0, codigo_otros: 0, fuentes: {}, revisado: hace(10) },
    { repo: "demo/limpio", privado: false, estado: "ok", detalle: null, claves: 0, libs_criticas: 0, libs_altas: 0, libs_otras: 0, codigo_graves: 0, codigo_otros: 0, fuentes: {}, revisado: hace(10) },
  ];
  const j = await abrir({ rest: { "/rest/v1/vigia_sitios": () => lista, "/rest/v1/vigia_codigo": () => codigo } });
  const p = j.pagina;
  try {
    await conSesion(p);
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");
    await p.click('.pestana[data-panel="panelGuardian"]');
    await p.waitForFunction(() => document.querySelector("#gdChips").textContent.includes("CÓDIGO 1"));
    assert.match(await p.textContent("#consolaGuardian"), /código · demo\/gestion: 1 clave expuesta/);
    await p.click("#btnGuardianApps");
    assert.match(await p.textContent("#gdLista"), /código: 1 clave expuesta/);
    const cod = await p.textContent("#gdCodigo");
    assert.match(cod, /3 repositorios · revisado hace 10 min/);
    assert.match(cod, /privado/);
    assert.match(cod, /limpio.*sin avisos/);
    // La alerta va primero
    assert.match(await p.locator("#gdCodigo > div").first().textContent(), /gestion/);
    assert.equal(await p.locator("#panelGuardian img").count(), 0, "los nombres nunca se interpretan como HTML");
    assert.deepEqual(j.errores, []);
  } finally { await j.cerrar(); }
});

test("guardián: rótulo según el problema, hora de detección y repositorios sin app en el radar", async () => {
  const hace = (min) => new Date(Date.now() - min * 60e3).toISOString();
  const detectado = new Date(Date.now() - 300 * 60e3);
  const lista = [
    { id: 1, nombre: "Ventas", categoria: "ventas", url: "https://demo-ventas.github.io/", repo: "demo/ventas", activo: true, estado: "aviso", problema: "cambio", ms: 795, ultima_revision: hace(2), problema_desde: detectado.toISOString(), detalle: "la página cambió sin una publicación suya", huella: "a" },
    { id: 2, nombre: "Stock", categoria: "stock", url: "https://demo-stock.github.io/", repo: null, activo: true, estado: "aviso", problema: "lento", ms: 4100, ultima_revision: hace(2), detalle: "responde lento: 4100 ms", huella: "b" },
  ];
  const fila = (repo, estado, extra = {}) => ({ repo, privado: false, estado, detalle: null, claves: 0, libs_criticas: 0, libs_altas: 0, libs_otras: 0, codigo_graves: 0, codigo_otros: 0, fuentes: {}, revisado: hace(5), ...extra });
  const codigo = [fila("demo/ventas", "ok"), fila("demo/registro", "alerta", { claves: 1 }), fila("demo/tesoreria", "ok"), fila("demo/hotdog", "aviso", { libs_altas: 7 })];
  const j = await abrir({ rest: { "/rest/v1/vigia_sitios": () => lista, "/rest/v1/vigia_codigo": () => codigo } });
  const p = j.pagina;
  // Se anota todo lo que se escribe en el canvas
  await p.addInitScript(() => {
    window.__textos = new Set();
    const orig = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (t, ...r) { window.__textos.add(String(t)); return orig.call(this, t, ...r); };
  });
  try {
    await conSesion(p);
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");
    await p.click('.pestana[data-panel="panelGuardian"]');
    await p.waitForSelector("#gdAlerta:not([hidden])");
    const hora = detectado.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });
    assert.ok((await p.textContent("#gdAlerta")).includes(`Detectado ${hora}`), "muestra cuándo apareció, no el último barrido");
    await p.waitForFunction(() => ["CAMBIÓ · REVISAR", "REGISTRO", "TESORERIA", "HOTDOG", "1 CLAVE", "7 LIBRERÍAS"].every((x) => window.__textos.has(x)), null, { timeout: 5000 });
    const textos = await p.evaluate(() => [...window.__textos]);
    assert.ok(textos.includes("LENTO · 4100 ms"));
    assert.ok(!textos.includes("LENTO · 795 ms"), "un cambio ya no se rotula LENTO");
    assert.deepEqual(j.errores, []);
  } finally { await j.cerrar(); }
});

test("guardián: una app con su repositorio no queda repetida como rombo, aunque el dueño esté mal escrito", async () => {
  const h = new Date(Date.now() - 120e3).toISOString();
  const lista = [{ id: 1, nombre: "Asistente", categoria: "app", url: "https://demo.github.io/", repo: "otro-dueno/j.a.r.v.i.s", activo: true, estado: "ok", problema: null, ms: 150, ultima_revision: h, detalle: null, huella: "a" }];
  const fila = (repo, extra = {}) => ({ repo, privado: false, estado: "aviso", detalle: "16 librerías con fallas", claves: 0, libs_criticas: 0, libs_altas: 16, libs_otras: 0, codigo_graves: 0, codigo_otros: 0, fuentes: {}, revisado: h, ...extra });
  const codigo = [fila("dueno/J.A.R.V.I.S"), fila("dueno/tesoreria", { estado: "ok", libs_altas: 0, detalle: null })];
  const j = await abrir({ rest: { "/rest/v1/vigia_sitios": () => lista, "/rest/v1/vigia_codigo": () => codigo } });
  const p = j.pagina;
  await p.addInitScript(() => {
    window.__textos = new Set();
    const orig = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (t, ...r) { window.__textos.add(String(t)); return orig.call(this, t, ...r); };
  });
  try {
    await conSesion(p);
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");
    await p.click('.pestana[data-panel="panelGuardian"]');
    await p.waitForFunction(() => window.__textos.has("TESORERIA") && window.__textos.has("ASISTENTE"), null, { timeout: 5000 });
    const textos = await p.evaluate(() => [...window.__textos]);
    assert.ok(!textos.includes("J.A.R.V.I.S"), "el repositorio de la app no se dibuja otra vez como rombo");
    await p.click("#btnGuardianApps");
    assert.match(await p.textContent("#gdLista"), /código: 16 librerías con fallas/);
    assert.deepEqual(j.errores, []);
  } finally { await j.cerrar(); }
});

test("guardián: vigía de las bases (Fase 6C) muestra tablas abiertas y nunca interpreta HTML", async () => {
  const hace = (min) => new Date(Date.now() - min * 60e3).toISOString();
  const lista = [
    { id: 1, nombre: "Tesorería", categoria: "tesoreria", url: "https://demo-tesoreria.github.io/", repo: null, activo: true, estado: "ok", problema: null, ms: 200, ultima_revision: hace(3), detalle: null, huella: "a" },
    { id: 2, nombre: "Registro", categoria: "personal", url: "https://demo-registro.github.io/", repo: null, activo: true, estado: "ok", problema: null, ms: 210, ultima_revision: hace(3), detalle: null, huella: "b" },
  ];
  const bases = [
    { sitio_id: 1, motor: "supabase", estado: "alerta", detalle: "1 tabla abierta a cualquiera", expuestas: [{ nombre: "<img src=x onerror=alert(1)>", filas: 12 }], protegidas: 3, vacias: 1, errores: 0, clave_servicio: true, revisado: hace(7) },
    { sitio_id: 2, motor: "firebase", estado: "ok", detalle: "5 tablas cerradas para un desconocido.", expuestas: [], protegidas: 5, vacias: 0, errores: 0, clave_servicio: false, revisado: hace(7) },
  ];
  const pedidas = [];
  const j = await abrir({ rest: {
    "/rest/v1/vigia_sitios": () => lista,
    "/rest/v1/vigia_codigo": () => [],
    "/rest/v1/vigia_bases": (q) => { pedidas.push(q.url()); return bases; },
  } });
  const p = j.pagina;
  try {
    await conSesion(p);
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");
    await p.click('.pestana[data-panel="panelGuardian"]');
    await p.waitForFunction(() => document.querySelector("#gdChips").textContent.includes("BASES 1"));
    assert.match(await p.textContent("#consolaGuardian"), /base · Tesorería: 1 tabla abierta a cualquiera/);
    await p.click("#btnGuardianApps");
    assert.match(await p.textContent("#gdLista"), /base: Firebase · cerrada/);
    const txt = await p.textContent("#gdBases");
    assert.match(txt, /2 apps · probado hace 7 min/);
    assert.match(txt, /clave de servicio/);
    assert.match(txt, /12 filas visibles sin sesión/);
    assert.match(await p.locator("#gdBases > div").first().textContent(), /Tesorería · Supabase/);
    assert.equal(await p.locator("#panelGuardian img").count(), 0, "los nombres de tablas nunca se interpretan como HTML");
    assert.ok(pedidas.length && pedidas.every((u) => !u.includes("clave_publica")), "la web nunca pide la clave pública");
    assert.deepEqual(j.errores, []);
  } finally { await j.cerrar(); }
});

test("guardián: sensor de la base (Fase 6C-2) genera el SQL, muestra el estado y guarda el registro abierto", async () => {
  const hace = (min) => new Date(Date.now() - min * 60e3).toISOString();
  const lista = [
    { id: 1, nombre: "Tesorería", categoria: "tesoreria", url: "https://demo-tesoreria.github.io/", repo: null, activo: true, estado: "ok", problema: null, ms: 200, ultima_revision: hace(3), detalle: null, huella: "a", registro_abierto: false },
  ];
  const bases = [{ sitio_id: 1, motor: "supabase", estado: "ok", detalle: "3 tablas cerradas para un desconocido.", expuestas: [], protegidas: 3, vacias: 0, errores: 0, clave_servicio: false, revisado: hace(7) }];
  const sensores = [{ sitio_id: 1, instalado: true, estado: "alerta", detalle: "1 tabla sin RLS · 4 usuarios", sin_rls: ["<img src=x onerror=alert(1)>"], politicas_abiertas: [], funciones_anon: ["publica_x"], usuarios: 4, nuevos_24h: 0, ingresos_1h: 1, revisado: hace(5) }];
  const pedidas = [];
  const j = await abrir({
    rest: {
      "/rest/v1/vigia_sitios": () => lista, "/rest/v1/vigia_codigo": () => [], "/rest/v1/vigia_bases": () => bases,
      "/rest/v1/vigia_sensores": (q) => { pedidas.push(q.url()); return sensores; },
    },
    acciones: (c) => c.accion === "guardian_sensor" ? { sql: "-- Sensor de J.A.R.V.I.S.\ncreate or replace function public.sensor_jarvis(token text)", proyecto: "abcdefghijklmnopqrst" } : c.accion === "guardian_guardar" ? { id: 1 } : {},
  });
  const p = j.pagina;
  p.on("dialog", (d) => d.accept());
  try {
    await conSesion(p);
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");
    await p.click('.pestana[data-panel="panelGuardian"]');
    await p.waitForFunction(() => document.querySelector("#gdChips").textContent.includes("BASES 1"));
    assert.match(await p.textContent("#consolaGuardian"), /sensor · Tesorería: 1 tabla sin RLS/);
    await p.click("#btnGuardianApps");
    assert.match(await p.textContent("#gdLista"), /sensor: 1 tabla sin RLS/);
    assert.match(await p.textContent("#gdBases"), /<img src=x onerror=alert\(1\)>: sin RLS/);
    assert.match(await p.textContent("#gdBases"), /función publica_x/);
    await p.click("text=Sensor: SQL nuevo");
    await p.waitForSelector("#gdSensorSql textarea");
    assert.match(await p.inputValue("#gdSensorSql textarea"), /sensor_jarvis/);
    assert.match(await p.textContent("#gdSensorSql"), /proyecto abcdefghijklmnopqrst/);
    assert.ok(j.registro.acciones.some((a) => a.accion === "guardian_sensor" && a.id === 1));
    // Editar y marcar registro abierto
    await p.click('button[aria-label="Editar Tesorería"]');
    await p.check("#gdRegistro");
    await p.click("#gdGuardar");
    await p.waitForFunction(() => document.querySelector("#gdMsg").textContent.includes("Cambios guardados"));
    assert.equal(j.registro.acciones.find((a) => a.accion === "guardian_guardar").registro_abierto, true);
    assert.equal(await p.locator("#panelGuardian img").count(), 0, "los nombres de tablas nunca se interpretan como HTML");
    assert.ok(pedidas.every((u) => !u.includes("token")), "la web nunca pide la contraseña del sensor");
    assert.deepEqual(j.errores, []);
  } finally { await j.cerrar(); }
});

test("guardián: incidentes del Analista con pasos, medida que solo arma la tarjeta y descartar (Fase 7)", async () => {
  const hace = (min) => new Date(Date.now() - min * 60e3).toISOString();
  const lista = [
    { id: 1, nombre: "Ventas", categoria: "ventas", url: "https://demo-ventas.github.io/", repo: null, activo: true, estado: "alerta", problema: "scripts", ms: 200, ultima_revision: hace(3), detalle: "script nuevo", huella: "a", registro_abierto: false },
  ];
  let incidentes = [{
    id: 3, nombre: "<img src=x onerror=alert(1)>", sitio_id: 1, tipos: ["scripts", "cambio"], gravedad: 100,
    explicacion: "La página cambió y además carga un script de un sitio nuevo.", explicada_con_ia: true,
    pasos: ["Abra la página y fíjese si el script nuevo lo agregó usted.", "Apruebe la versión solo si el cambio es suyo."],
    medidas: ["aprobar_version", "silenciar_app"], creado: hace(30),
  }];
  const accion = { id: "22222222-2222-2222-2222-222222222222", tipo: "medida_incidente", resumen: "Silenciar 24 horas los avisos de esta app: Ventas", detalle: ["Incidente 3."], vence: new Date(Date.now() + 9e5).toISOString() };
  const j = await abrir({
    rest: { "/rest/v1/vigia_sitios": () => lista, "/rest/v1/incidentes": () => incidentes },
    acciones: (c) => {
      if (c.accion === "incidente_medida") return { accion };
      if (c.accion === "incidente_descartar") { incidentes = []; return { ok: true }; }
      if (c.accion === "confirmar") return { estado: "confirmada", resultado: { medida: "silenciar_app", silenciada_hasta: new Date(Date.now() + 864e5).toISOString() } };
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
    await p.waitForSelector("#gdIncidentes:not([hidden])");
    assert.match(await p.textContent("#gdIncBoton"), /1 INCIDENTE · 100\/100/);
    await p.click("#gdIncBoton");
    await p.waitForSelector("#gdIncLista:not([hidden])");
    assert.match(await p.textContent("#gdIncLista"), /Abra la página y fíjese/);
    assert.match(await p.textContent("#gdIncLista"), /explicado con IA/);
    assert.equal(await p.locator("#panelGuardian img").count(), 0, "el nombre nunca se interpreta como HTML");

    // La medida solo pide la tarjeta: se abre el Chat con Confirmar y no se ejecuta nada todavía
    await p.click("#gdIncLista >> text=Silenciar 24 h");
    await p.waitForSelector("#panelChat:not([hidden])");
    await p.waitForSelector(`[data-accion="${accion.id}"]`);
    assert.deepEqual(j.registro.acciones.find((a) => a.accion === "incidente_medida"), { accion: "incidente_medida", id: 3, medida: "silenciar_app" });
    assert.ok(!j.registro.acciones.some((a) => a.accion === "confirmar"), "la medida corrió sin tocar Confirmar");
    await p.click(`[data-accion="${accion.id}"] button:has-text("Confirmar")`);
    await p.waitForFunction((id) => document.querySelector(`[data-accion="${id}"]`).textContent.includes("no le llegan avisos"), accion.id);

    // Descartar: vuelve al Guardián y el panel desaparece
    await p.click('.pestana[data-panel="panelGuardian"]');
    await p.waitForSelector("#gdIncidentes:not([hidden])");
    if (await p.isHidden("#gdIncLista")) await p.click("#gdIncBoton");
    await p.click("#gdIncLista >> text=Descartar");
    await p.waitForSelector("#gdIncidentes", { state: "hidden" });
    assert.ok(j.registro.acciones.some((a) => a.accion === "incidente_descartar" && a.id === 3));
    assert.deepEqual(j.errores, []);
  } finally { await j.cerrar(); }
});

test("guardián: los tres agentes con estado real, ficha sin HTML y toque en el radar", async () => {
  const hace = (min) => new Date(Date.now() - min * 60e3).toISOString();
  const lista = [
    { id: 1, nombre: "Ventas", categoria: "ventas", url: "https://demo-ventas.github.io/", repo: null, activo: true, estado: "ok", ms: 200, ultima_revision: hace(4), detalle: null, huella: "a" },
    { id: 2, nombre: "Stock", categoria: "stock", url: "https://demo-stock.github.io/", repo: null, activo: true, estado: "aviso", problema: "cambio", ms: 210, ultima_revision: hace(4), detalle: "cambió", huella: "b" },
  ];
  const incidentes = [{ id: 7, nombre: "<img src=x onerror=alert(1)>", sitio_id: 2, tipos: ["cambio", "codigo_grave"], gravedad: 85,
    explicacion: "Cambió y tiene código riesgoso.", explicada_con_ia: false, pasos: [], medidas: ["silenciar_app", "aprobar_version"], creado: hace(30) }];
  const j = await abrir({ rest: { "/rest/v1/vigia_sitios": () => lista, "/rest/v1/incidentes": () => incidentes } });
  const p = j.pagina;
  try {
    await p.setViewportSize({ width: 412, height: 915 });
    await conSesion(p);
    await p.goto(j.url);
    await p.waitForSelector("#vistaApp:not([hidden])");
    await p.click('.pestana[data-panel="panelGuardian"]');
    await p.waitForSelector("#gdIncidentes:not([hidden])");

    // Analista: ficha por el botón accesible, con los datos reales y el nombre como texto
    await p.focus('#gdAgentesBotones [data-agente="analista"]'); await p.keyboard.press("Enter");
    await p.waitForSelector("#gdAgente:not([hidden])");
    const ficha = await p.textContent("#gdAgente");
    assert.match(ficha, /ANALISTA/);
    assert.match(ficha, /abiertos: 1 · gravedad máx\. 85\/100/);
    assert.match(ficha, /<img src=x/, "el nombre se muestra como texto");
    assert.equal(await p.locator("#panelGuardian img").count(), 0);
    // "Ver incidentes" abre la lista del Analista
    await p.click("#gdAgente >> text=VER INCIDENTES");
    await p.waitForSelector("#gdIncLista:not([hidden])");
    assert.ok(await p.isHidden("#gdAgente"));

    // Respuesta: cuenta las medidas, sin ejecutar nada
    await p.focus('#gdAgentesBotones [data-agente="respuesta"]'); await p.keyboard.press("Enter");
    assert.match(await p.textContent("#gdAgente"), /medidas listas: 2/);
    assert.ok(!j.registro.acciones.some((a) => a.accion === "incidente_medida" || a.accion === "confirmar"), "abrir la ficha no propone ni ejecuta");

    // Vigía: tocar su emblema en el radar abre su ficha (fila de arriba en el celular)
    await p.click("#gdAgente .gd-agente-x");
    const caja = await p.locator("#canvasGuardian").boundingBox();
    const sep = Math.min(caja.width * .3, 125);
    await p.mouse.click(caja.x + caja.width / 2 - sep, caja.y + 38);
    await p.waitForSelector("#gdAgente:not([hidden])");
    assert.match(await p.textContent("#gdAgente"), /apps vigiladas: 2[\s\S]*con aviso ahora: 1/);
    assert.deepEqual(j.errores, []);
  } finally { await j.cerrar(); }
});

test("agentes: el módulo está en la caché y resume sin incidentes", async () => {
  assert.match(fs.readFileSync(`${__dirname}/../../web/sw.js`, "utf8"), /"js\/agentes\.js"/);
  const { estadoAgentes } = await import("../../web/js/agentes.js");
  const [v, a, r] = estadoAgentes([{ activo: true, estado: "ok" }, { activo: false }], []);
  assert.equal(v.est, "VIGILANDO · 1 APP");
  assert.equal(a.est, "SIN INCIDENTES");
  assert.equal(r.est, "EN ESPERA");
  assert.equal(a.sitio, null);
  assert.deepEqual(estadoAgentes().map((x) => x.est), ["SIN APPS", "SIN INCIDENTES", "EN ESPERA"]);
});
