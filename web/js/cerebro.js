// =====================================================================
// J.A.R.V.I.S. · Pantalla Cerebro (solo lectura)
// Autor: Maldonado Jorge Matias
//
// Visualización en canvas (sin librerías) de cómo piensa Jarvis, con
// datos REALES:
//   - En vivo: las "trazas" que manda jarvis-chat (solo metadatos:
//     nombres de funciones, cantidades y tiempos; nunca el contenido).
//   - Repetición: las últimas consultas registradas en `actividad`.
//   - Tablero: cantidades reales (recuerdos, nombres protegidos…).
//   - Mapa de memoria: los vectores reales de los recuerdos proyectados
//     en 2D (análisis de componentes principales, en el navegador).
//   - Sinapsis: rayos entre neuronas vecinas (azules, dorados y rojos);
//     más seguidos cuanto más trabaja Jarvis, y en ráfaga cuando un dato
//     llega al núcleo.
//   - Agentes: Vigía, Analista y Respuesta (agentes.js) en una fila sobre
//     el núcleo, con su estado real (apps vigiladas, incidentes, medidas)
//     y paquetes hacia el núcleo cuando trabajan.
// No escribe nada en la base: solo consultas de lectura.
// =====================================================================

import * as api from "./api.js";
import { $, el } from "./ui.js";
import { estadoAgentes, emblema, rotulo } from "./agentes.js";

// ---------------- Colores y utilidades ----------------
const CIAN = "34,211,238", CIAN2 = "103,232,249", BLANCO = "224,247,255", AMBAR = "252,211,77", VIOLETA = "167,139,250";
const ROJO = "248,113,113", ROJO2 = "254,202,202", ORO = "251,191,36", ORO2 = "253,230,138";
const ELECTRICO = "165,180,252"; // azul eléctrico de los rayos (contrasta con el cian de la red)
const ROJO_RAYO = "255,77,94";   // rojo eléctrico: uno de cada cuatro rayos, aprox.
const COLOR_CATEGORIA = { persona: VIOLETA, proyecto: CIAN2, preferencia: ORO2, dato: BLANCO };
const rgba = (c, a) => `rgba(${c},${a})`;
const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const eo = (x) => 1 - Math.pow(1 - x, 3);
const eio = (x) => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const mezcla = (c1, c2, k) => {
  const a = c1.split(",").map(Number), b = c2.split(",").map(Number);
  return a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(",");
};
const MONO = '"JetBrains Mono", ui-monospace, monospace';

// ---------------- Piezas del cerebro ----------------
const HERRAMIENTAS = ["CLIMA", "AGENDA", "TAREAS", "RECORDAR", "MEMORIA", "PROYECTOS", "NOTICIAS", "DOCS", "CONTACTOS"];
const HERRAMIENTA_DE = {
  obtener_clima: "CLIMA", listar_eventos: "AGENDA", crear_evento: "AGENDA",
  crear_tarea: "TAREAS", listar_tareas: "TAREAS", completar_tarea: "TAREAS", borrar_tarea: "TAREAS",
  crear_recordatorio: "RECORDAR", listar_recordatorios: "RECORDAR", cancelar_recordatorio: "RECORDAR",
  guardar_memoria: "MEMORIA", buscar_memorias: "MEMORIA", olvidar_memoria: "MEMORIA",
  crear_proyecto: "PROYECTOS", listar_proyectos: "PROYECTOS", estado_proyecto: "PROYECTOS", anotar_para_claude: "TAREAS",
  noticias: "NOTICIAS", consultar_licencias: "DOCS", buscar_en_documentos: "DOCS",
  buscar_en_drive: "DOCS", leer_archivo_drive: "DOCS", buscar_contacto: "CONTACTOS", consultar_personal_etac: "DOCS",
  // Las consultas del Guardián las atienden los agentes
  estado_guardian: "VIGIA", estado_codigo: "VIGIA", estado_bases: "VIGIA",
  estado_incidentes: "ANALISTA", proponer_medida: "RESPUESTA",
  buscar_wikipedia: "NOTICIAS", cotizacion_dolar: "NOTICIAS", leer_pagina: "NOTICIAS",
};
// Servicio externo que consulta cada función (las demás trabajan solo con la base)
const SERVICIO_DE = {
  obtener_clima: "OPEN-METEO", listar_eventos: "GOOGLE", crear_evento: "GOOGLE",
  buscar_en_drive: "GOOGLE", leer_archivo_drive: "GOOGLE", buscar_contacto: "GOOGLE",
  estado_proyecto: "GITHUB", listar_proyectos: "GITHUB", noticias: "RSS",
  buscar_wikipedia: "RSS", cotizacion_dolar: "RSS", leer_pagina: "RSS",
};
const CANALES = [["WEB", "PWA"], ["TELEGRAM", "BOT"], ["ANDROID", "APP"]];
const SERVICIOS = [["GEMINI", "MODELO"], ["GOOGLE", "CALENDAR · DRIVE"], ["OPEN-METEO", "CLIMA"], ["GITHUB", "SOLO LECTURA"], ["RSS", "NOTICIAS · WEB"]];
/** Nombre corto en el celular (cinco servicios en una fila). */
const CORTO = { "OPEN-METEO": "METEO" };

const reducido = matchMedia("(prefers-reduced-motion: reduce)").matches;
let canvas = null, g = null, W = 0, H = 0, L = null;
let corriendo = false, rafId = 0;
const reloj = () => performance.now() / 1000;

// Generador fijo (la esfera siempre igual)
let semilla = 7;
const rnd = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;

// ---------------- Esfera neuronal ----------------
let PUNTOS = [], ARISTAS = [], CIRCUITOS = [], CHISPAS = [], VECINOS = [];
function crearEsfera(n) {
  semilla = 7;
  PUNTOS = []; ARISTAS = [];
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2, r = Math.sqrt(1 - y * y), th = i * 2.39996, j = .88 + rnd() * .12;
    PUNTOS.push([Math.cos(th) * r * j, y * j, Math.sin(th) * r * j]);
  }
  for (let i = 0; i < n; i++) {
    PUNTOS.map((p, k) => [k, (p[0] - PUNTOS[i][0]) ** 2 + (p[1] - PUNTOS[i][1]) ** 2 + (p[2] - PUNTOS[i][2]) ** 2])
      .filter(([k]) => k > i).sort((a, b) => a[1] - b[1]).slice(0, 3)
      .forEach(([k]) => ARISTAS.push([i, k, rnd()]));
  }
  VECINOS = PUNTOS.map(() => []);
  for (const [i, k] of ARISTAS) { VECINOS[i].push(k); VECINOS[k].push(i); }
  RAYOS = [];
  CIRCUITOS = Array.from({ length: 28 }, () => ({ a: rnd() * 6.283, r0: .78 + rnd() * .2, largo: .12 + rnd() * .22, giro: (rnd() < .5 ? -1 : 1) * (.07 + rnd() * .15), fase: rnd() * 10, vel: .6 + rnd() * 1.4 }));
  CHISPAS = Array.from({ length: 30 }, () => [rnd(), rnd(), rnd(), rnd()]);
}

function proyectar(p, t) {
  const ay = t * .35, ax = -.35 + .08 * Math.sin(t * .3);
  let [x, y, z] = p;
  [x, z] = [x * Math.cos(ay) - z * Math.sin(ay), x * Math.sin(ay) + z * Math.cos(ay)];
  [y, z] = [y * Math.cos(ax) - z * Math.sin(ax), y * Math.sin(ax) + z * Math.cos(ax)];
  const f = 3.2 / (3.2 + z);
  return [L.cx + x * L.R * f, L.cy + y * L.R * f, z];
}

// ---------------- Diseño (celular vertical o compu horizontal) ----------------
function disenar() {
  const vertical = H > W * 1.05;
  const cx = W / 2, cy = vertical ? H * .43 : H * .4;
  const R = vertical ? Math.min(W, H) * .15 : Math.min(W * .11, H * .19);
  const nw = cl(W * (vertical ? .26 : .12), 80, 150), nh = vertical ? 30 : 40;
  const canales = {}, servicios = {};
  CANALES.forEach(([n], i) => {
    canales[n] = vertical ? { x: W * (.18 + .32 * i), y: nh * .5 + 8 } : { x: nw / 2 + 14, y: H * (.28 + .2 * i) };
  });
  SERVICIOS.forEach(([n], i) => {
    servicios[n] = vertical ? { x: W * (.1 + .2 * i), y: H * .765 } : { x: W - nw / 2 - 14, y: H * (.17 + .165 * i) };
  });
  const rx = vertical ? W * .37 : Math.min(W * .32, R * 3.7);
  // Agentes: fila debajo de los canales (celular) o arriba al centro (pantalla ancha)
  const agentes = {};
  ["VIGIA", "ANALISTA", "RESPUESTA"].forEach((n, i) => {
    agentes[n] = vertical ? { x: W * (.155 + .345 * i), y: nh + 30 } : { x: cx + (i - 1) * Math.min(260, W * .2), y: 44 };
  });
  L = {
    vertical, cx, cy, R, nw, nh, canales, servicios, agentes, rx, ry: R * (vertical ? 1.85 : 1.3), escudo: R * 1.28,
    nwH: vertical ? cl(W * .21, 70, 104) : cl(W * .085, 88, 124),
    nwS: cl(W * .192, 62, 120), // ancho de los servicios en el celular (cinco en una fila)
    fuente: vertical ? 10.5 : 12.5,
    mapa: vertical ? { x: W * .06, y: H * .865, w: W * .88, h: H * .115 } : { x: W * .3, y: H * .81, w: W * .4, h: H * .11 },
  };
  crearEsfera(W < 600 ? 130 : 190);
  crearFondo();
}

// Fondo fijo (grilla de puntos y marcos de esquina), se dibuja una sola vez por tamaño
let fondo = null;
function crearFondo() {
  const dpr = canvas.width / W;
  fondo = document.createElement("canvas");
  fondo.width = canvas.width; fondo.height = canvas.height;
  const f = fondo.getContext("2d");
  f.setTransform(dpr, 0, 0, dpr, 0, 0);
  const paso = L.vertical ? 22 : 26;
  f.fillStyle = rgba(CIAN, .1);
  for (let y = paso / 2; y < H; y += paso) for (let x = paso / 2; x < W; x += paso) f.fillRect(x - .5, y - .5, 1, 1);
  // cruces cada 4 celdas
  f.strokeStyle = rgba(CIAN, .14); f.lineWidth = .8;
  for (let y = paso / 2; y < H; y += paso * 4) for (let x = paso / 2; x < W; x += paso * 4) {
    f.beginPath(); f.moveTo(x - 3, y); f.lineTo(x + 3, y); f.moveTo(x, y - 3); f.lineTo(x, y + 3); f.stroke();
  }
  // marcos de esquina
  const m = 6, l = 18;
  f.strokeStyle = rgba(CIAN2, .55); f.lineWidth = 1.2;
  for (const [x, y, sx, sy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) {
    f.beginPath(); f.moveTo(x, y + sy * l); f.lineTo(x, y); f.lineTo(x + sx * l, y); f.stroke();
  }
}

function posHerramienta(i, t) {
  const a = i * Math.PI * 2 / HERRAMIENTAS.length + t * .22;
  return { x: L.cx + Math.cos(a) * L.rx, y: L.cy + Math.sin(a) * L.ry, z: Math.sin(a) };
}

function posicion(nombre, otro, t) {
  if (nombre === "NUCLEO") return { x: L.cx, y: L.cy };
  if (nombre === "ESCUDO") {
    const o = posicion(otro, null, t);
    const a = Math.atan2(o.y - L.cy, o.x - L.cx);
    return { x: L.cx + Math.cos(a) * L.escudo, y: L.cy + Math.sin(a) * L.escudo };
  }
  if (L.canales[nombre]) return L.canales[nombre];
  if (L.servicios[nombre]) return L.servicios[nombre];
  if (L.agentes[nombre]) return L.agentes[nombre];
  const i = HERRAMIENTAS.indexOf(nombre);
  if (i >= 0) return posHerramienta(i, t);
  return { x: L.cx, y: L.cy };
}

// ---------------- Estado dinámico ----------------
let paquetes = [], activaciones = [];
let cursor = 0, escuchando = false, rojoHasta = 0, actividadHasta = 0, escudoHasta = 0, memoriaHasta = 0;
let canalActual = "WEB";
let enNucleo = false;          // ¿la consulta ya cruzó el escudo hacia el núcleo?

/** La consulta cruza el escudo (seudonimizada) y llega al núcleo, una sola vez por consulta. */
function cruzarEscudo() {
  if (enNucleo) return;
  enNucleo = true;
  escudoHasta = Math.max(escudoHasta, cursor + 1);
  paquete("ESCUDO", "NUCLEO", CIAN2, .7);
}
let mapa = [];                 // [{x, y, color}] normalizados 0..1
const conectado = { WEB: true, TELEGRAM: false, ANDROID: true, GEMINI: true, GOOGLE: false, "OPEN-METEO": true, GITHUB: false, RSS: true };

/** Programa un paquete de datos; devuelve cuándo llega. */
function paquete(de, a, color, dur = .7, etiqueta = "") {
  const t = Math.max(reloj(), cursor);
  paquetes.push({ de, a, color, t0: t, dur: reducido ? dur * 1.5 : dur, etiqueta });
  activaciones.push({ nombre: a, desde: t + dur * .8, hasta: t + dur + 1.1, color });
  if (a === "NUCLEO" || a === "MEMORIA") rafagas.push({ t: t + dur, n: a === "NUCLEO" ? 5 : 3, color });
  cursor = t + dur * .9;
  return t + dur;
}

function consola(texto, cuando = reloj()) {
  const espera = Math.max(0, (cuando - reloj()) * 1000);
  setTimeout(() => {
    const c = $("consolaCerebro");
    if (!c) return;
    const linea = el("div", "truncate", texto);
    c.append(linea);
    while (c.children.length > 6) c.firstChild.remove();
    for (const [i, hijo] of [...c.children].entries()) hijo.style.opacity = String(.45 + .55 * (i + 1) / c.children.length);
  }, espera);
}

// ---------------- Eventos (en vivo o repetición) ----------------
export function escuchar(si) {
  escuchando = si;
  if (si) consola("> micrófono: escuchando…");
}

export function mensajeEnviado(canal = "WEB") {
  if (!corriendo) return;
  canalActual = canal;
  enNucleo = false;
  cursor = Math.max(cursor, reloj());
  rojoHasta = cursor + 1.4;
  const llega = paquete(canal, "ESCUDO", AMBAR, .8);
  consola(`> ${canal.toLowerCase()}.recibir()  dueño verificado ✓`, cursor - .8);
  escudoHasta = llega + .9;
}

export function traza(d) {
  if (!corriendo || !d?.tipo) return;
  const ahora = reloj();
  cursor = Math.max(cursor, ahora);
  actividadHasta = Math.max(actividadHasta, cursor + 2);
  switch (d.tipo) {
    case "seudonimizar": {
      consola(`> seudonimizar()  ${Number(d.datos) || 0} dato(s) protegido(s)`, cursor);
      escudoHasta = Math.max(escudoHasta, cursor + 1);
      cruzarEscudo();
      break;
    }
    case "memoria": {
      // La memoria se busca con la consulta YA seudonimizada: primero cruza el escudo
      cruzarEscudo();
      if (!d.activa) { consola("> memoria: sin embeddings configurados", cursor); break; }
      consola(`> buscar_memorias()  ${Number(d.recuerdos) || 0} recuerdo(s)`, cursor);
      const llega = paquete("NUCLEO", "MEMORIA", VIOLETA, .6);
      memoriaHasta = llega + 1.4;
      paquete("MEMORIA", "NUCLEO", VIOLETA, .6);
      break;
    }
    case "modelo": {
      consola(`> gemini.generar()  paso ${Number(d.paso) || 1} · solo códigos`, cursor);
      paquete("NUCLEO", "GEMINI", CIAN2, .7);
      paquete("GEMINI", "NUCLEO", CIAN2, .7);
      break;
    }
    case "herramienta": {
      const nombre = String(d.nombre);
      const h = Object.hasOwn(HERRAMIENTA_DE, nombre) ? HERRAMIENTA_DE[nombre] : "TAREAS";
      consola(`> ${nombre.replace(/[^a-z_]/g, "")}()`, cursor);
      paquete("NUCLEO", h, CIAN2, .6);
      const s = Object.hasOwn(SERVICIO_DE, nombre) ? SERVICIO_DE[nombre] : null;
      if (s) { paquete(h, s, CIAN2, .5); paquete(s, "NUCLEO", CIAN2, .6); } else paquete(h, "NUCLEO", CIAN2, .5);
      break;
    }
    case "herramienta_fin":
      consola(`  ${d.ok ? "✓" : "✗"} ${String(d.nombre).replace(/[^a-z_]/g, "")}  ${Number(d.ms) || 0} ms`, cursor);
      break;
    case "revelar": {
      consola("> revelar()  datos reales solo en su servidor", cursor);
      paquete("NUCLEO", "ESCUDO", CIAN2, .6);
      escudoHasta = Math.max(escudoHasta, cursor + 1);
      paquete("ESCUDO", canalActual, AMBAR, .8);
      break;
    }
  }
}

export function respuestaLista(ms) {
  if (corriendo) consola(`✓ respuesta en ${(ms / 1000).toFixed(1)} s`, Math.max(reloj(), cursor));
}
export function fallo() {
  if (corriendo) { consola("✗ la consulta no pudo completarse", Math.max(reloj(), cursor)); rojoHasta = Math.max(reloj(), cursor) + 1.5; }
}

// ---------------- Repetición desde la auditoría ----------------
let repitiendo = false;
export async function repetir() {
  if (repitiendo || !corriendo) return;
  repitiendo = true;
  const b = $("btnRepetir");
  b.disabled = true;
  try {
    const consultas = await api.consultasRecientes(5);
    if (!consultas.length) consola("> todavía no hay consultas registradas");
    for (const c of consultas) {
      if (!corriendo) break;
      const p = c.parametros ?? {};
      const hora = new Date(c.creado).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });
      cursor = Math.max(cursor, reloj()) + .4;
      const canal = c.canal === "telegram" ? "TELEGRAM" : c.canal === "android" ? "ANDROID" : "WEB";
      consola(`▶ repetición · consulta de las ${hora} por ${canal.toLowerCase()}`, cursor);
      mensajeEnviado(canal);
      traza({ tipo: "seudonimizar", datos: p.datos_seudonimizados ?? 0 });
      if (p.recuerdos_usados != null) traza({ tipo: "memoria", recuerdos: p.recuerdos_usados, activa: true });
      const herramientas = Array.isArray(p.herramientas) ? p.herramientas : [];
      const llamadas = Math.max(1, Number(p.llamadas_llm) || 1);
      for (let i = 0; i < llamadas; i++) {
        traza({ tipo: "modelo", paso: i + 1 });
        if (herramientas[i]) traza({ tipo: "herramienta", nombre: herramientas[i] });
      }
      traza({ tipo: "revelar" });
      if (p.ms) respuestaLista(p.ms);
      await new Promise((ok) => setTimeout(ok, Math.max(0, (cursor - reloj()) * 1000) + 900));
    }
  } catch (e) {
    consola("✗ " + e.message);
  } finally {
    repitiendo = false;
    b.disabled = false;
  }
}

// ---------------- Mapa de memoria (PCA de los vectores reales) ----------------
function pca2(vectores) {
  const n = vectores.length, d = vectores[0].length;
  const media = new Float64Array(d);
  for (const v of vectores) for (let j = 0; j < d; j++) media[j] += v[j] / n;
  const X = vectores.map((v) => Float64Array.from(v, (x, j) => x - media[j]));
  const componentes = [];
  for (let c = 0; c < 2; c++) {
    let w = Float64Array.from({ length: d }, (_, j) => Math.sin(j * (c + 1.7)) + .01);
    for (let it = 0; it < 40; it++) {
      const s = X.map((x) => x.reduce((acc, xi, j) => acc + xi * w[j], 0));
      const nw = new Float64Array(d);
      X.forEach((x, i) => { for (let j = 0; j < d; j++) nw[j] += x[j] * s[i]; });
      for (const prev of componentes) { const p = nw.reduce((a, v, j) => a + v * prev[j], 0); for (let j = 0; j < d; j++) nw[j] -= p * prev[j]; }
      const norma = Math.hypot(...nw) || 1;
      w = nw.map((v) => v / norma);
    }
    componentes.push(w);
  }
  return X.map((x) => componentes.map((w) => x.reduce((a, xi, j) => a + xi * w[j], 0)));
}

async function cargarMapa() {
  try {
    const m = await api.vectoresMemoria();
    if (m.length < 3) {
      mapa = m.map((r, i) => ({ x: .3 + .2 * i, y: .5, color: COLOR_CATEGORIA[r.categoria] ?? BLANCO }));
      return;
    }
    const pts = pca2(m.map((r) => r.v));
    // Mitad posición real, mitad orden (así los recuerdos parecidos quedan cerca pero no encimados)
    const norm = (vals) => {
      const lo = Math.min(...vals), hi = Math.max(...vals);
      const orden = vals.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
      const rango = new Array(vals.length);
      orden.forEach(([, i], r) => { rango[i] = r / Math.max(1, vals.length - 1); });
      return vals.map((v, i) => .5 * ((v - lo) / ((hi - lo) || 1)) + .5 * rango[i]);
    };
    const xs = norm(pts.map((p) => p[0])), ys = norm(pts.map((p) => p[1]));
    mapa = xs.map((x, i) => ({ x: .04 + .92 * x, y: .08 + .84 * ys[i], color: COLOR_CATEGORIA[m[i].categoria] ?? BLANCO, vecino: -1 }));
    // Cada recuerdo se une con su vecino más parecido (constelación)
    mapa.forEach((p, i) => {
      let mejor = -1, dist = Infinity;
      mapa.forEach((q, k) => { if (k !== i) { const d = (p.x - q.x) ** 2 + (p.y - q.y) ** 2; if (d < dist) { dist = d; mejor = k; } } });
      p.vecino = mejor;
    });
  } catch { mapa = []; }
}

// ---------------- Tablero ----------------
async function cargarTablero() {
  try {
    const [e, c] = await Promise.all([api.estadoCerebro(), api.conexiones().catch(() => null)]);
    const n = (v) => (v == null ? "–" : String(v));
    $("cbRecuerdos").textContent = n(e.recuerdos);
    $("cbNombres").textContent = n(e.nombres);
    $("cbRecordatorios").textContent = n(e.recordatorios);
    $("cbTareas").textContent = n(e.tareas);
    const limite = c?.limite_llm_dia ?? 800;
    $("cbEnergia").style.width = `${cl(e.llmHoy / limite) * 100}%`;
    $("cbEnergiaTexto").textContent = `${e.llmHoy}/${limite}`;
    if (c) {
      conectado.GOOGLE = !!c.google;
      conectado.TELEGRAM = !!c.telegram;
      conectado.GITHUB = !!c.github;
      $("cbGoogle").className = c.google ? "text-cyan-300" : "text-slate-500";
      $("cbTelegram").className = c.telegram ? "text-cyan-300" : "text-slate-500";
    }
  } catch { /* el tablero es opcional */ }
}

// ---------------- Agentes ----------------
let agentes = estadoAgentes(), resumenAgentes = "", proximoLatido = 0;
const CLAVE_AGENTE = { vigia: "VIGIA", analista: "ANALISTA", respuesta: "RESPUESTA" };
async function cargarAgentes() {
  try {
    const [sitios, incidentes] = await Promise.all([api.listarSitiosVigilados(), api.listarIncidentes().catch(() => [])]);
    agentes = estadoAgentes(sitios, incidentes);
    const nuevo = agentes.map((a) => a.est).join("|");
    if (nuevo !== resumenAgentes) {
      resumenAgentes = nuevo;
      for (const a of agentes) consola(`> ${a.nombre.toLowerCase()} · ${a.est.toLowerCase()}`);
    }
  } catch { /* los agentes son un extra: el Cerebro se ve igual */ }
}
/** De vez en cuando, un agente que tiene trabajo le manda un paquete al núcleo. */
function latidoAgentes(t) {
  if (reducido || t < proximoLatido) return;
  proximoLatido = t + 5 + Math.random() * 4;
  const con = agentes.filter((a) => a.act > .3);
  if (!con.length || t < cursor) return;
  const a = con[Math.floor(Math.random() * con.length)];
  paquete(CLAVE_AGENTE[a.id], "NUCLEO", a.c, .9);
}
function dibujarAgentes(t, tg) {
  for (const a of agentes) {
    const n = CLAVE_AGENTE[a.id], p = L.agentes[n], act = Math.max(a.act, activo(n, t));
    // enlace punteado al escudo
    const e = posicion("ESCUDO", n, t);
    linea(p.x, p.y + 14, e.x, e.y, a.c, act > .3 ? .28 : .08, 1, [3, 6], -tg * 18);
    emblema(g, p.x, p.y, L.vertical ? 13 : 15, a, tg, act);
    // En el celular, nombre y estado debajo (arriba están los canales)
    rotulo(g, a.nombre, p.x, p.y + (L.vertical ? 22 : -28), L.fuente * .82, BLANCO, .95, 700, 2.2);
    rotulo(g, a.est, p.x, p.y + (L.vertical ? 33 : 28), L.fuente * .7, a.c2, .85, 500, 1);
  }
}

// ---------------- Dibujo (estilo HUD holográfico: líneas finas y nítidas) ----------------
function brillo(x, y, r, color, a) {
  if (a <= 0 || r <= 0) return;
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, rgba(color, a)); gr.addColorStop(1, rgba(color, 0));
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
}
/** Punto nítido con un halo chico (más definido que un brillo grande). */
function punto(x, y, r, color, a) {
  if (a <= 0) return;
  g.fillStyle = rgba(color, a * .22); g.beginPath(); g.arc(x, y, r * 2.6, 0, Math.PI * 2); g.fill();
  g.fillStyle = rgba(color, a); g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
}
function linea(x1, y1, x2, y2, color, a, ancho = 1, guiones = null, desfase = 0) {
  g.save(); g.strokeStyle = rgba(color, a); g.lineWidth = ancho;
  if (guiones) { g.setLineDash(guiones); g.lineDashOffset = desfase; }
  g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.restore();
}
function texto(s, x, y, size, color, a = 1, peso = 700, espacio = 1.5, alinear = "center") {
  g.save(); g.globalAlpha = a; g.fillStyle = rgba(color, 1); g.textAlign = alinear; g.textBaseline = "middle";
  g.font = `${peso} ${size}px ${MONO}`;
  if ("letterSpacing" in g) { g.letterSpacing = `${espacio}px`; if (alinear === "center") x += espacio / 2; }
  g.fillText(s, x, y); g.restore();
}
function activo(nombre, t) {
  let k = 0;
  for (const a of activaciones) if (a.nombre === nombre && t >= a.desde && t <= a.hasta) k = Math.max(k, Math.min((t - a.desde) / .2, 1, (a.hasta - t) / .4));
  return cl(k);
}
/** Contorno de panel con esquinas cortadas. */
function contorno(x, y, w, h, c) {
  const x0 = x - w / 2, y0 = y - h / 2, x1 = x + w / 2, y1 = y + h / 2;
  g.beginPath();
  g.moveTo(x0 + c, y0); g.lineTo(x1, y0); g.lineTo(x1, y1 - c);
  g.lineTo(x1 - c, y1); g.lineTo(x0, y1); g.lineTo(x0, y0 + c); g.closePath();
}
function nodo(x, y, etiqueta, sub, a, act, ancho = L.nw, escala = 1) {
  const w = ancho * escala, h = L.nh * escala, c = Math.min(9, h * .32);
  g.save(); g.globalAlpha = a;
  if (act > 0) brillo(x, y, w * .65, CIAN, .3 * act);
  contorno(x, y, w, h, c);
  const fondoNodo = g.createLinearGradient(0, y - h / 2, 0, y + h / 2);
  fondoNodo.addColorStop(0, `rgba(8,40,60,${.75 + .2 * act})`); fondoNodo.addColorStop(1, "rgba(2,8,20,.92)");
  g.fillStyle = fondoNodo; g.fill();
  g.strokeStyle = rgba(act > .3 ? CIAN2 : CIAN, .55 + .45 * act); g.lineWidth = 1; g.stroke();
  // barra de acento y marca de esquina
  g.fillStyle = rgba(act > .3 ? ORO : CIAN2, .95);
  g.fillRect(x - w / 2 + 4, y - h * .22, 2, h * .44);
  g.strokeStyle = rgba(act > .3 ? ORO2 : CIAN2, .9); g.lineWidth = 1.2;
  g.beginPath(); g.moveTo(x + w / 2 - 8, y - h / 2 - 2.5); g.lineTo(x + w / 2 + 2.5, y - h / 2 - 2.5); g.lineTo(x + w / 2 + 2.5, y - h / 2 + 6); g.stroke();
  g.beginPath(); g.moveTo(x - w / 2 + 8, y + h / 2 + 2.5); g.lineTo(x - w / 2 - 2.5, y + h / 2 + 2.5); g.lineTo(x - w / 2 - 2.5, y + h / 2 - 6); g.stroke();
  g.restore();
  const f = L.fuente * Math.min(1, escala);
  texto(etiqueta, x + 2, y - (sub ? f * .45 : 0), f, act > .3 ? BLANCO : CIAN2, a);
  if (sub) texto(sub, x + 2, y + f * .8, f * .68, CIAN, a * .7, 400, 1.2);
}

/** Anillos del HUD alrededor del núcleo: graduación, arcos segmentados y barrido de radar. */
function anillosHud(tg, color, act) {
  const { cx, cy, R } = L;
  g.save();
  // barrido de radar
  if (g.createConicGradient && !reducido) {
    const ang = tg * 1.1;
    const cg = g.createConicGradient(ang, cx, cy);
    cg.addColorStop(0, rgba(color, .22)); cg.addColorStop(.12, rgba(color, 0)); cg.addColorStop(1, rgba(color, 0));
    g.fillStyle = cg; g.beginPath(); g.arc(cx, cy, R * 1.5, 0, Math.PI * 2); g.fill();
    linea(cx, cy, cx + Math.cos(ang) * R * 1.5, cy + Math.sin(ang) * R * 1.5, color, .5, 1);
  }
  // anillo fino interior
  g.strokeStyle = rgba(color, .35); g.lineWidth = 1;
  g.beginPath(); g.arc(cx, cy, R * 1.08, 0, Math.PI * 2); g.stroke();
  // graduación (72 marcas, gira lento)
  const n = 72, r0 = R * 1.47, gir = -tg * .05;
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const a = gir + i * Math.PI * 2 / n, largo = i % 6 === 0 ? R * .1 : R * .045;
    g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    g.lineTo(cx + Math.cos(a) * (r0 - largo), cy + Math.sin(a) * (r0 - largo));
  }
  g.strokeStyle = rgba(color, .55); g.lineWidth = 1; g.stroke();
  g.beginPath(); g.arc(cx, cy, r0, 0, Math.PI * 2); g.strokeStyle = rgba(color, .22); g.stroke();
  // arcos segmentados que giran en sentido contrario
  g.lineWidth = 2.2; g.lineCap = "butt";
  for (let i = 0; i < 3; i++) {
    const ini = tg * .4 + i * Math.PI * 2 / 3;
    g.strokeStyle = rgba(i === 0 ? ORO : color, .75);
    g.beginPath(); g.arc(cx, cy, R * 1.56, ini, ini + .7); g.stroke();
  }
  g.lineWidth = 1; g.setLineDash([2, 5]); g.lineDashOffset = -tg * 12;
  g.strokeStyle = rgba(color, .4); g.beginPath(); g.arc(cx, cy, R * 1.64, 0, Math.PI * 2); g.stroke();
  g.setLineDash([]);
  // rótulos de grados (solo en pantallas anchas)
  if (!L.vertical) {
    ["000", "090", "180", "270"].forEach((s, i) => {
      const a = -Math.PI / 2 + i * Math.PI / 2;
      texto(s, cx + Math.cos(a) * R * 1.78, cy + Math.sin(a) * R * 1.76, L.fuente * .62, color, .55, 400, 1);
    });
  }
  // nivel de actividad: arco que se llena
  g.lineWidth = 3; g.strokeStyle = rgba(ORO2, .85);
  g.beginPath(); g.arc(cx, cy, R * 1.16, Math.PI * .8, Math.PI * (.8 + .4 * act)); g.stroke();
  g.lineWidth = 1; g.strokeStyle = rgba(ORO, .3);
  g.beginPath(); g.arc(cx, cy, R * 1.16, Math.PI * .8, Math.PI * 1.2); g.stroke();
  g.restore();
}

/** Esfera de alambre (meridianos y paralelos) detrás de la red neuronal. */
function esferaAlambre(tg, color) {
  g.save(); g.lineWidth = .7;
  const trazo = (fn, pasos) => {
    let antes = null;
    for (let k = 0; k <= pasos; k++) {
      const p = proyectar(fn(k / pasos), tg);
      if (antes) {
        g.strokeStyle = rgba(color, p[2] < 0 ? .22 : .07);
        g.beginPath(); g.moveTo(antes[0], antes[1]); g.lineTo(p[0], p[1]); g.stroke();
      }
      antes = p;
    }
  };
  for (let m = 0; m < 6; m++) {
    const lon = m * Math.PI / 6;
    trazo((u) => { const lat = -Math.PI / 2 + u * Math.PI; return [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)]; }, 24);
  }
  for (const lat of [-1, -.5, 0, .5, 1]) {
    trazo((u) => { const lon = u * Math.PI * 2; return [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)]; }, 36);
  }
  g.restore();
}

// ---------------- Sinapsis: rayos entre neuronas ----------------
let RAYOS = [], rafagas = [], proximoRayo = 0;
const MAX_RAYOS = 18;

/** Generador rápido con semilla (cada rayo "chisporrotea" igual en el mismo instante). */
function azar(semillaRayo) {
  let x = (semillaRayo * 2654435761) >>> 0 || 1;
  return () => ((x ^= x << 13, x ^= x >>> 17, x ^= x << 5) >>> 0) / 4294967296;
}

/** Una neurona del frente de la esfera (para que el rayo se vea). */
function neuronaVisible(P, r) {
  for (let i = 0; i < 12; i++) {
    const k = Math.floor(r() * P.length);
    if (P[k][2] < .15) return k;
  }
  return Math.floor(r() * P.length);
}

/**
 * Nace un rayo. Tres formas:
 *   camino: salta de 3 a 6 neuronas vecinas (la sinapsis en cadena)
 *   arco:   une dos zonas lejanas del cerebro
 *   plasma: sale del centro del reactor hacia una neurona de la superficie
 */
function nuevoRayo(P, t, color, fuerte = false) {
  if (!VECINOS.length || RAYOS.length >= MAX_RAYOS) return;
  const semillaRayo = Math.floor(Math.random() * 1e9);
  const r = azar(semillaRayo);
  const tirada = r();
  const forma = tirada < .5 ? "camino" : tirada < .75 ? "arco" : "plasma";
  const camino = forma === "plasma" ? [-1, neuronaVisible(P, r)] : [neuronaVisible(P, r)];
  if (forma === "arco") {
    let k = camino[0];
    for (let i = 0; i < 20 && (k === camino[0] || P[k][2] > .2 || Math.hypot(P[k][0] - P[camino[0]][0], P[k][1] - P[camino[0]][1]) < L.R * .7); i++) {
      k = Math.floor(r() * P.length);
    }
    camino.push(k);
  } else if (forma === "camino") {
    const pasos = 3 + Math.floor(r() * 4);
    for (let i = 0; i < pasos; i++) {
      const v = VECINOS[camino.at(-1)].filter((x) => !camino.includes(x));
      if (!v.length) break;
      camino.push(v[Math.floor(r() * v.length)]);
    }
  }
  if (camino.length < 2) return;
  RAYOS.push({
    camino, forma, t0: t, semilla: semillaRayo, color, fuerte, rama: r() < .55,
    dur: (reducido ? .9 : .38) + r() * .35 + (fuerte ? .25 : 0),
  });
}

/** Línea quebrada entre dos puntos (desplazamiento del punto medio). */
function quebrar(x1, y1, x2, y2, amplitud, r, niveles) {
  let pts = [[x1, y1], [x2, y2]];
  let amp = amplitud;
  for (let n = 0; n < niveles; n++) {
    const sig = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      const dx = bx - ax, dy = by - ay, largo = Math.hypot(dx, dy) || 1;
      const d = (r() - .5) * amp;
      sig.push([(ax + bx) / 2 - dy / largo * d, (ay + by) / 2 + dx / largo * d], pts[i]);
    }
    pts = sig;
    amp *= .55;
  }
  return pts;
}

function trazar(pts, color, alfa, ancho) {
  g.strokeStyle = rgba(color, alfa); g.lineWidth = ancho;
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
}

/** Crea los rayos del cuadro (según la actividad) y los dibuja. */
function sinapsis(P, t, act, rojoK) {
  // Ritmo: tranquilo en reposo, tormenta cuando procesa
  const porSegundo = (reducido ? .5 : 4) + (reducido ? 1.2 : 9) * cl((act - .35) / .65) + (reducido ? .8 : 6) * rojoK;
  const colorBase = mezcla(ELECTRICO, ROJO2, rojoK);
  if (t >= proximoRayo) {
    const r = Math.random();
    nuevoRayo(P, t, r < .14 ? ORO2 : r < .38 ? ROJO_RAYO : colorBase);
    proximoRayo = t + (-Math.log(1 - Math.random()) / porSegundo);
  }
  rafagas = rafagas.filter((b) => {
    if (t < b.t) return true;
    for (let i = 0; i < b.n; i++) nuevoRayo(P, t, i ? colorBase : b.color, true);
    return false;
  });
  RAYOS = RAYOS.filter((ry) => t <= ry.t0 + ry.dur);
  if (!RAYOS.length) return;

  // Cambia la forma ~30 veces por segundo: el rayo "chisporrotea"
  const cuadro = reducido ? 0 : Math.floor(t * 30);
  g.save(); g.globalCompositeOperation = "lighter"; g.lineCap = "round"; g.lineJoin = "round";
  for (const ry of RAYOS) {
    const k = (t - ry.t0) / ry.dur;
    // destello: sube rápido, parpadea y se apaga
    const parpadeo = reducido ? 1 : .65 + .35 * Math.sin(t * 90 + ry.semilla);
    const a = Math.sin(Math.PI * Math.min(1, k * 1.6)) * (1 - k * .35) * parpadeo * (ry.fuerte ? 1 : .8);
    if (a <= .02) continue;
    const r = azar(ry.semilla + cuadro * 7919);
    // avance: el rayo "viaja" por el camino en el primer tercio de su vida
    const tramos = ry.camino.length - 1, hasta = Math.min(tramos, Math.ceil(tramos * Math.min(1, k * 3)));
    const pts = [];
    const pos = (i) => (i < 0 ? [L.cx, L.cy] : P[i]);
    for (let i = 0; i < hasta; i++) {
      const [x1, y1] = pos(ry.camino[i]), [x2, y2] = pos(ry.camino[i + 1]);
      const largo = Math.hypot(x2 - x1, y2 - y1);
      const tramo = quebrar(x1, y1, x2, y2, Math.min(ry.forma === "camino" ? 16 : 30, largo * .4), r, largo > 60 ? 5 : largo > 25 ? 4 : 3);
      pts.push(...(i ? tramo.slice(1) : tramo));
    }
    if (pts.length < 2) continue;
    const ancho = (ry.fuerte ? 1.35 : 1) * (L.vertical ? .85 : 1);
    trazar(pts, ry.color, .1 * a, 18 * ancho);          // resplandor
    trazar(pts, ry.color, .25 * a, 8 * ancho);          // halo
    trazar(pts, ry.color, .75 * a, 3.2 * ancho);        // cuerpo
    trazar(pts, "255,255,255", a, 1.4 * ancho);         // núcleo blanco
    // ramita que se abre hacia un costado
    if (ry.rama && pts.length > 6) {
      const [bx, by] = pts[Math.floor(pts.length * (.3 + r() * .4))];
      const ang = r() * Math.PI * 2, lg = L.R * (.12 + r() * .16);
      const rama = quebrar(bx, by, bx + Math.cos(ang) * lg, by + Math.sin(ang) * lg, lg * .5, r, 3);
      trazar(rama, ry.color, .4 * a, 2.2 * ancho);
      trazar(rama, BLANCO, .7 * a, .8 * ancho);
    }
    // las neuronas que disparan se encienden
    for (const i of [ry.camino[0], ry.camino[hasta]]) {
      if (i < 0) continue;
      const [x, y] = P[i];
      brillo(x, y, 14 * ancho, ry.color, .6 * a);
      punto(x, y, 2.4 * ancho, BLANCO, a);
    }
  }
  g.restore();
}

function dibujar() {
  const t = reloj();
  const dpr = canvas.width / W;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, canvas.width, canvas.height);
  if (fondo) g.drawImage(fondo, 0, 0);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  brillo(L.cx, L.cy, Math.max(W, H) * .55, "8,47,73", .55);

  const rojoK = escuchando ? 1 : cl((rojoHasta - t) / .6);
  const act = .35 + .65 * cl((actividadHasta - t) / 1);
  const cNucleo = mezcla(CIAN, ROJO, rojoK);
  const cClaro = mezcla(CIAN2, ROJO2, rojoK);
  const tg = reducido ? t * .3 : t;

  // Enlaces canales/servicios ↔ escudo (con rombo en el extremo)
  const enlace = (p, e, encendido, sentido) => {
    linea(p.x, p.y, e.x, e.y, CIAN, encendido ? .3 : .08, 1, [4, 6], sentido * tg * 22);
    if (encendido) {
      g.save(); g.translate(e.x, e.y); g.rotate(Math.PI / 4); g.strokeStyle = rgba(CIAN2, .7); g.lineWidth = 1;
      g.strokeRect(-2.5, -2.5, 5, 5); g.restore();
    }
  };
  for (const [n] of CANALES) enlace(L.canales[n], posicion("ESCUDO", n, t), conectado[n], -1);
  for (const [n] of SERVICIOS) enlace(L.servicios[n], posicion("ESCUDO", n, t), conectado[n], 1);

  // Órbita y herramientas de atrás (más chicas: profundidad)
  g.save(); g.strokeStyle = rgba(CIAN, .2); g.lineWidth = 1; g.setLineDash([1, 5]);
  g.beginPath(); g.ellipse(L.cx, L.cy, L.rx, L.ry, 0, 0, Math.PI * 2); g.stroke(); g.restore();
  const herr = HERRAMIENTAS.map((n, i) => ({ n, ...posHerramienta(i, tg) }));
  const dibujarH = (h) => nodo(h.x, h.y, h.n, "", .4 + .6 * (h.z + 1) / 2, activo(h.n, t), L.nwH, .82 + .18 * (h.z + 1) / 2);
  herr.filter((h) => h.z < 0).forEach(dibujarH);

  // HUD alrededor del núcleo
  anillosHud(tg, cNucleo, act);

  // Escudo: panal de hexágonos finos
  const esc = cl((escudoHasta - t) / .5);
  const nHex = Math.max(36, Math.round(L.escudo * 2 * Math.PI / (L.R * .13)));
  const rh = L.R * .062;
  g.save(); g.lineWidth = 1;
  for (let k = 0; k < nHex; k++) {
    const a = k * Math.PI * 2 / nHex + tg * .08, x = L.cx + Math.cos(a) * L.escudo, y = L.cy + Math.sin(a) * L.escudo;
    const onda = .5 + .5 * Math.sin(t * 2.5 - k * .35);
    g.strokeStyle = rgba(esc > .15 ? AMBAR : cNucleo, .25 + .25 * onda + .5 * esc);
    g.beginPath();
    for (let i = 0; i < 6; i++) { const b = a + i * Math.PI / 3; g[i ? "lineTo" : "moveTo"](x + rh * Math.cos(b), y + rh * Math.sin(b)); }
    g.closePath(); g.stroke();
    if (esc > .15 && k % 3 === 0) { g.fillStyle = rgba(AMBAR, .25 * esc); g.fill(); }
  }
  g.restore();

  // Núcleo: brillo contenido, alambre y red neuronal nítida
  brillo(L.cx, L.cy, L.R * 1.15, cNucleo, .16 + .14 * act + .15 * rojoK);
  esferaAlambre(tg, cNucleo);
  const P = PUNTOS.map((p) => proyectar(p, tg));
  g.save(); g.globalCompositeOperation = "lighter"; g.lineWidth = .8;
  for (const adelante of [false, true]) {
    g.beginPath();
    for (const [i, k] of ARISTAS) {
      if ((P[i][2] + P[k][2] < 0) !== adelante) continue;
      g.moveTo(P[i][0], P[i][1]); g.lineTo(P[k][0], P[k][1]);
    }
    g.strokeStyle = rgba(cNucleo, adelante ? .2 + .12 * act : .06 + .04 * act); g.stroke();
  }
  // pulsos que viajan por las conexiones
  for (const [i, k, fase] of ARISTAS) {
    if (fase >= .25 + .4 * act) continue;
    const [x1, y1, z1] = P[i], [x2, y2, z2] = P[k], prof = (2 - (z1 + z2) / 2) / 3;
    const f = (t * (.4 + act * 1.4) + fase * 7) % 1;
    punto(x1 + (x2 - x1) * f, y1 + (y2 - y1) * f, 1.3, (fase * 13) % 1 < .22 ? ORO2 : cClaro, .95 * prof);
  }
  for (const [x, y, z] of P) {
    const prof = (1 - z) / 2;
    g.fillStyle = rgba(BLANCO, .2 + .75 * prof);
    g.beginPath(); g.arc(x, y, .6 + 1.1 * prof, 0, Math.PI * 2); g.fill();
  }
  g.restore();
  sinapsis(P, t, act, rojoK);
  // centro del reactor
  const pulso = 1 + .05 * Math.sin(t * 4) + .1 * (act - .35) * Math.abs(Math.sin(t * 9));
  brillo(L.cx, L.cy, L.R * .5 * pulso, mezcla("207,250,254", ROJO2, rojoK), .6);
  brillo(L.cx, L.cy, L.R * .75 * pulso, ROJO, .3 * rojoK);
  g.save();
  g.strokeStyle = rgba(cClaro, .9); g.lineWidth = 1.2;
  g.beginPath(); g.arc(L.cx, L.cy, L.R * .2 * pulso, 0, Math.PI * 2); g.stroke();
  g.setLineDash([3, 3]); g.lineDashOffset = tg * 8;
  g.beginPath(); g.arc(L.cx, L.cy, L.R * .28, 0, Math.PI * 2); g.stroke();
  g.restore();
  punto(L.cx, L.cy, L.R * .09 * pulso, "255,255,255", 1);

  // Detalles dorados (circuitos y arcos, finos)
  g.save(); g.lineCap = "round"; g.shadowColor = rgba(ORO, .8); g.shadowBlur = 4;
  [[.4, 1.6, .9, 1.6], [.55, -1.1, 1.4, 1.3], [.7, .7, 2.1, 1.1], [.84, -.45, 1.1, 1]].forEach(([r, vel, arco, ancho], i) => {
    const ini = tg * vel + i * 1.3;
    g.strokeStyle = rgba(i % 2 ? ORO2 : ORO, .55 + .3 * Math.sin(t * 2 + i)); g.lineWidth = ancho;
    g.beginPath(); g.arc(L.cx, L.cy, L.R * r, ini, ini + arco); g.stroke();
    g.beginPath(); g.arc(L.cx, L.cy, L.R * r, ini + Math.PI, ini + Math.PI + arco * .5); g.stroke();
  });
  g.lineWidth = 1; g.lineCap = "butt";
  for (const k of CIRCUITOS) {
    const vis = Math.max(0, Math.sin(t * k.vel + k.fase));
    if (vis < .15) continue;
    const a = k.a + tg * .05, r1 = L.R * k.r0, r2 = L.R * (k.r0 + k.largo);
    const x2 = L.cx + Math.cos(a) * r2, y2 = L.cy + Math.sin(a) * r2;
    const x3 = x2 + Math.cos(a + Math.PI / 2) * L.R * k.giro, y3 = y2 + Math.sin(a + Math.PI / 2) * L.R * k.giro;
    g.strokeStyle = rgba(ORO, .75 * vis); g.beginPath(); g.moveTo(L.cx + Math.cos(a) * r1, L.cy + Math.sin(a) * r1); g.lineTo(x2, y2); g.lineTo(x3, y3); g.stroke();
    g.fillStyle = rgba(ORO2, vis); g.fillRect(x3 - 1.5, y3 - 1.5, 3, 3);
  }
  g.restore();
  for (const [a, b, c, d] of CHISPAS) {
    const ang = a * 6.283 + tg * (.3 + d), rr = L.R * (.2 + b * .65);
    punto(L.cx + Math.cos(ang) * rr, L.cy + Math.sin(ang) * rr * .9, 1.1, ORO2, .9 * (.4 + .6 * Math.abs(Math.sin(t * (1 + c * 3) + d * 6))));
  }
  const estado = rojoK > .2 ? (escuchando ? "ESCUCHANDO" : "PROCESANDO") : L.vertical ? "NÚCLEO" : "EN LÍNEA";
  const colorEstado = rojoK > .2 ? ROJO : CIAN2;

  herr.filter((h) => h.z >= 0).forEach(dibujarH);
  // En el celular el estado aparece solo al escuchar o procesar, debajo del núcleo y encima de todo
  if (L.vertical && rojoK > .2) {
    const y = L.cy + L.R * 1.78, w = estado.length * L.fuente * .9 + 26;
    g.save(); contorno(L.cx, y, w, L.fuente * 1.9, 5); g.fillStyle = "rgba(2,8,20,.85)"; g.fill();
    g.strokeStyle = rgba(colorEstado, .45); g.lineWidth = 1; g.stroke(); g.restore();
    texto(estado, L.cx, y, L.fuente * .9, colorEstado, .95, 700, 2.5);
  }

  // Canales y servicios
  CANALES.forEach(([n, s]) => nodo(L.canales[n].x, L.canales[n].y, n, L.vertical ? "" : (conectado[n] ? s : "SIN CONECTAR"), conectado[n] ? 1 : .4, activo(n, t)));
  SERVICIOS.forEach(([n, s]) => nodo(L.servicios[n].x, L.servicios[n].y, L.vertical ? (CORTO[n] ?? n) : n, L.vertical ? "" : (conectado[n] ? s : "SIN CONECTAR"), conectado[n] ? 1 : .4, activo(n, t), L.vertical ? L.nwS : L.nw));

  // Agentes
  latidoAgentes(t);
  dibujarAgentes(t, tg);

  // Lecturas del HUD (solo en pantallas anchas, donde hay lugar)
  if (!L.vertical) {
    const hora = new Date().toLocaleTimeString("es-AR", { hour12: false });
    texto(`SYS // NÚCLEO COGNITIVO`, 30, 22, L.fuente * .72, CIAN2, .7, 400, 1.5, "left");
    texto(`ESTADO   ${estado}`, 30, 38, L.fuente * .72, colorEstado, .9, 700, 1.5, "left");
    texto(`ACTIVIDAD ${String(Math.round(act * 100)).padStart(3, "0")}%`, 30, 54, L.fuente * .72, ORO2, .7, 400, 1.5, "left");
    texto(`T ${hora}`, W - 30, H - 22, L.fuente * .72, CIAN2, .7, 400, 1.5, "right");
  }

  // Mapa de memoria (recuadro de HUD con grilla)
  const M = L.mapa, mk = cl((memoriaHasta - t) / .6);
  g.save();
  contorno(M.x + M.w / 2, M.y + M.h / 2, M.w + 12, M.h + 10, 7);
  g.fillStyle = "rgba(20,10,45,.35)"; g.fill();
  g.strokeStyle = rgba(VIOLETA, .3 + .4 * mk); g.lineWidth = 1; g.stroke();
  g.strokeStyle = rgba(VIOLETA, .08); g.beginPath();
  for (let i = 1; i < 6; i++) { const x = M.x + M.w * i / 6; g.moveTo(x, M.y - 3); g.lineTo(x, M.y + M.h + 3); }
  for (let i = 1; i < 3; i++) { const y = M.y + M.h * i / 3; g.moveTo(M.x - 4, y); g.lineTo(M.x + M.w + 4, y); }
  g.stroke(); g.restore();
  if (mapa.length) {
    const pos = mapa.map((p, i) => [M.x + p.x * M.w, M.y + p.y * M.h + 1.5 * Math.sin(t * 1.3 + i)]);
    mapa.forEach((p, i) => { if (p.vecino >= 0) linea(pos[i][0], pos[i][1], pos[p.vecino][0], pos[p.vecino][1], VIOLETA, .18 + .35 * mk, .8); });
    mapa.forEach((p, i) => punto(pos[i][0], pos[i][1], 1.8 + 1.2 * mk, p.color, .75 + .25 * mk));
  } else {
    texto("MEMORIA VACÍA", M.x + M.w / 2, M.y + M.h / 2, L.fuente, VIOLETA, .5, 400);
  }
  texto(`MEMORIA · ${mapa.length} RECUERDO(S) · 768 D`, M.x + M.w / 2, L.vertical ? M.y - L.fuente * .9 : M.y + M.h + L.fuente * 1.3, L.fuente * .78, VIOLETA, .85, 400, 1.5);

  // Paquetes de datos: haz de luz con estela
  paquetes = paquetes.filter((p) => t <= p.t0 + p.dur + .4);
  activaciones = activaciones.filter((a) => t <= a.hasta);
  g.save(); g.globalCompositeOperation = "lighter"; g.lineCap = "round";
  for (const p of paquetes) {
    if (t < p.t0) continue;
    const k = eio(cl((t - p.t0) / p.dur));
    const a = posicion(p.de, p.a, tg), b = posicion(p.a, p.de, tg);
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 - 30;
    const curva = (kk) => [(1 - kk) ** 2 * a.x + 2 * (1 - kk) * kk * mx + kk * kk * b.x, (1 - kk) ** 2 * a.y + 2 * (1 - kk) * kk * my + kk * kk * b.y];
    const vis = t <= p.t0 + p.dur ? 1 : 1 - cl((t - p.t0 - p.dur) / .4);
    // rastro tenue de toda la ruta
    g.strokeStyle = rgba(p.color, .1 * vis); g.lineWidth = 1; g.beginPath();
    for (let s = 0; s <= 20; s++) { const [x, y] = curva(s / 20); s ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
    // estela
    for (let s = 0; s < 12; s++) {
      const [x1, y1] = curva(cl(k - (s + 1) * .018)), [x2, y2] = curva(cl(k - s * .018));
      g.strokeStyle = rgba(p.color, vis * .9 * (1 - s / 12)); g.lineWidth = 2.6 * (1 - s / 14);
      g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
    }
    const [x, y] = curva(k);
    brillo(x, y, 11, p.color, vis * .55); punto(x, y, 2.2, BLANCO, vis);
  }
  g.restore();
}

function bucle() {
  if (!corriendo) return;
  if (!document.hidden) dibujar();
  rafId = requestAnimationFrame(bucle);
}

function ajustarTamano() {
  const caja = canvas.parentElement.getBoundingClientRect();
  W = Math.max(1, caja.width); H = Math.max(1, caja.height);
  const dpr = Math.min(devicePixelRatio || 1, 3); // hasta 3×: nítido en celulares de alta densidad
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  disenar();
}

// ---------------- Abrir / cerrar ----------------
let temporizadorTablero = 0;
export async function abrir() {
  canvas = $("canvasCerebro");
  g = canvas.getContext("2d");
  ajustarTamano();
  if (!corriendo) {
    corriendo = true;
    cursor = reloj();
    consola("> cerebro en línea · vista de solo lectura");
    rafId = requestAnimationFrame(bucle);
  }
  cargarTablero();
  cargarMapa();
  cargarAgentes();
  clearInterval(temporizadorTablero);
  temporizadorTablero = setInterval(() => { if (!document.hidden) { cargarTablero(); cargarAgentes(); } }, 30_000);
}

export function cerrar() {
  corriendo = false;
  cancelAnimationFrame(rafId);
  clearInterval(temporizadorTablero);
  paquetes = []; activaciones = []; RAYOS = []; rafagas = [];
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
}

export function pantallaCompleta() {
  const panel = $("panelCerebro");
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  else panel.requestFullscreen?.().catch(() => {});
}

new ResizeObserver(() => { if (corriendo) ajustarTamano(); }).observe($("cerebroLienzo"));
$("btnRepetir").onclick = repetir;
$("btnCerebroCompleta").onclick = pantallaCompleta;
