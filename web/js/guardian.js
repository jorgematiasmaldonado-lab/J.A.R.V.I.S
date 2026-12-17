// =====================================================================
// J.A.R.V.I.S. · Pantalla Guardián (Fase 6A)
// Autor: Maldonado Jorge Matias
//
// Jarvis en el centro y las apps del dueño girando en órbitas, con un
// barrido de radar. Canvas sin librerías, mismo estilo que el Cerebro.
// Efectos: rayos eléctricos azules y dorados que salen del núcleo, una
// descarga sobre cada app cuando la toca el radar, escudo hexagonal que
// gira y partículas de datos que recorren las órbitas.
//   6A-1: carga y muestra las apps (en gris: "esperando primer barrido").
//   6A-2: el estado real (en línea / lenta / cambiada / alerta) lo llena el
//         barrido del servidor cada 15 min; acá se muestra, con la tarjeta
//         de alerta y los botones "Aprobar esta versión" y "Revisar ahora".
//   6B:   vigía del código: un punto sobre cada app con repositorio (rojo:
//         clave expuesta o falla crítica; ámbar: otros avisos) y la lista de
//         todos los repositorios con sus cantidades. La clave nunca llega acá.
//   7:    incidentes del Analista (señales juntas, gravedad, explicación y
//         pasos) con las medidas del catálogo: cada botón solo arma la
//         tarjeta Confirmar en el Chat. Nada se ejecuta desde acá.
//   Agentes: Vigía, Analista y Respuesta arriba del radar (agentes.js), con
//         haces hacia la app del incidente y una ficha al tocarlos.
// Los nombres y direcciones solo se leen de la base del dueño (RLS) y se
// muestran con textContent o en el canvas: nunca como HTML.
// =====================================================================

import * as api from "./api.js";
import { $, el } from "./ui.js";
import * as planeta from "./planeta.js";
import { estadoAgentes, emblema, rotulo, haz, marcaIncidente } from "./agentes.js";

// ---------------- Colores y utilidades ----------------
const CIAN = "34,211,238", CIAN2 = "103,232,249", BLANCO = "224,247,255", ROJO = "248,113,113", ORO = "251,191,36";
const ELECTRICO = "125,170,255", ORO2 = "253,230,138", ROJO_RAYO = "255,77,94";
const VERDE = "134,239,172", AMBAR = "252,211,77", GRIS = "148,163,184";
const rgba = (c, a) => `rgba(${c},${a})`;
const MONO = '"JetBrains Mono", ui-monospace, monospace';
const ORBITAS = [.50, .73, .95];      // radios (proporción de R)
const VELOCIDAD = [.10, -.065, .045]; // giro de cada órbita
const CATEGORIA = {
  gestion: "GESTIÓN", ventas: "VENTAS", stock: "STOCK", tesoreria: "TESORERÍA", flota: "FLOTA",
  personal: "PERSONAL", app: "APP", web: "WEB", otra: "OTRA",
};
/** Rótulo de un aviso amarillo según el problema (antes decía siempre "LENTO"). */
const rotuloAviso = (s) =>
  s.problema === "lento" ? `LENTO · ${s.ms ?? "?"} ms`
  : s.problema === "cambio" ? "CAMBIÓ · REVISAR"
  : s.problema ? "VERIFICANDO…" // caída, script o redirección vistos una sola vez
  : "AVISO";
const colorDe = (s) => !s.activo ? GRIS : s.estado === "alerta" ? ROJO : s.estado === "aviso" ? AMBAR : s.estado === "ok" ? VERDE : GRIS;

const reducido = matchMedia("(prefers-reduced-motion: reduce)").matches;
let canvas = null, g = null, W = 0, H = 0, cx = 0, cy = 0, R = 0, fondo = null;
let corriendo = false, rafId = 0, temporizador = 0;
let sitios = [], codigo = [], repos = [], bases = [], sensores = [], incidentes = [];
let resumen = { sistemas: 0, enLinea: 0, alerta: false, app: null };
let agentes = estadoAgentes(), posAgentes = [], fichaAbierta = null, BANDA = 0;
const reloj = () => performance.now() / 1000;

// ---------------- Rayos ----------------
const MAX_RAYOS = 14;
let RAYOS = [], IMPACTOS = [], proximoRayo = 0;

/** Línea quebrada tipo relámpago entre dos puntos (subdivisión con desvío). */
function quebrar(x1, y1, x2, y2, amplitud, niveles = 5) {
  let pts = [[x1, y1], [x2, y2]], amp = amplitud;
  for (let n = 0; n < niveles; n++) {
    const sig = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      const dx = bx - ax, dy = by - ay, largo = Math.hypot(dx, dy) || 1, d = (Math.random() - .5) * amp;
      sig.push([(ax + bx) / 2 - dy / largo * d, (ay + by) / 2 + dx / largo * d], pts[i]);
    }
    pts = sig; amp *= .55;
  }
  return pts;
}

/**
 * Nace un rayo desde el borde del núcleo.
 *   destino: {x, y} fijo (una app) o null (un punto al azar de una órbita)
 */
function nuevoRayo(t, color, destino = null, fuerte = false) {
  if (RAYOS.length >= MAX_RAYOS) return;
  const an = destino ? Math.atan2(destino.y - cy, destino.x - cx) : Math.random() * Math.PI * 2;
  const largo = destino ? null : R * ORBITAS[Math.random() < .5 ? 0 : 1] * (.95 + Math.random() * .3);
  RAYOS.push({
    t0: t, dur: fuerte ? .45 : .28 + Math.random() * .25, color, fuerte, an, largo, destino,
    rama: Math.random() < .6, forma: null, cuadro: -1,
  });
}

function trazar(pts, color, alfa, ancho) {
  g.strokeStyle = rgba(color, alfa); g.lineWidth = ancho;
  g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
}

function dibujarRayos(t) {
  RAYOS = RAYOS.filter((r) => t <= r.t0 + r.dur);
  IMPACTOS = IMPACTOS.filter((m) => t <= m.t0 + .6);
  if (!RAYOS.length && !IMPACTOS.length) return;
  const cuadro = Math.floor(t * 28); // la forma cambia ~28 veces por segundo: chisporrotea
  g.save(); g.globalCompositeOperation = "lighter"; g.lineCap = "round"; g.lineJoin = "round";
  for (const r of RAYOS) {
    const k = (t - r.t0) / r.dur;
    const a = Math.sin(Math.PI * Math.min(1, k * 1.7)) * (1 - k * .3) * (.7 + .3 * Math.sin(t * 80 + r.an * 50));
    if (a <= .02) continue;
    const x1 = cx + Math.cos(r.an) * R * .3, y1 = cy + Math.sin(r.an) * R * .3;
    const x2 = r.destino ? r.destino.x : cx + Math.cos(r.an) * r.largo, y2 = r.destino ? r.destino.y : cy + Math.sin(r.an) * r.largo;
    if (r.cuadro !== cuadro) {
      r.cuadro = cuadro;
      const largo = Math.hypot(x2 - x1, y2 - y1);
      r.forma = quebrar(x1, y1, x2, y2, largo * .22);
      if (r.rama) {
        const [bx, by] = r.forma[Math.floor(r.forma.length * (.35 + Math.random() * .3))];
        const ab = r.an + (Math.random() < .5 ? -1 : 1) * (.5 + Math.random() * .5), lb = largo * (.2 + Math.random() * .2);
        r.ramaForma = quebrar(bx, by, bx + Math.cos(ab) * lb, by + Math.sin(ab) * lb, lb * .3, 4);
      }
    }
    const ancho = r.fuerte ? 1.4 : 1;
    trazar(r.forma, r.color, a * .22, 12 * ancho);  // halo
    trazar(r.forma, r.color, a * .85, 3.2 * ancho); // cuerpo
    trazar(r.forma, BLANCO, a, 1.3 * ancho);        // núcleo blanco
    if (r.rama && r.ramaForma) { trazar(r.ramaForma, r.color, a * .6, 2.2); trazar(r.ramaForma, BLANCO, a * .7, .8); }
    brillo(x2, y2, r.fuerte ? 22 : 12, r.color, a * .7);
  }
  // Onda de impacto sobre la app tocada
  for (const m of IMPACTOS) {
    const k = (t - m.t0) / .6;
    if (k < 0) continue;
    g.strokeStyle = rgba(m.color, .8 * (1 - k)); g.lineWidth = 2 * (1 - k) + .5;
    g.beginPath(); g.arc(m.x, m.y, 14 + k * 30, 0, 7); g.stroke();
  }
  g.restore();
}

/** Escudo hexagonal alrededor del núcleo: dos hexágonos que giran al revés. */
function escudo(t, alerta) {
  for (const [radio, giro, color, alfa] of [[R * .215, t * .25, alerta ? ROJO : ORO, .55], [R * .24, -t * .18, CIAN2, .35]]) {
    g.strokeStyle = rgba(color, alfa); g.lineWidth = 1.3;
    for (let i = 0; i < 6; i++) {
      // cada lado con un corte en el medio: aspecto de placa técnica
      const a0 = giro + i * Math.PI / 3, a1 = a0 + Math.PI / 3;
      const p0 = [cx + Math.cos(a0) * radio, cy + Math.sin(a0) * radio], p1 = [cx + Math.cos(a1) * radio, cy + Math.sin(a1) * radio];
      const m1 = [p0[0] + (p1[0] - p0[0]) * .42, p0[1] + (p1[1] - p0[1]) * .42], m2 = [p0[0] + (p1[0] - p0[0]) * .58, p0[1] + (p1[1] - p0[1]) * .58];
      g.beginPath(); g.moveTo(...p0); g.lineTo(...m1); g.moveTo(...m2); g.lineTo(...p1); g.stroke();
      g.fillStyle = rgba(color, alfa + .2); g.beginPath(); g.arc(p0[0], p0[1], 1.6, 0, 7); g.fill();
    }
  }
}

/** Partículas de datos que corren por las órbitas dejando estela. */
function particulas(t) {
  ORBITAS.forEach((o, i) => {
    const r = R * o, n = 4 + i;
    for (let k = 0; k < n; k++) {
      const v = (i % 2 ? -1 : 1) * (.35 + i * .08);
      const an = k / n * Math.PI * 2 + t * v + i;
      const color = k % 3 === 0 ? ORO : CIAN2;
      const estela = .22 * Math.sign(v);
      const gr = g.createLinearGradient(cx + Math.cos(an - estela) * r, cy + Math.sin(an - estela) * r, cx + Math.cos(an) * r, cy + Math.sin(an) * r);
      gr.addColorStop(0, rgba(color, 0)); gr.addColorStop(1, rgba(color, .8));
      g.strokeStyle = gr; g.lineWidth = 1.8;
      g.beginPath(); g.arc(cx, cy, r, v > 0 ? an - estela : an, v > 0 ? an : an - estela); g.stroke();
      g.fillStyle = rgba(BLANCO, .9); g.beginPath(); g.arc(cx + Math.cos(an) * r, cy + Math.sin(an) * r, 1.4, 0, 7); g.fill();
    }
  });
}

// ---------------- Datos ----------------
/**
 * Resumen para el planeta (Fase 9A): la misma cuenta que los chips.
 * alerta = algún chip en rojo (ALERTAS, CÓDIGO o BASES).
 * app = el nombre de lo primero que está en rojo (se muestra con textContent).
 */
export function resumir(sitiosV, codigoV, basesV, sensoresV) {
  const activos = sitiosV.filter((s) => s.activo);
  const nombreDe = (id) => sitiosV.find((s) => s.id === id)?.nombre ?? null;
  const app = activos.find((s) => s.estado === "alerta")?.nombre
    ?? codigoV.find((c) => c.estado === "alerta")?.repo?.split("/").pop()
    ?? [...basesV, ...sensoresV].filter((b) => b.estado === "alerta").map((b) => nombreDe(b.sitio_id)).find(Boolean)
    ?? null;
  const alerta = activos.some((s) => s.estado === "alerta") || codigoV.some((c) => c.estado === "alerta")
    || basesV.some((b) => b.estado === "alerta") || sensoresV.some((x) => x.estado === "alerta");
  return { sistemas: activos.length, enLinea: activos.filter((s) => s.estado === "ok").length, alerta, app: alerta ? app : null };
}

/** Lee el estado del Guardián sin abrir la pestaña (para el planeta del Chat). */
export async function resumenVigia() {
  const [s, c, b, x] = await Promise.all([
    api.listarSitiosVigilados(),
    api.listarCodigoVigilado().catch(() => []),
    api.listarBasesVigiladas().catch(() => []),
    api.listarSensores().catch(() => []),
  ]);
  return resumir(s, c, b, x);
}

async function cargar() {
  let nuevos;
  try {
    nuevos = await api.listarSitiosVigilados();
  } catch (e) {
    consola([["r", `✗ ${e.message}`]]);
    return;
  }
  // El vigía del código es un extra: si falla, el Guardián se ve igual
  try { codigo = await api.listarCodigoVigilado(); } catch { codigo = []; }
  // El vigía de las bases también es un extra
  try { bases = await api.listarBasesVigiladas(); } catch { bases = []; }
  try { sensores = await api.listarSensores(); } catch { sensores = []; }
  try { incidentes = await api.listarIncidentes(); } catch { incidentes = []; }
  for (const s of nuevos) {
    s._codigo = s.repo ? repoDeApp(s.repo) : null;
    s._base = bases.find((b) => b.sitio_id === s.id) ?? null;
    s._sensor = sensores.find((x) => x.sitio_id === s.id) ?? null;
  }
  // Repositorios revisados que no son de ninguna app cargada: también van al radar, en su propia órbita
  const deApps = new Set(nuevos.map((s) => s._codigo).filter(Boolean));
  repos = codigo.filter((c) => !deApps.has(c))
    .map((c, k, todos) => ({ c, nombre: c.repo.split("/").pop(), _a: (k / todos.length) * Math.PI * 2 + Math.PI / 7 }));
  // Se reemplaza recién ahora y tablero() las ubica en el mismo paso: el dibujo nunca ve apps sin órbita
  sitios = nuevos;
  resumen = resumir(sitios, codigo, bases, sensores);
  planeta.actualizar(resumen);
  tablero();
  lista();
  listaCodigo();
  listaBases();
  panelIncidentes();
  agentes = estadoAgentes(sitios, incidentes);
  if (fichaAbierta) fichaAgente(fichaAbierta);
}

/** Ubica cada app en una órbita, repartidas para que no se encimen. */
function ubicar() {
  const porOrbita = [[], [], []];
  sitios.forEach((s, i) => porOrbita[i % 3].push(s));
  porOrbita.forEach((grupo, o) =>
    grupo.forEach((s, k) => { s._o = o; s._a = ((k + o / 3) / grupo.length) * Math.PI * 2 - Math.PI / 2; })
  );
}

function tablero() {
  ubicar();
  const activos = sitios.filter((s) => s.activo);
  const n = (f) => activos.filter(f).length;
  const chip = (texto, valor, clase = "") => {
    const c = el("span", "chip " + clase, texto + " ");
    c.append(el("b", "", String(valor)));
    return c;
  };
  const chips = [chip("SISTEMAS", activos.length), chip("EN LÍNEA", n((s) => s.estado === "ok"), "verde")];
  const avisos = n((s) => s.estado === "aviso"), alertas = n((s) => s.estado === "alerta");
  if (avisos) chips.push(chip("AVISOS", avisos, "ambar"));
  if (alertas) chips.push(chip("ALERTAS", alertas, "rojo"));
  const codAlertas = codigo.filter((c) => c.estado === "alerta").length, codAvisos = codigo.filter((c) => c.estado === "aviso").length;
  if (codAlertas) chips.push(chip("CÓDIGO", codAlertas, "rojo"));
  else if (codAvisos) chips.push(chip("CÓDIGO", codAvisos, "ambar"));
  const basAlertas = bases.filter((b) => b.estado === "alerta").length + sensores.filter((x) => x.estado === "alerta").length;
  const basAvisos = bases.filter((b) => b.estado === "aviso").length + sensores.filter((x) => x.estado === "aviso").length;
  if (basAlertas) chips.push(chip("BASES", basAlertas, "rojo"));
  else if (basAvisos) chips.push(chip("BASES", basAvisos, "ambar"));
  $("gdChips").replaceChildren(...chips);

  const lineas = [];
  if (!sitios.length) {
    lineas.push(["", "> guardián en línea · todavía no hay apps cargadas"]);
    lineas.push(["a", "> toque «＋ APPS» para sumar la primera"]);
  } else {
    lineas.push(["", `> guardián en línea · ${activos.length} ${activos.length === 1 ? "sistema" : "sistemas"} bajo vigilancia`]);
    const ultima = activos.map((s) => s.ultima_revision).filter(Boolean).sort().at(-1);
    if (ultima) {
      const min = Math.max(0, Math.round((Date.now() - new Date(ultima).getTime()) / 60e3));
      lineas[0] = ["", `> último barrido ${min ? `hace ${min} min` : "recién"} · ${activos.length} ${activos.length === 1 ? "sistema" : "sistemas"}`];
    }
    const esperando = n((s) => !s.estado);
    if (esperando) lineas.push(["a", `△ ${esperando} esperando el primer barrido (cada 15 min, o toque «⟳ REVISAR»)`]);
    for (const s of activos.filter((x) => x.estado === "alerta").concat(activos.filter((x) => x.estado === "aviso")).slice(0, 3)) {
      lineas.push([s.estado === "alerta" ? "r" : "a", `${s.estado === "alerta" ? "⚠" : "△"} ${s.nombre}: ${s.detalle ?? "revisar"}`]);
    }
    for (const c of codigo.filter((x) => x.estado === "alerta").slice(0, 2)) lineas.push(["r", `⚠ código · ${c.repo}: ${c.detalle ?? "revisar"}`]);
    for (const s of sitios.filter((x) => x._base?.estado === "alerta").slice(0, 2)) lineas.push(["r", `⚠ base · ${s.nombre}: ${s._base.detalle ?? "revisar"}`]);
    for (const s of sitios.filter((x) => x._sensor?.estado === "alerta").slice(0, 2)) lineas.push(["r", `⚠ sensor · ${s.nombre}: ${s._sensor.detalle ?? "revisar"}`]);
    if (activos.length && !esperando && !alertas && !avisos) lineas.push(["v", `✓ ${activos.length === 1 ? "en línea" : `los ${activos.length} en línea`} · sin cambios inesperados`]);
  }
  consola(lineas);
  tarjetaAlerta(activos);
}

/** Tarjeta sobre el radar con el problema más grave (como en la maqueta). */
function tarjetaAlerta(activos) {
  const s = activos.find((x) => x.estado === "alerta") ?? activos.find((x) => x.problema === "cambio");
  const caja = $("gdAlerta");
  caja.hidden = !s;
  if (!s) return;
  const roja = s.estado === "alerta";
  caja.className = "gd-alerta " + (roja ? "roja" : "ambar");
  // Cuándo apareció el problema; si la base todavía no lo tiene, el último barrido
  const desde = s.problema_desde ?? s.ultima_revision;
  const hora = desde ? new Date(desde).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }) : "";
  const hijos = [
    el("b", "", `${roja ? "⚠ ALERTA" : "△ REVISAR"} · ${s.nombre.toUpperCase()}`),
    el("div", "", s.detalle ?? ""),
    el("div", "gd-alerta-pie", `Detectado ${hora}${roja ? " · aviso por Telegram" : ""}`),
  ];
  if (["cambio", "scripts"].includes(s.problema)) hijos.push(botonAprobar(s, "gd-alerta-boton"));
  caja.replaceChildren(...hijos);
}

function botonAprobar(s, clases) {
  const b = el("button", clases, "✓ Aprobar esta versión");
  b.setAttribute("aria-label", `Aprobar la versión actual de ${s.nombre}`);
  b.onclick = async () => {
    const extra = s.problema === "scripts" ? "\n\nOJO: carga un script de un sitio nuevo. Apruebe solo si lo agregó usted." : "";
    if (!confirm(`¿Tomar la versión actual de "${s.nombre}" como la buena?${extra}`)) return;
    b.disabled = true;
    try { await api.aprobarSitioVigilado(s.id); await cargar(); } catch (e) { consola([["r", `✗ ${e.message}`]]); b.disabled = false; }
  };
  return b;
}

// ---------------- Incidentes del Analista (Fase 7) ----------------
const MEDIDA_BOTON = { cerrar_sesiones: "⏻ Cerrar sesiones", aprobar_version: "✓ Aprobar versión", silenciar_app: "🔕 Silenciar 24 h" };

function panelIncidentes() {
  const caja = $("gdIncidentes");
  caja.hidden = !incidentes.length || !$("gdAdmin").hidden;
  if (!incidentes.length) { $("gdIncLista").hidden = true; return; }
  const peor = incidentes[0].gravedad;
  caja.classList.toggle("leve", peor < 70);
  const abierta = !$("gdIncLista").hidden;
  $("gdIncBoton").textContent = `🧠 ANALISTA · ${incidentes.length} ${incidentes.length === 1 ? "INCIDENTE" : "INCIDENTES"} · ${peor}/100 ${abierta ? "▾" : "▸"}`;
  $("gdIncLista").replaceChildren(...incidentes.map(filaIncidente));
}

function filaIncidente(i) {
  const d = el("div", "gd-inc");
  d.append(el("b", "", `${i.nombre.toUpperCase()} · ${i.gravedad}/100`), el("div", "", i.explicacion ?? ""));
  if (i.pasos?.length) {
    const ol = el("ol");
    for (const p of i.pasos) ol.append(el("li", "", p));
    d.append(ol);
  }
  const botones = el("div", "gd-inc-botones");
  for (const m of i.medidas ?? []) {
    if (!MEDIDA_BOTON[m]) continue;
    const b = el("button", "", MEDIDA_BOTON[m]);
    b.setAttribute("aria-label", `${MEDIDA_BOTON[m]} · ${i.nombre}`);
    b.onclick = async () => {
      b.disabled = true;
      try {
        const { accion } = await api.proponerMedida(i.id, m);
        // La tarjeta Confirmar se muestra en el Chat (con la huella en el celular)
        window.dispatchEvent(new CustomEvent("jarvis:tarjeta", { detail: accion }));
      } catch (e) { consola([["r", `✗ ${e.message}`]]); } finally { b.disabled = false; }
    };
    botones.append(b);
  }
  const descartar = el("button", "", "Descartar");
  descartar.setAttribute("aria-label", `Descartar el incidente de ${i.nombre}`);
  descartar.onclick = async () => {
    if (!confirm(`¿Dar por visto el incidente de "${i.nombre}"? Vuelve solo si empeora.`)) return;
    descartar.disabled = true;
    try { await api.descartarIncidente(i.id); await cargar(); } catch (e) { consola([["r", `✗ ${e.message}`]]); descartar.disabled = false; }
  };
  botones.append(descartar);
  const desde = new Date(i.creado).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  d.append(botones, el("div", "gd-inc-pie", `Desde ${desde}${i.explicada_con_ia ? " · explicado con IA" : ""}`));
  return d;
}
$("gdIncBoton").onclick = () => {
  const l = $("gdIncLista");
  l.hidden = !l.hidden;
  $("gdIncBoton").setAttribute("aria-expanded", String(!l.hidden));
  panelIncidentes();
};

function consola(lineas) {
  $("consolaGuardian").replaceChildren(...lineas.map(([clase, texto]) => el("div", clase, texto)));
}

// ---------------- Dibujo ----------------
function brillo(x, y, r, c, a) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, rgba(c, a)); gr.addColorStop(1, rgba(c, 0));
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
}
function arco(r, a0, a1, c, a, ancho) {
  g.strokeStyle = rgba(c, a); g.lineWidth = ancho; g.beginPath(); g.arc(cx, cy, r, a0, a1); g.stroke();
}

/** Grilla hexagonal del fondo: se dibuja una vez por tamaño. */
function crearFondo(dpr) {
  fondo = document.createElement("canvas");
  fondo.width = canvas.width; fondo.height = canvas.height;
  const f = fondo.getContext("2d");
  f.scale(dpr, dpr);
  const s = 26, h = s * Math.sqrt(3);
  f.strokeStyle = rgba(CIAN, .05); f.lineWidth = 1;
  for (let y = -h; y < H + h; y += h) {
    for (let x = -s * 3, i = 0; x < W + s * 3; x += s * 1.5, i++) {
      const yy = y + (i % 2 ? h / 2 : 0);
      f.beginPath();
      for (let k = 0; k < 6; k++) { const an = Math.PI / 3 * k; f.lineTo(x + s * .55 * Math.cos(an), yy + s * .55 * Math.sin(an)); }
      f.closePath(); f.stroke();
    }
  }
}

function dibujar() {
  const t = reducido ? 0 : reloj();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, canvas.width, canvas.height);
  if (fondo) g.drawImage(fondo, 0, 0);
  const dpr = canvas.width / W;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Órbitas con marcas
  ORBITAS.forEach((o, i) => {
    const r = R * o;
    g.setLineDash(i === 1 ? [2, 6] : []); arco(r, 0, 7, CIAN, .16, 1); g.setLineDash([]);
    for (let k = 0; k < 72; k++) {
      const an = k / 72 * Math.PI * 2 + t * VELOCIDAD[i] * .5, l = k % 6 ? 3 : 7;
      g.strokeStyle = rgba(CIAN, k % 6 ? .12 : .3); g.lineWidth = 1;
      g.beginPath(); g.moveTo(cx + Math.cos(an) * r, cy + Math.sin(an) * r); g.lineTo(cx + Math.cos(an) * (r + l), cy + Math.sin(an) * (r + l)); g.stroke();
    }
  });

  // Barrido de radar
  const barrido = (t * .9) % (Math.PI * 2);
  if (!reducido) {
    for (let k = 0; k < 40; k++) {
      const a0 = barrido - k * .02;
      g.strokeStyle = rgba(CIAN, .22 * (1 - k / 40)); g.lineWidth = 2;
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a0) * R * 1.02, cy + Math.sin(a0) * R * 1.02); g.stroke();
    }
    g.strokeStyle = rgba(CIAN2, .85); g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(barrido) * R * 1.02, cy + Math.sin(barrido) * R * 1.02); g.stroke();
  }

  if (!reducido) particulas(t);

  // Posición de cada app
  const pos = sitios.map((s) => {
    const an = s._a + t * VELOCIDAD[s._o], r = R * ORBITAS[s._o];
    return { s, an, x: cx + Math.cos(an) * r, y: cy + Math.sin(an) * r, c: colorDe(s) };
  });

  // Haces de escaneo del núcleo a cada app
  pos.forEach((p, i) => {
    const calma = !p.s.estado || p.s.estado === "ok" || !p.s.activo;
    g.strokeStyle = rgba(p.c, calma ? .16 : .55); g.lineWidth = calma ? 1 : 1.6; g.setLineDash(calma ? [3, 7] : []);
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(p.x, p.y); g.stroke(); g.setLineDash([]);
    if (p.s.activo && !reducido) {
      const f = (t * .55 + i * .17) % 1;
      brillo(cx + (p.x - cx) * f, cy + (p.y - cy) * f, calma ? 5 : 8, p.c, .9);
    }
  });

  hacesAgentes(t, pos);

  // Núcleo J.A.R.V.I.S.
  const alerta = resumen.alerta;
  const enEspera = sitios.length > 0 && sitios.every((s) => !s.estado);
  brillo(cx, cy, R * .42, alerta ? ROJO : CIAN, .22);
  arco(R * .30, t * .7, t * .7 + 4.4, CIAN2, .75, 2.2);
  arco(R * .26, -t * 1.1, -t * 1.1 + 2.2, ORO, .6, 1.6);
  arco(R * .26, -t * 1.1 + 3.2, -t * 1.1 + 4.6, CIAN2, .5, 1.6);
  arco(R * .34, -t * .3, -t * .3 + 1.2, ROJO, alerta ? .8 : .35, 1);
  for (let k = 0; k < 6; k++) {
    const an = k / 6 * Math.PI * 2 + t * .4;
    g.fillStyle = rgba(CIAN2, .55); g.beginPath(); g.arc(cx + Math.cos(an) * R * .38, cy + Math.sin(an) * R * .38, 1.8, 0, 7); g.fill();
  }
  escudo(t, alerta);
  if (!reducido) {
    // Rayos de ambiente: azules y dorados; rojos si hay una alerta
    if (t >= proximoRayo) {
      const z = Math.random();
      const color = alerta && z < .4 ? ROJO_RAYO : z < .4 ? ORO2 : ELECTRICO;
      // A veces sale una ráfaga de tres, en abanico
      const n = Math.random() < .2 ? 3 : 1;
      for (let i = 0; i < n; i++) nuevoRayo(t + i * .04, color);
      proximoRayo = t - Math.log(1 - Math.random()) / (alerta ? 7 : 4.5);
    }
    dibujarRayos(t);
  }
  // Fase 9A: el planeta holográfico en el núcleo (si el equipo no puede, queda el núcleo de siempre)
  const rPlaneta = R * .30;
  const conPlaneta = planeta.dibujarNucleo(g, cx, cy, rPlaneta);
  if (canvas.dataset.nucleo !== (conPlaneta ? "planeta" : "clasico")) canvas.dataset.nucleo = conPlaneta ? "planeta" : "clasico";
  g.textAlign = "center"; g.textBaseline = "middle";
  if (!conPlaneta) {
    brillo(cx, cy, R * .17, BLANCO, .55);
    g.fillStyle = rgba(BLANCO, .95); g.font = `600 ${Math.max(11, Math.round(R * .07))}px ${MONO}`;
    g.fillText("J.A.R.V.I.S.", cx, cy - R * .01);
  }
  g.fillStyle = rgba(alerta ? ROJO : CIAN2, .9); g.font = `${conPlaneta ? "600 " : ""}${Math.max(9, Math.round(R * .045))}px ${MONO}`;
  g.fillText(alerta ? "MODO DEFENSA" : !sitios.length ? "SIN SISTEMAS" : enEspera ? "EN ESPERA" : "VIGILANDO",
    cx, conPlaneta ? cy + rPlaneta + Math.max(10, R * .05) : cy + R * .09);

  // Nodos de las apps
  pos.forEach((p) => {
    const d = Math.abs(((p.an - barrido) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
    const ping = reducido || !p.s.activo ? 0 : Math.max(0, 1 - d / .35); // destello justo cuando pasa el radar
    // Cuando el radar la alcanza, Jarvis le manda una descarga (una por vuelta)
    if (ping > .9 && t - (p.s._descarga ?? -99) > 2) {
      p.s._descarga = t;
      const color = p.s.estado === "alerta" ? ROJO_RAYO : p.s._o === 1 ? ORO2 : ELECTRICO;
      nuevoRayo(t, color, p, true);
      IMPACTOS.push({ t0: t + .08, x: p.x, y: p.y, color });
    }
    if (p.s.activo && p.s.estado === "alerta" && !reducido) {
      const pul = (t * 1.4) % 1;
      g.strokeStyle = rgba(ROJO, .8 * (1 - pul)); g.lineWidth = 2; g.beginPath(); g.arc(p.x, p.y, 14 + pul * 34, 0, 7); g.stroke();
    }
    brillo(p.x, p.y, 30, p.c, .14 + ping * .35);
    g.beginPath();
    for (let i = 0; i < 6; i++) { const an = Math.PI / 3 * i + Math.PI / 6; g.lineTo(p.x + 13 * Math.cos(an), p.y + 13 * Math.sin(an)); }
    g.closePath(); g.fillStyle = "rgba(2,6,23,.88)"; g.fill();
    g.strokeStyle = rgba(p.c, p.s.activo ? .95 : .5); g.lineWidth = 1.6; g.stroke();
    g.fillStyle = rgba(p.c, p.s.activo ? 1 : .5); g.beginPath(); g.arc(p.x, p.y, 3.6, 0, 7); g.fill();
    // Vigía del código: punto en la esquina del nodo (rojo, ámbar o verde)
    const cod = p.s._codigo;
    if (cod && cod.estado !== "sin_datos") {
      const cc = cod.estado === "alerta" ? ROJO : cod.estado === "aviso" ? AMBAR : VERDE;
      g.beginPath(); g.arc(p.x + 11, p.y - 11, 3.4, 0, 7); g.fillStyle = rgba(cc, .95); g.fill();
      g.strokeStyle = "rgba(2,6,23,.9)"; g.lineWidth = 1.2; g.stroke();
    }

    const arriba = p.y < cy, ly = p.y + (arriba ? -24 : 26);
    const nombre = p.s.nombre.toUpperCase();
    g.font = `600 10.5px ${MONO}`; g.fillStyle = rgba(p.s.estado && p.s.estado !== "ok" ? p.c : BLANCO, p.s.activo ? .95 : .55);
    g.fillText(nombre.length > 16 ? nombre.slice(0, 15) + "…" : nombre, p.x, ly);
    const sub = !p.s.activo ? "EN PAUSA"
      : p.s.estado === "alerta" ? "⚠ ALERTA"
      : p.s.estado === "aviso" ? rotuloAviso(p.s)
      : p.s.estado === "ok" ? `EN LÍNEA · ${p.s.ms ?? "?"} ms`
      : "ESPERANDO BARRIDO";
    g.font = `9px ${MONO}`; g.fillStyle = rgba(p.s.estado && p.s.estado !== "ok" ? p.c : p.s.estado === "ok" ? CIAN2 : GRIS, .85);
    g.fillText(sub, p.x, ly + (arriba ? -12 : 12));
  });

  dibujarRepos(t);
  dibujarAgentes(t, pos);
}

// ---------------- Agentes (Vigía, Analista, Respuesta) ----------------
/** En el celular, fila arriba del radar; en pantallas anchas, columna a la izquierda. */
function ubicarAgentes() {
  if (BANDA) {
    const sep = Math.min(W * .3, 125);
    posAgentes = agentes.map((a, i) => ({ a, x: cx + (i - 1) * sep, y: i === 1 ? 30 : 38 }));
  } else {
    posAgentes = agentes.map((a, i) => ({ a, x: Math.max(52, cx - R * 1.45), y: cy + (i - 1) * 84 }));
  }
}
const appDe = (pos, id) => (id == null ? null : pos.find((p) => p.s.id === id) ?? null);
function hacesAgentes(t, pos) {
  ubicarAgentes();
  const quieto = reducido, nucleo = { x: cx, y: cy - R * .3 };
  for (const i of incidentes) { const p = appDe(pos, i.sitio_id); if (p) marcaIncidente(g, p.x, p.y, t); }
  for (const { a, x, y } of posAgentes) {
    const destino = appDe(pos, a.sitio) ?? nucleo, sale = BANDA ? { x, y: y + 15 } : { x: x + 15, y };
    const curva = a.id === "vigia" ? -30 : a.id === "analista" ? -50 : 40;
    haz(g, sale.x, sale.y, destino.x, destino.y, a.c, t, {
      punteado: a.id === "respuesta", vel: a.id === "respuesta" ? .35 : .5, curva,
      alfa: a.act > .3 ? .45 : .14, quieto: quieto || a.act <= .3,
    });
  }
}
function dibujarAgentes(t) {
  if (BANDA) rotulo(g, "AGENTES", cx, 8, 8.5, "221,214,254", .6, 700, 4);
  for (const { a, x, y } of posAgentes) {
    emblema(g, x, y, 14, a, t, fichaAbierta === a.id ? 1 : a.act);
    rotulo(g, a.nombre, x, y + 27, 9.5, "224,247,255", .95, 700, 2.2);
    rotulo(g, a.est, x, y + 39, 7.5, a.c2, .85, 500, 1);
  }
}
function fichaAgente(id) {
  const a = agentes.find((x) => x.id === id), caja = $("gdAgente");
  if (!a) return;
  fichaAbierta = id;
  caja.style.setProperty("--c", a.c);
  const cab = el("div", "gd-agente-cab");
  const ico = document.createElement("canvas");
  const dpr = Math.min(devicePixelRatio || 1, 3);
  ico.width = ico.height = 34 * dpr; ico.style.width = ico.style.height = "34px"; ico.setAttribute("aria-hidden", "true");
  const gi = ico.getContext("2d"); gi.scale(dpr, dpr); emblema(gi, 17, 17, 11, a, 0, 1);
  const tit = el("div", "flex-1 min-w-0");
  tit.append(el("b", "", a.nombre), el("div", "gd-agente-que", a.que));
  const cerrarF = el("button", "gd-agente-x", "✕");
  cerrarF.setAttribute("aria-label", "Cerrar la ficha");
  cerrarF.onclick = () => { caja.hidden = true; fichaAbierta = null; };
  cab.append(ico, tit, cerrarF);
  const cuerpo = el("ul", "gd-agente-datos");
  for (const l of a.ficha) cuerpo.append(el("li", "", l));
  caja.replaceChildren(cab, cuerpo);
  if (a.id !== "vigia" && incidentes.length) {
    const ver = el("button", "gd-agente-ver", "VER INCIDENTES ›");
    ver.onclick = () => {
      caja.hidden = true; fichaAbierta = null;
      if ($("gdIncLista").hidden) $("gdIncBoton").click();
      $("gdIncidentes").scrollIntoView({ block: "nearest", behavior: "smooth" });
    };
    caja.append(ver);
  }
  caja.hidden = false;
}
function tocarLienzo(ev) {
  const r = canvas.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
  const p = posAgentes.find((q) => Math.hypot(q.x - x, q.y - y) < 28);
  if (p) fichaAgente(p.a.id);
  else if (fichaAbierta) { $("gdAgente").hidden = true; fichaAbierta = null; }
}

/** Repositorios sin app (Fase 6B): rombos chicos en una órbita intermedia, con el estado del código. */
const ORBITA_REPOS = .62, VELOCIDAD_REPOS = .028;
function dibujarRepos(t) {
  if (!repos.length) return;
  const r = R * ORBITA_REPOS;
  arco(r, 0, Math.PI * 2, CIAN, .07, 1);
  for (const q of repos) {
    const an = q._a + t * VELOCIDAD_REPOS, x = cx + Math.cos(an) * r, y = cy + Math.sin(an) * r;
    const e = q.c.estado;
    const col = e === "alerta" ? ROJO : e === "aviso" ? AMBAR : e === "ok" ? VERDE : GRIS;
    if (e === "alerta" && !reducido) {
      const pul = (t * 1.2) % 1;
      g.strokeStyle = rgba(ROJO, .7 * (1 - pul)); g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, 8 + pul * 22, 0, 7); g.stroke();
    }
    brillo(x, y, 16, col, e === "ok" ? .12 : .3);
    g.beginPath(); g.moveTo(x, y - 7); g.lineTo(x + 7, y); g.lineTo(x, y + 7); g.lineTo(x - 7, y); g.closePath();
    g.fillStyle = "rgba(2,6,23,.9)"; g.fill();
    g.strokeStyle = rgba(col, .9); g.lineWidth = 1.3; g.stroke();
    g.fillStyle = rgba(col, .95); g.beginPath(); g.arc(x, y, 2.2, 0, 7); g.fill();
    const arriba = y < cy, ly = y + (arriba ? -13 : 17);
    const nombre = q.nombre.toUpperCase();
    g.font = `500 8.5px ${MONO}`; g.fillStyle = rgba(e === "ok" ? CIAN2 : col, e === "ok" ? .7 : .95);
    g.fillText(nombre.length > 14 ? nombre.slice(0, 13) + "…" : nombre, x, ly);
    if (e === "alerta" || e === "aviso") {
      g.font = `8px ${MONO}`; g.fillStyle = rgba(col, .9);
      g.fillText(resumenCorto(q.c), x, ly + (arriba ? -10 : 10));
    }
  }
}

/** "1 CLAVE", "7 LIBRERÍAS", "2 CÓDIGO" para el rótulo del rombo. */
function resumenCorto(c) {
  if (c.claves) return `${c.claves} ${c.claves === 1 ? "CLAVE" : "CLAVES"}`;
  const libs = c.libs_criticas + c.libs_altas + c.libs_otras;
  if (libs) return `${libs} ${libs === 1 ? "LIBRERÍA" : "LIBRERÍAS"}`;
  const cod = c.codigo_graves + c.codigo_otros;
  return cod ? `${cod} EN CÓDIGO` : "REVISAR";
}

function bucle() {
  if (!corriendo) return;
  if (!document.hidden) dibujar();
  // Con movimiento reducido: una imagen fija que se refresca de vez en cuando
  rafId = reducido ? setTimeout(() => requestAnimationFrame(bucle), 1000) : requestAnimationFrame(bucle);
}

function ajustarTamano() {
  const caja = canvas.parentElement.getBoundingClientRect();
  W = Math.max(1, caja.width); H = Math.max(1, caja.height);
  const dpr = Math.min(devicePixelRatio || 1, 3);
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  const vertical = H > W;
  // En el celular se reserva una franja arriba para los agentes
  BANDA = vertical ? 84 : 0;
  cx = W / 2; cy = (H + BANDA) / 2;
  // Las etiquetas necesitan ~40 px fuera de la órbita mayor
  R = Math.max(40, Math.min(vertical ? W * .44 : W * .40, (H - 90 - BANDA) * .5));
  crearFondo(dpr);
}

// ---------------- Lista para cargar apps ----------------
function lista() {
  const cont = $("gdLista");
  if (!sitios.length) {
    cont.replaceChildren(el("p", "text-xs text-cyan-700", "Todavía no cargó ninguna app."));
    return;
  }
  cont.replaceChildren(...sitios.map((s) => {
    const fila = el("div", "flex items-center gap-2 border border-cyan-900 rounded px-2 py-1.5 text-xs");
    const texto = el("div", "flex-1 min-w-0");
    const estado = !s.activo ? "en pausa" : !s.estado ? "esperando barrido" : s.estado === "ok" ? `en línea · ${s.ms ?? "?"} ms` : s.detalle ?? s.estado;
    const claseEstado = !s.activo || !s.estado ? "text-slate-500" : s.estado === "ok" ? "text-green-300" : s.estado === "alerta" ? "text-red-300" : "text-amber-200";
    texto.append(
      el("div", "text-cyan-100 truncate", `${s.nombre} · ${CATEGORIA[s.categoria] ?? "OTRA"}`),
      el("div", "text-cyan-700 truncate", s.url + (s.repo ? ` · ${s.repo}` : "")),
      el("div", "truncate " + claseEstado, estado),
    );
    if (s._codigo) texto.append(el("div", "truncate " + claseCodigo(s._codigo), "código: " + textoCodigo(s._codigo)));
    if (s._base) texto.append(el("div", "truncate " + claseCodigo(s._base), "base: " + textoBase(s._base)));
    if (s._sensor) texto.append(el("div", "truncate " + claseSensor(s._sensor), "sensor: " + (s._sensor.detalle ?? s._sensor.estado)));
    if (s._base?.motor === "supabase") texto.append(botonSensor(s));
    if (s.registro_abierto) texto.append(el("div", "text-cyan-700", "registro abierto"));
    if (s.activo && ["cambio", "scripts"].includes(s.problema)) texto.append(botonAprobar(s, "mt-1 border border-amber-700 rounded px-2 py-0.5 text-amber-200"));
    const editar = el("button", "border border-cyan-800 rounded px-2 py-1 text-cyan-300", "✎");
    editar.setAttribute("aria-label", `Editar ${s.nombre}`);
    editar.onclick = () => llenarFormulario(s);
    const borrar = el("button", "border border-red-900 rounded px-2 py-1 text-red-300", "✕");
    borrar.setAttribute("aria-label", `Dejar de vigilar ${s.nombre}`);
    borrar.onclick = async () => {
      if (!confirm(`¿Dejar de vigilar "${s.nombre}"?`)) return;
      borrar.disabled = true;
      try { await api.borrarSitioVigilado(s.id); await cargar(); } catch (e) { mensaje(e.message, true); borrar.disabled = false; }
    };
    fila.append(texto, editar, borrar);
    return fila;
  }));
}

// ---------------- Vigía del código (Fase 6B) ----------------
/**
 * Fila de código del repositorio de una app. Primero "dueño/nombre" exacto (sin
 * mayúsculas); si no está (dueño mal escrito o repositorio renombrado), por el
 * nombre solo, siempre que haya uno solo con ese nombre.
 */
function repoDeApp(repo) {
  const r = repo.toLowerCase(), nombre = r.split("/").pop();
  const exacto = codigo.find((c) => c.repo.toLowerCase() === r);
  if (exacto) return exacto;
  const porNombre = codigo.filter((c) => c.repo.toLowerCase().split("/").pop() === nombre);
  return porNombre.length === 1 ? porNombre[0] : null;
}

const claseCodigo = (c) => c.estado === "alerta" ? "text-red-300" : c.estado === "aviso" ? "text-amber-200" : c.estado === "ok" ? "text-green-300" : "text-slate-500";
const textoCodigo = (c) => c.estado === "ok" ? "sin avisos" : c.detalle ?? (c.estado === "sin_datos" ? "sin revisiones activadas" : c.estado);

function listaCodigo() {
  const cont = $("gdCodigo");
  if (!cont) return;
  if (!codigo.length) {
    cont.replaceChildren(el("p", "text-xs text-cyan-700", "Todavía no hay una revisión del código (se hace cada hora)."));
    return;
  }
  const orden = { alerta: 0, aviso: 1, sin_datos: 2, ok: 3 };
  const filas = [...codigo].sort((a, b) => (orden[a.estado] ?? 9) - (orden[b.estado] ?? 9) || a.repo.localeCompare(b.repo));
  const ultima = codigo.map((c) => c.revisado).filter(Boolean).sort().at(-1);
  const min = ultima ? Math.max(0, Math.round((Date.now() - new Date(ultima).getTime()) / 60e3)) : null;
  cont.replaceChildren(
    el("p", "text-[11px] text-cyan-700", `${codigo.length} repositorios · revisado ${min == null ? "—" : min ? `hace ${min} min` : "recién"}`),
    ...filas.map((c) => {
      const fila = el("div", "flex items-center gap-2 border border-cyan-900 rounded px-2 py-1 text-xs");
      fila.append(
        el("span", "flex-1 min-w-0 truncate text-cyan-100", c.repo.split("/").pop() + (c.privado ? " · privado" : "")),
        el("span", "truncate max-w-[60%] text-right " + claseCodigo(c), textoCodigo(c)),
      );
      return fila;
    }),
  );
}

// ---------------- Vigía de las bases (Fase 6C) ----------------
const MOTOR = { supabase: "Supabase", firebase: "Firebase", ninguna: "sin base" };
const textoBase = (b) => b.estado === "ok" && b.motor !== "ninguna"
  ? `${MOTOR[b.motor]} · cerrada${b.detalle ? " · " + b.detalle : ""}`
  : b.detalle ?? (b.estado === "sin_datos" ? "sin probar todavía" : b.estado);

const claseSensor = (x) => x.estado === "alerta" || x.estado === "error" ? "text-red-300" : x.estado === "aviso" ? "text-amber-200" : x.estado === "ok" ? "text-green-300" : "text-slate-500";

/** Botón «Sensor»: genera la contraseña y muestra el SQL para pegar en esa app. */
function botonSensor(s) {
  const b = el("button", "mt-1 border border-cyan-800 rounded px-2 py-0.5 text-cyan-300", s._sensor ? "Sensor: SQL nuevo" : "Instalar sensor");
  b.type = "button";
  b.onclick = async () => {
    if (s._sensor?.instalado && !confirm("Se genera una contraseña nueva. El sensor actual deja de responder hasta que pegue el SQL nuevo. ¿Seguir?")) return;
    b.disabled = true;
    try {
      const r = await api.generarSensor(s.id);
      // Va fuera de la lista: así no se borra cuando la lista se vuelve a dibujar
      const lugar = $("gdSensorSql");
      lugar.replaceChildren(cajaSql(s, r.sql, r.proyecto));
      await cargar();
      lugar.scrollIntoView({ block: "nearest" });
    } catch (e) { mensaje(e.message, true); b.disabled = false; }
  };
  return b;
}

function cajaSql(s, sql, proyecto) {
  const caja = el("div", "gd-sql border border-cyan-700 rounded p-2 space-y-2 text-xs");
  caja.append(
    el("p", "text-cyan-100", `Sensor de ${s.nombre}`),
    el("p", "text-cyan-400", `1. Abra Supabase → proyecto ${proyecto} → SQL Editor → New query.  2. Pegue todo esto y toque Run.  3. Listo: en la próxima hora aparece el estado.`),
  );
  const t = el("textarea", "w-full h-40 bg-slate-950 border border-cyan-900 rounded p-1 font-mono text-[10px] text-cyan-200");
  t.readOnly = true;
  t.value = sql;
  const copiar = el("button", "bg-cyan-600 text-slate-950 font-bold rounded px-3 py-1", "Copiar SQL");
  copiar.type = "button";
  copiar.onclick = async () => {
    try { await navigator.clipboard.writeText(sql); copiar.textContent = "✓ Copiado"; } catch { t.select(); copiar.textContent = "Seleccionado: copie con Ctrl+C"; }
  };
  const cerrar = el("button", "text-cyan-500 ml-2", "Cerrar");
  cerrar.type = "button";
  cerrar.onclick = () => caja.remove();
  const pie = el("div");
  pie.append(copiar, cerrar);
  caja.append(t, el("p", "text-cyan-700", "El SQL no lleva claves: solo la huella de la contraseña del sensor. Nunca lo pegue en otra app."), pie);
  return caja;
}

function listaBases() {
  const cont = $("gdBases");
  if (!cont) return;
  if (!bases.length) {
    cont.replaceChildren(el("p", "text-xs text-cyan-700", "Todavía no hay una prueba de las bases (se hace cada hora)."));
    return;
  }
  const nombreDe = new Map(sitios.map((s) => [s.id, s.nombre]));
  const orden = { alerta: 0, aviso: 1, sin_datos: 2, ok: 3 };
  const filas = [...bases].sort((a, b) => (orden[a.estado] ?? 9) - (orden[b.estado] ?? 9) || a.sitio_id - b.sitio_id);
  const ultima = bases.map((b) => b.revisado).filter(Boolean).sort().at(-1);
  const min = ultima ? Math.max(0, Math.round((Date.now() - new Date(ultima).getTime()) / 60e3)) : null;
  cont.replaceChildren(
    el("p", "text-[11px] text-cyan-700", `${bases.length} apps · probado ${min == null ? "—" : min ? `hace ${min} min` : "recién"}`),
    ...filas.map((b) => {
      const caja = el("div", "border border-cyan-900 rounded px-2 py-1 text-xs");
      const fila = el("div", "flex items-center gap-2");
      fila.append(
        el("span", "flex-1 min-w-0 truncate text-cyan-100", `${nombreDe.get(b.sitio_id) ?? "app"} · ${MOTOR[b.motor] ?? b.motor}`),
        el("span", "truncate max-w-[60%] text-right " + claseCodigo(b), b.estado === "ok" ? "cerrada" : b.detalle ?? b.estado),
      );
      caja.append(fila);
      if (b.clave_servicio) caja.append(el("div", "text-red-300", "⚠ La página publica una clave de servicio: rotarla ya."));
      const sn = sensores.find((x) => x.sitio_id === b.sitio_id);
      if (sn) {
        caja.append(el("div", "truncate " + claseSensor(sn), "sensor: " + (sn.detalle ?? sn.estado)));
        for (const t of (sn.sin_rls ?? []).slice(0, 8)) caja.append(el("div", "truncate text-red-300", `· ${t}: sin RLS`));
        for (const t of (sn.politicas_abiertas ?? []).slice(0, 5)) caja.append(el("div", "truncate text-amber-200", `· ${t}: política abierta a cualquiera`));
        for (const f of (sn.funciones_anon ?? []).slice(0, 5)) caja.append(el("div", "truncate text-amber-200", `· función ${f}: la puede usar un desconocido`));
      }
      for (const x of (b.expuestas ?? []).slice(0, 8)) {
        caja.append(el("div", "truncate " + (b.estado === "alerta" ? "text-red-300" : "text-amber-200"), `· ${x.nombre}: ${x.filas} filas visibles sin sesión`));
      }
      return caja;
    }),
  );
}

function mensaje(texto, error = false) {
  const m = $("gdMsg");
  m.textContent = texto;
  m.className = "text-xs min-h-4 " + (error ? "text-red-400" : "text-cyan-400");
}

function llenarFormulario(s = null) {
  $("gdId").value = s?.id ?? "";
  $("gdNombre").value = s?.nombre ?? "";
  $("gdCategoria").value = s?.categoria ?? "gestion";
  $("gdUrl").value = s?.url ?? "";
  $("gdActivo").checked = s?.activo ?? true;
  $("gdRepo").value = s?.repo ?? "";
  $("gdRegistro").checked = s?.registro_abierto ?? false;
  $("gdGuardar").textContent = s ? "Guardar cambios" : "Vigilar";
  $("gdCancelarEdicion").hidden = !s;
  mensaje("");
  if (s) $("gdNombre").focus();
}

$("formGuardian").onsubmit = async (ev) => {
  ev.preventDefault();
  const boton = $("gdGuardar");
  boton.disabled = true;
  try {
    const id = Number($("gdId").value) || undefined;
    await api.guardarSitioVigilado({
      ...(id ? { id } : {}),
      nombre: $("gdNombre").value.trim(), categoria: $("gdCategoria").value,
      url: $("gdUrl").value.trim(), activo: $("gdActivo").checked, repo: $("gdRepo").value.trim(), registro_abierto: $("gdRegistro").checked,
    });
    llenarFormulario();
    mensaje(id ? "✓ Cambios guardados." : "✓ App agregada a la vigilancia.");
    await cargar();
  } catch (e) {
    mensaje(e.message, true);
  } finally {
    boton.disabled = false;
  }
};
$("gdCancelarEdicion").onclick = () => llenarFormulario();
// Al abrir la lista, ocupa el lugar del radar (en el celular no entran los dos)
function mostrarAdmin(si) {
  $("gdAdmin").hidden = !si;
  $("guardianLienzo").hidden = si;
  $("consolaGuardian").hidden = si;
  $("gdIncidentes").hidden = si || !incidentes.length;
  $("gdPie").classList.toggle("flex-1", si);
  $("gdPie").classList.toggle("overflow-y-auto", si);
  $("btnGuardianApps").textContent = si ? "← VOLVER AL RADAR" : "＋ APPS VIGILADAS";
  $("btnGuardianApps").setAttribute("aria-expanded", String(si));
  if (si) $("gdNombre").focus(); else if (corriendo) ajustarTamano();
}
$("btnGuardianApps").onclick = () => mostrarAdmin($("gdAdmin").hidden);
$("btnGuardianRevisar").onclick = async () => {
  const b = $("btnGuardianRevisar");
  b.disabled = true; b.textContent = "⟳ REVISANDO…";
  try {
    const r = await api.revisarGuardianAhora();
    await cargar();
    const verificando = sitios.some((x) => x.activo && (x.detalle ?? "").includes("(verificando)"));
    consola([[r.alertas ? "r" : r.avisos ? "a" : "v",
      `> barrido manual · ${r.revisadas} revisadas · ${r.ok} en línea${r.avisos ? ` · ${r.avisos} avisos` : ""}${r.alertas ? ` · ${r.alertas} alertas` : ""}`],
      ...(verificando ? [["a", "> hay algo para confirmar: vuelvo a revisar solo en 2 minutos"]] : []),
      ...[...$("consolaGuardian").children].slice(1).map((d) => [d.className, d.textContent])]);
  } catch (e) {
    consola([["r", `✗ ${e.message}`]]);
  } finally {
    b.disabled = false; b.textContent = "⟳ REVISAR";
  }
};

// ---------------- Abrir / cerrar ----------------
export function abrir() {
  canvas = $("canvasGuardian");
  g = canvas.getContext("2d");
  ajustarTamano();
  if (!corriendo) {
    corriendo = true;
    rafId = requestAnimationFrame(bucle);
  }
  cargar();
  clearInterval(temporizador);
  // Cada 20 s mientras la pestaña está abierta: así una alerta aparece sin recargar
  temporizador = setInterval(() => { if (!document.hidden) cargar(); }, 20_000);
}

export function cerrar() {
  if (!$("gdAdmin").hidden) mostrarAdmin(false);
  $("gdAlerta").hidden = true;
  $("gdAgente").hidden = true; fichaAbierta = null;
  corriendo = false;
  cancelAnimationFrame(rafId); clearTimeout(rafId);
  clearInterval(temporizador);
  RAYOS = []; IMPACTOS = [];
  if (document.fullscreenElement === $("panelGuardian")) document.exitFullscreen?.().catch(() => {});
}

export function pantallaCompleta() {
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  else $("panelGuardian").requestFullscreen?.().catch(() => {});
}

new ResizeObserver(() => { if (corriendo) ajustarTamano(); }).observe($("guardianLienzo"));
$("btnGuardianCompleta").onclick = pantallaCompleta;
$("canvasGuardian").addEventListener("click", tocarLienzo);
// Lectores de pantalla y teclado: un botón invisible por agente
document.querySelectorAll("#gdAgentesBotones [data-agente]").forEach((b) => { b.onclick = () => fichaAgente(b.dataset.agente); });
