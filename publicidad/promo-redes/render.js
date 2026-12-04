// =====================================================================
// J.A.R.V.I.S. · Video promocional para redes (60 s, 30 cuadros/s)
// Autor: Maldonado Jorge Matias
//
// Graba la web REAL de Jarvis (pantalla Cerebro y Chat) con Supabase
// simulado y datos de DEMOSTRACIÓN (ningún dato real). El reloj del
// navegador lo maneja este script, así cada cuadro sale perfecto.
//
//   node render.js <salida> vertical            1080×1920: Reels, Historias, Estados, Facebook
//   node render.js <salida> feed                1080×1350 (4:5): publicaciones del feed
//   node render.js <salida> vertical 2 9 33     solo esos segundos (vista previa)
//
// El contacto del cierre va por variables de entorno (no se guarda acá):
//   CONTACTO_EMAIL=...  CONTACTO_WHATSAPP="+54 9 ..."
//
// Usa las piezas de pruebas-web/ (Playwright 1.63.0).
// =====================================================================
const fs = require("node:fs");
const path = require("node:path");
const { abrir, conSesion } = require("../../pruebas-web/pruebas/comun.js");
const CONTACTO = { email: process.env.CONTACTO_EMAIL || "", whatsapp: process.env.CONTACTO_WHATSAPP || "" };

const FPS = 30, DURACION = 60;
const salida = path.resolve(process.argv[2] || "cuadros");
const formato = process.argv[3] === "feed" ? "feed" : "vertical";
const VISTA = formato === "feed" ? { width: 720, height: 900 } : { width: 540, height: 960 };
const ESCALA = formato === "feed" ? 1.5 : 2; // las dos salen a 1080 de ancho
const muestras = process.argv.slice(4).map(Number);
fs.mkdirSync(salida, { recursive: true });

// ---------------- Datos de demostración ----------------
let s = 11;
const azar = () => (s = (s * 16807) % 2147483647) / 2147483647;
const CATEGORIAS = ["persona", "proyecto", "preferencia", "dato"];
const centros = CATEGORIAS.map(() => Array.from({ length: 24 }, () => azar() * 2 - 1));
const MEMORIAS = Array.from({ length: 140 }, (_, i) => {
  const k = i % 4;
  return { categoria: CATEGORIAS[k], embedding: JSON.stringify(centros[k].map((v) => v + (azar() - .5) * .9)) };
});
const CONTEOS = { memorias: 140, seudonimos: 86, recordatorios: 6, tareas: 11 };
const HIST = [
  { rol: "user", contenido: "¿Cómo viene mi día, Jarvis?" },
  { rol: "model", contenido: "Buenas noches, señor. Mañana tiene dos reuniones y un recordatorio a las seis. Y veinticuatro grados en Córdoba." },
  { rol: "user", contenido: "¿Quién te creó?" },
  { rol: "model", contenido: "Usted mismo, señor: Maldonado Jorge Matias, de JMM Gestiones & Tecnología. Para ordenar su día y ahorrarle tiempo." },
].reverse();

// ---------------- Guion: qué pasa en cada segundo ----------------
const C = (codigo) => `window.__c.${codigo}`;
function consulta(t0, canal, herramientas) {
  const ev = [[t0, C(`mensajeEnviado("${canal}")`)], [t0 + .9, C(`traza({tipo:"seudonimizar",datos:2})`)],
    [t0 + 1.6, C(`traza({tipo:"memoria",activa:true,recuerdos:3})`)], [t0 + 2.4, C(`traza({tipo:"modelo",paso:1})`)]];
  herramientas.forEach((h, i) => {
    ev.push([t0 + 3.2 + i * .7, C(`traza({tipo:"herramienta",nombre:"${h}"})`)]);
    ev.push([t0 + 3.8 + i * .7, C(`traza({tipo:"herramienta_fin",nombre:"${h}",ok:true,ms:${380 + i * 140}})`)]);
  });
  const fin = t0 + 3.4 + herramientas.length * .7;
  ev.push([fin, C(`traza({tipo:"modelo",paso:2})`)], [fin + .9, C(`traza({tipo:"revelar"})`)], [fin + 1.4, C(`respuestaLista(${Math.round((fin + 1.4 - t0) * 1000)})`)]);
  return ev;
}
const GUION = [
  ...consulta(0.4, "ANDROID", ["obtener_clima"]),
  ...consulta(7.4, "WEB", ["listar_eventos", "crear_recordatorio"]),
  ...consulta(12.4, "TELEGRAM", ["guardar_memoria"]),
  ...consulta(16.2, "ANDROID", ["buscar_en_documentos"]),
  // La pantalla de Chat con Jarvis hablando
  [20.1, `document.fullscreenElement && document.exitFullscreen()`],
  [20.2, `document.querySelector('[data-panel="panelChat"]').click()`],
  [20.5, `window.__ui.setEstado("hablando", "RESPONDIENDO")`],
  [30.8, `window.__ui.setEstado("", "EN LÍNEA")`],
  // De vuelta al Cerebro
  [31.0, `document.querySelector('[data-panel="panelCerebro"]').click()`],
  [31.1, "CLIC #btnCerebroCompleta"],
  ...consulta(31.6, "WEB", ["buscar_contacto"]),
  ...consulta(36.0, "ANDROID", ["noticias", "crear_tarea"]),
  ...consulta(41.0, "TELEGRAM", ["listar_eventos"]),
  ...consulta(45.4, "WEB", ["obtener_clima", "estado_proyecto"]),
].sort((a, b) => a[0] - b[0]);
for (let t = 20.6; t < 30.6; t += .28 + ((t * 7.3) % .2)) GUION.push([t, `window.__ondas.golpeOnda(${(.55 + ((t * 13.1) % .45)).toFixed(2)})`]);
GUION.sort((a, b) => a[0] - b[0]);

(async () => {
  const j = await abrir({
    viewport: VISTA, escala: ESCALA,
    rest: { "/rest/v1/mensajes": HIST, "/rest/v1/uso_contadores": [{ clave: "llm:dia:2026-12-04", cuenta: 164 }] },
    acciones: (b) => (b.accion === "conexiones" ? { google: true, telegram: true, github: true, etac: true, limite_llm_dia: 800 } : {}),
  });
  const p = j.pagina;

  // Conteos (HEAD) y vectores de la memoria
  await p.route("https://prueba.supabase.co/rest/v1/**", (r) => {
    const q = r.request(), tabla = new URL(q.url()).pathname.split("/").pop();
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-expose-headers": "content-range" };
    if (q.method() === "HEAD" && tabla in CONTEOS) return r.fulfill({ status: 200, headers: { ...cors, "content-range": `0-0/${CONTEOS[tabla]}` } });
    if (q.method() === "GET" && tabla === "memorias") return r.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(MEMORIAS) });
    return r.fallback();
  });

  await conSesion(p);
  await p.clock.install({ time: new Date("2026-12-04T17:00:00-03:00") });
  await p.goto(j.url);
  await p.clock.runFor(2500);
  await p.waitForSelector("#vistaApp:not([hidden])");
  await p.evaluate(async () => {
    window.__c = await import("./js/cerebro.js");
    window.__ui = await import("./js/ui.js");
    window.__ondas = await import("./js/ondas.js");
  });
  await p.click('[data-panel="panelCerebro"]');
  await p.clock.runFor(600);
  await p.click("#btnCerebroCompleta");
  await p.clock.runFor(2500);
  await p.evaluate((c) => { window.__CONTACTO = c; }, CONTACTO);
  await p.evaluate(fs.readFileSync(path.join(__dirname, "escena.js"), "utf8"));

  const total = DURACION * FPS;
  const cuadros = muestras.length ? muestras.map((x) => Math.round(x * FPS)) : [...Array(total).keys()];
  let ms = 0, g = 0;
  for (let f = 0; f <= Math.max(...cuadros); f++) {
    const t = f / FPS;
    while (g < GUION.length && GUION[g][0] <= t) {
      const [, accion] = GUION[g++];
      if (accion.startsWith("CLIC ")) await p.click(accion.slice(5));
      else await p.evaluate(accion);
    }
    const objetivo = Math.round(t * 1000);
    if (objetivo > ms) { await p.clock.runFor(objetivo - ms); ms = objetivo; }
    if (!cuadros.includes(f) && muestras.length) continue;
    await p.evaluate((tt) => {
      window.__escena(tt);
      // Animaciones CSS (anillos del reactor) al ritmo del video
      for (const a of document.getAnimations()) { a.pause(); a.currentTime = tt * 1000; }
    }, t);
    await p.screenshot({ path: path.join(salida, `c${String(f).padStart(5, "0")}.jpg`), type: "jpeg", quality: 93 });
    if (f % 150 === 0) console.log(`cuadro ${f}/${total}`);
  }
  if (j.errores.length) console.log("errores:", j.errores);
  await j.cerrar();
  console.log("listo");
})();
