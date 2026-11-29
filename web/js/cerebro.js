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
// No escribe nada en la base: solo consultas de lectura.
// =====================================================================

import * as api from "./api.js";
import { $, el } from "./ui.js";

// ---------------- Colores y utilidades ----------------
const CIAN = "34,211,238", CIAN2 = "103,232,249", BLANCO = "224,247,255", AMBAR = "252,211,77", VIOLETA = "167,139,250";
const ROJO = "248,113,113", ROJO2 = "254,202,202", ORO = "251,191,36", ORO2 = "253,230,138";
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
const HERRAMIENTAS = ["CLIMA", "AGENDA", "TAREAS", "RECORDAR", "MEMORIA", "PROYECTOS"];
const HERRAMIENTA_DE = {
  obtener_clima: "CLIMA", listar_eventos: "AGENDA", crear_evento: "AGENDA",
  crear_tarea: "TAREAS", listar_tareas: "TAREAS", completar_tarea: "TAREAS", borrar_tarea: "TAREAS",
  crear_recordatorio: "RECORDAR", listar_recordatorios: "RECORDAR", cancelar_recordatorio: "RECORDAR",
  guardar_memoria: "MEMORIA", buscar_memorias: "MEMORIA", olvidar_memoria: "MEMORIA",
  crear_proyecto: "PROYECTOS", listar_proyectos: "PROYECTOS",
};
const SERVICIO_DE = { CLIMA: "OPEN-METEO", AGENDA: "CALENDAR" };
const CANALES = [["WEB", "PWA"], ["TELEGRAM", "BOT"], ["ANDROID", "PRÓXIMAMENTE"]];
const SERVICIOS = [["GEMINI", "MODELO"], ["CALENDAR", "GOOGLE"], ["OPEN-METEO", "CLIMA"]];

const reducido = matchMedia("(prefers-reduced-motion: reduce)").matches;
let canvas = null, g = null, W = 0, H = 0, L = null;
let corriendo = false, rafId = 0;
const reloj = () => performance.now() / 1000;

// Generador fijo (la esfera siempre igual)
let semilla = 7;
const rnd = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;

// ---------------- Esfera neuronal ----------------
let PUNTOS = [], ARISTAS = [], CIRCUITOS = [], CHISPAS = [];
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
  const cx = W / 2, cy = vertical ? H * .44 : H * .41;
  const R = vertical ? Math.min(W, H) * .17 : Math.min(W * .12, H * .2);
  const nw = cl(W * (vertical ? .26 : .12), 80, 150), nh = vertical ? 32 : 40;
  const canales = {}, servicios = {};
  CANALES.forEach(([n], i) => {
    canales[n] = vertical ? { x: W * (.18 + .32 * i), y: nh * .5 + 8 } : { x: nw / 2 + 14, y: H * (.28 + .2 * i) };
  });
  SERVICIOS.forEach(([n], i) => {
    servicios[n] = vertical ? { x: W * (.18 + .32 * i), y: H * .78 } : { x: W - nw / 2 - 14, y: H * (.28 + .2 * i) };
  });
  const rx = vertical ? W * .36 : Math.min(W * .3, R * 3);
  L = {
    vertical, cx, cy, R, nw, nh, canales, servicios, rx, ry: rx * (vertical ? .32 : .26), escudo: R * 1.32,
    nwH: vertical ? cl(W * .22, 70, 110) : cl(W * .09, 90, 132),
    fuente: vertical ? 10 : 13,
    mapa: vertical ? { x: W * .06, y: H * .86, w: W * .88, h: H * .12 } : { x: W * .3, y: H * .76, w: W * .4, h: H * .15 },
  };
  crearEsfera(W < 600 ? 140 : 210);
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
const conectado = { WEB: true, TELEGRAM: false, ANDROID: false, GEMINI: true, CALENDAR: false, "OPEN-METEO": true };

/** Programa un paquete de datos; devuelve cuándo llega. */
function paquete(de, a, color, dur = .7, etiqueta = "") {
  const t = Math.max(reloj(), cursor);
  paquetes.push({ de, a, color, t0: t, dur: reducido ? dur * 1.5 : dur, etiqueta });
  activaciones.push({ nombre: a, desde: t + dur * .8, hasta: t + dur + 1.1, color });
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
      const h = HERRAMIENTA_DE[d.nombre] ?? "CLIMA";
      consola(`> ${String(d.nombre).replace(/[^a-z_]/g, "")}()`, cursor);
      paquete("NUCLEO", h, CIAN2, .6);
      const s = SERVICIO_DE[h];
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
      conectado.CALENDAR = !!c.google;
      conectado.TELEGRAM = !!c.telegram;
      $("cbGoogle").className = c.google ? "text-cyan-300" : "text-slate-500";
      $("cbTelegram").className = c.telegram ? "text-cyan-300" : "text-slate-500";
    }
  } catch { /* el tablero es opcional */ }
}

// ---------------- Dibujo ----------------
function brillo(x, y, r, color, a) {
  if (a <= 0 || r <= 0) return;
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, rgba(color, a)); gr.addColorStop(1, rgba(color, 0));
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
}
function linea(x1, y1, x2, y2, color, a, ancho = 1.5, guiones = null, desfase = 0) {
  g.save(); g.strokeStyle = rgba(color, a); g.lineWidth = ancho;
  if (guiones) { g.setLineDash(guiones); g.lineDashOffset = desfase; }
  g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.restore();
}
function texto(s, x, y, size, color, a = 1, peso = 700) {
  g.save(); g.globalAlpha = a; g.fillStyle = rgba(color, 1); g.textAlign = "center"; g.textBaseline = "middle";
  g.font = `${peso} ${size}px ${MONO}`; g.fillText(s, x, y); g.restore();
}
function activo(nombre, t) {
  let k = 0;
  for (const a of activaciones) if (a.nombre === nombre && t >= a.desde && t <= a.hasta) k = Math.max(k, Math.min((t - a.desde) / .2, 1, (a.hasta - t) / .4));
  return cl(k);
}
function nodo(x, y, etiqueta, sub, a, act, ancho = L.nw) {
  g.save(); g.globalAlpha = a;
  if (act > 0) brillo(x, y, ancho * .7, CIAN, .35 * act);
  g.fillStyle = "rgba(2,8,23,.88)"; g.strokeStyle = rgba(CIAN, .5 + .5 * act); g.lineWidth = 1.5 + 1.5 * act;
  g.beginPath(); g.roundRect(x - ancho / 2, y - L.nh / 2, ancho, L.nh, 8); g.fill(); g.stroke(); g.restore();
  texto(etiqueta, x, y - (sub ? L.fuente * .45 : 0), L.fuente, act > .3 ? BLANCO : CIAN, a);
  if (sub) texto(sub, x, y + L.fuente * .75, L.fuente * .72, CIAN, a * .75, 400);
}

function dibujar() {
  const t = reloj();
  g.setTransform(1, 0, 0, 1, 0, 0);
  const dpr = canvas.width / W;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  brillo(L.cx, L.cy, Math.max(W, H) * .6, "8,47,73", .7);

  const rojoK = escuchando ? 1 : cl((rojoHasta - t) / .6);
  const act = .35 + .65 * cl((actividadHasta - t) / 1);
  const cNucleo = mezcla(CIAN, ROJO, rojoK);
  const tg = reducido ? t * .3 : t;

  // Enlaces canales/servicios ↔ escudo
  for (const [n] of CANALES) { const p = L.canales[n], e = posicion("ESCUDO", n, t); linea(p.x, p.y, e.x, e.y, CIAN, conectado[n] ? .18 : .06, 1.2, [5, 7], -tg * 25); }
  for (const [n] of SERVICIOS) { const p = L.servicios[n], e = posicion("ESCUDO", n, t); linea(p.x, p.y, e.x, e.y, CIAN, conectado[n] ? .18 : .06, 1.2, [5, 7], tg * 25); }

  // Órbita y herramientas de atrás
  g.save(); g.strokeStyle = rgba(CIAN, .18); g.setLineDash([3, 7]); g.beginPath(); g.ellipse(L.cx, L.cy, L.rx, L.ry, 0, 0, Math.PI * 2); g.stroke(); g.restore();
  const herr = HERRAMIENTAS.map((n, i) => ({ n, ...posHerramienta(i, tg) }));
  const dibujarH = (h) => nodo(h.x, h.y, h.n, "", .45 + .55 * (h.z + 1) / 2, activo(h.n, t), L.nwH);
  herr.filter((h) => h.z < 0).forEach(dibujarH);

  // Escudo hexagonal
  const esc = cl((escudoHasta - t) / .5);
  const nHex = Math.round(L.escudo / 9);
  for (let k = 0; k < nHex; k++) {
    const a = k * Math.PI * 2 / nHex + tg * .15, x = L.cx + Math.cos(a) * L.escudo, y = L.cy + Math.sin(a) * L.escudo, r = L.R * .12;
    g.save(); g.globalAlpha = .2 + .55 * esc + .08 * Math.sin(t * 3 + k);
    g.strokeStyle = rgba(esc > .2 ? AMBAR : CIAN, .9); g.lineWidth = 1.3; g.beginPath();
    for (let i = 0; i < 6; i++) { const b = a + i * Math.PI / 3; g[i ? "lineTo" : "moveTo"](x + r * Math.cos(b), y + r * Math.sin(b)); }
    g.closePath(); g.stroke(); g.restore();
  }

  // Núcleo neuronal
  brillo(L.cx, L.cy, L.R * 1.35, cNucleo, .25 + .25 * act + .2 * rojoK);
  const P = PUNTOS.map((p) => proyectar(p, tg));
  for (const [i, k, fase] of ARISTAS) {
    const [x1, y1, z1] = P[i], [x2, y2, z2] = P[k], prof = (2 - (z1 + z2) / 2) / 3;
    linea(x1, y1, x2, y2, cNucleo, .14 * prof * (.6 + act), 1);
    if (fase < .3 + .4 * act) {
      const f = (t * (.4 + act * 1.4) + fase * 7) % 1;
      brillo(x1 + (x2 - x1) * f, y1 + (y2 - y1) * f, 4.5, (fase * 13) % 1 < .22 ? ORO2 : mezcla(CIAN2, ROJO2, rojoK), .9 * prof);
    }
  }
  for (const [x, y, z] of P) { const prof = (1 - z) / 2; g.fillStyle = rgba(BLANCO, .25 + .6 * prof); g.beginPath(); g.arc(x, y, 1 + 1.3 * prof, 0, Math.PI * 2); g.fill(); }
  const pulso = 1 + .06 * Math.sin(t * 4) + .12 * (act - .35) * Math.abs(Math.sin(t * 9));
  brillo(L.cx, L.cy, L.R * .55 * pulso, mezcla("207,250,254", ROJO2, rojoK), .8);
  brillo(L.cx, L.cy, L.R * .8 * pulso, ROJO, .35 * rojoK);
  brillo(L.cx, L.cy, L.R * .26 * pulso, "255,255,255", .9);

  // Detalles dorados
  g.save(); g.lineCap = "round"; g.shadowColor = rgba(ORO, .9); g.shadowBlur = 10;
  [[.36, 1.6, .9, 2.5], [.5, -1.1, 1.5, 2], [.64, .7, 2.2, 1.6], [.77, -.45, 1.1, 1.2]].forEach(([r, vel, arco, ancho], i) => {
    const ini = tg * vel + i * 1.3;
    g.strokeStyle = rgba(i % 2 ? ORO2 : ORO, .5 + .3 * Math.sin(t * 2 + i)); g.lineWidth = ancho;
    g.beginPath(); g.arc(L.cx, L.cy, L.R * r, ini, ini + arco); g.stroke();
    g.beginPath(); g.arc(L.cx, L.cy, L.R * r, ini + Math.PI, ini + Math.PI + arco * .5); g.stroke();
  });
  g.lineWidth = 1.3;
  for (const k of CIRCUITOS) {
    const vis = Math.max(0, Math.sin(t * k.vel + k.fase));
    if (vis < .15) continue;
    const a = k.a + tg * .05, r1 = L.R * k.r0, r2 = L.R * (k.r0 + k.largo);
    const x2 = L.cx + Math.cos(a) * r2, y2 = L.cy + Math.sin(a) * r2;
    const x3 = x2 + Math.cos(a + Math.PI / 2) * L.R * k.giro, y3 = y2 + Math.sin(a + Math.PI / 2) * L.R * k.giro;
    g.strokeStyle = rgba(ORO, .7 * vis); g.beginPath(); g.moveTo(L.cx + Math.cos(a) * r1, L.cy + Math.sin(a) * r1); g.lineTo(x2, y2); g.lineTo(x3, y3); g.stroke();
  }
  g.restore();
  for (const [a, b, c, d] of CHISPAS) {
    const ang = a * 6.283 + tg * (.3 + d), rr = L.R * (.2 + b * .65);
    brillo(L.cx + Math.cos(ang) * rr, L.cy + Math.sin(ang) * rr * .9, 3.5, ORO2, .8 * (.4 + .6 * Math.abs(Math.sin(t * (1 + c * 3) + d * 6))));
  }
  texto(rojoK > .2 ? (escuchando ? "ESCUCHANDO" : "PROCESANDO") : "NÚCLEO", L.cx, L.cy + L.escudo + L.fuente * 1.6, L.fuente, rojoK > .2 ? ROJO : CIAN2, .85);

  herr.filter((h) => h.z >= 0).forEach(dibujarH);

  // Canales y servicios
  CANALES.forEach(([n, s]) => nodo(L.canales[n].x, L.canales[n].y, n, L.vertical ? "" : (conectado[n] ? s : n === "ANDROID" ? s : "SIN CONECTAR"), conectado[n] ? 1 : .4, activo(n, t)));
  SERVICIOS.forEach(([n, s]) => nodo(L.servicios[n].x, L.servicios[n].y, n, L.vertical ? "" : (conectado[n] ? s : "SIN CONECTAR"), conectado[n] ? 1 : .4, activo(n, t)));

  // Mapa de memoria
  const M = L.mapa, mk = cl((memoriaHasta - t) / .6);
  if (mapa.length) {
    mapa.forEach((p, i) => {
      const x = M.x + p.x * M.w, y = M.y + p.y * M.h + 2 * Math.sin(t * 1.3 + i);
      if (p.vecino >= 0) { const q = mapa[p.vecino]; linea(x, y, M.x + q.x * M.w, M.y + q.y * M.h, VIOLETA, .12 + .3 * mk, 1); }
      brillo(x, y, 4 + 6 * mk + 1.5 * Math.sin(t * 2 + i), p.color, .6 + .4 * mk);
    });
  } else {
    texto("MEMORIA VACÍA", M.x + M.w / 2, M.y + M.h / 2, L.fuente, VIOLETA, .5, 400);
  }
  texto(`MEMORIA · ${mapa.length} RECUERDO(S) · 768 D`, M.x + M.w / 2, L.vertical ? M.y - L.fuente * .4 : M.y + M.h + L.fuente * 1.1, L.fuente * .8, VIOLETA, .75, 400);

  // Paquetes de datos
  paquetes = paquetes.filter((p) => t <= p.t0 + p.dur + .4);
  activaciones = activaciones.filter((a) => t <= a.hasta);
  for (const p of paquetes) {
    if (t < p.t0) continue;
    const k = eio(cl((t - p.t0) / p.dur));
    const a = posicion(p.de, p.a, tg), b = posicion(p.a, p.de, tg);
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 - 30;
    const punto = (kk) => [(1 - kk) ** 2 * a.x + 2 * (1 - kk) * kk * mx + kk * kk * b.x, (1 - kk) ** 2 * a.y + 2 * (1 - kk) * kk * my + kk * kk * b.y];
    const vis = t <= p.t0 + p.dur ? 1 : 1 - cl((t - p.t0 - p.dur) / .4);
    for (let s = 1; s <= 8; s++) { const [x, y] = punto(cl(k - s * .03)); brillo(x, y, 7 - s * .6, p.color, vis * .35 * (1 - s / 9)); }
    const [x, y] = punto(k);
    brillo(x, y, 18, p.color, vis * .8); brillo(x, y, 6, BLANCO, vis);
  }
}

function bucle() {
  if (!corriendo) return;
  if (!document.hidden) dibujar();
  rafId = requestAnimationFrame(bucle);
}

function ajustarTamano() {
  const caja = canvas.parentElement.getBoundingClientRect();
  W = Math.max(1, caja.width); H = Math.max(1, caja.height);
  const dpr = Math.min(devicePixelRatio || 1, 2);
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
  clearInterval(temporizadorTablero);
  temporizadorTablero = setInterval(() => { if (!document.hidden) cargarTablero(); }, 30_000);
}

export function cerrar() {
  corriendo = false;
  cancelAnimationFrame(rafId);
  clearInterval(temporizadorTablero);
  paquetes = []; activaciones = [];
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
