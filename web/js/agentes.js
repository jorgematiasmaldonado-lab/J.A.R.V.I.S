// =====================================================================
// J.A.R.V.I.S. · Los tres agentes en pantalla (Cerebro y Guardián)
// Autor: Maldonado Jorge Matias
//
// Vigía (ojo, celeste), Analista (red de nodos, violeta) y Respuesta
// (escudo, dorado). Este módulo solo DIBUJA y resume: el estado sale de
// datos que la app ya lee de la base del dueño (apps vigiladas e
// incidentes abiertos). No llama a nada ni ejecuta medidas: las medidas
// siguen pasando por la tarjeta Confirmar.
// Canvas sin librerías; los textos de las fichas van con textContent.
// =====================================================================

export const MONO = '"JetBrains Mono", ui-monospace, monospace';
const BLANCO = "224,247,255";
const rgba = (c, a) => `rgba(${c},${a})`;

export const AGENTES = [
  { id: "vigia", nombre: "VIGÍA", c: "34,211,238", c2: "103,232,249", que: "revisa sus apps cada 15 minutos" },
  { id: "analista", nombre: "ANALISTA", c: "167,139,250", c2: "221,214,254", que: "junta las señales y las explica" },
  { id: "respuesta", nombre: "RESPUESTA", c: "251,191,36", c2: "253,230,138", que: "propone medidas; nada corre sin su Confirmar" },
];

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
function haceMin(iso, ahora) {
  const m = Math.round((ahora - new Date(iso).getTime()) / 60_000);
  return !Number.isFinite(m) ? null : m < 1 ? "recién" : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`;
}

/**
 * Estado de los tres agentes a partir de lo que ya está cargado.
 * Devuelve [{ ...AGENTE, est, act, ficha: [líneas], sitio }] — `sitio` es
 * el id de la app a la que apunta el agente (o null: apunta al núcleo).
 */
export function estadoAgentes(sitios = [], incidentes = [], ahora = Date.now()) {
  const activas = sitios.filter((s) => s.activo);
  const conAviso = activas.filter((s) => s.estado && s.estado !== "ok").length;
  const revisiones = activas.map((s) => s.ultima_revision).filter(Boolean).sort();
  const ultima = revisiones.length ? haceMin(revisiones[revisiones.length - 1], ahora) : null;
  const peor = incidentes.reduce((m, i) => (i.gravedad > (m?.gravedad ?? -1) ? i : m), null);
  const medidas = incidentes.reduce((n, i) => n + (i.medidas?.length ?? 0), 0);
  const [V, A, R] = AGENTES;
  return [
    {
      ...V,
      est: activas.length ? `VIGILANDO · ${plural(activas.length, "APP", "APPS")}` : "SIN APPS",
      act: activas.length ? (conAviso ? .9 : .55) : .15,
      sitio: null,
      ficha: [
        `apps vigiladas: ${activas.length}`,
        `con aviso ahora: ${conAviso}`,
        ultima ? `último barrido: ${ultima}` : "todavía sin barridos",
      ],
    },
    {
      ...A,
      est: incidentes.length ? `${plural(incidentes.length, "INCIDENTE", "INCIDENTES")} · ${peor.gravedad}` : "SIN INCIDENTES",
      act: incidentes.length ? 1 : .2,
      sitio: peor?.sitio_id ?? null,
      ficha: incidentes.length
        ? [`abiertos: ${incidentes.length} · gravedad máx. ${peor.gravedad}/100`, `el más grave: ${peor.nombre}`,
          `desde: ${haceMin(peor.creado, ahora) ?? "—"}`]
        : ["no hay incidentes abiertos", "revisa después de cada barrido"],
    },
    {
      ...R,
      est: medidas ? `${plural(medidas, "MEDIDA LISTA", "MEDIDAS LISTAS")}` : "EN ESPERA",
      act: medidas ? .6 : .15,
      sitio: medidas ? (peor?.sitio_id ?? null) : null,
      ficha: medidas
        ? [`medidas listas: ${medidas}`, "se ejecutan solo si usted toca Confirmar", "las encuentra en cada incidente"]
        : ["sin medidas pendientes", "actúa solo cuando hay un incidente"],
    },
  ];
}

// ---------------- Dibujo ----------------
function brillo(g, x, y, r, c, a) {
  if (a <= 0 || r <= 0) return;
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, rgba(c, a)); gr.addColorStop(1, rgba(c, 0));
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
}
function hexa(g, x, y, r) {
  g.beginPath();
  for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; g[i ? "lineTo" : "moveTo"](x + r * Math.cos(a), y + r * Math.sin(a)); }
  g.closePath();
}

/** Ícono de cada agente: ojo, red de nodos o escudo con tilde. */
function glifo(g, id, x, y, s, c) {
  g.save(); g.strokeStyle = rgba(c, 1); g.fillStyle = rgba(c, 1); g.lineWidth = 1.6; g.lineCap = "round"; g.lineJoin = "round";
  if (id === "vigia") {
    g.beginPath(); g.moveTo(x - s, y); g.quadraticCurveTo(x, y - s * .9, x + s, y); g.quadraticCurveTo(x, y + s * .9, x - s, y); g.stroke();
    g.beginPath(); g.arc(x, y, s * .36, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(x, y, s * .14, 0, Math.PI * 2); g.fill();
  } else if (id === "analista") {
    const p = [[x - s * .7, y + s * .5], [x + s * .7, y + s * .5], [x, y - s * .7], [x, y + s * .05]];
    g.globalAlpha = .7; g.beginPath();
    for (const [a, b] of [[0, 3], [1, 3], [2, 3], [0, 2], [1, 2]]) { g.moveTo(...p[a]); g.lineTo(...p[b]); }
    g.stroke(); g.globalAlpha = 1;
    for (const q of p) { g.beginPath(); g.arc(q[0], q[1], s * .17, 0, Math.PI * 2); g.fill(); }
  } else {
    g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + s * .8, y - s * .6); g.lineTo(x + s * .7, y + s * .25);
    g.quadraticCurveTo(x + s * .4, y + s * .8, x, y + s); g.quadraticCurveTo(x - s * .4, y + s * .8, x - s * .7, y + s * .25);
    g.lineTo(x - s * .8, y - s * .6); g.closePath(); g.stroke();
    g.beginPath(); g.moveTo(x - s * .32, y + s * .02); g.lineTo(x - s * .05, y + s * .3); g.lineTo(x + s * .36, y - s * .25); g.stroke();
  }
  g.restore();
}

/** Emblema hexagonal con anillo segmentado que gira y pulso cuando trabaja. */
export function emblema(g, x, y, r, a, t, act = a.act) {
  brillo(g, x, y, r * 2.6, a.c, .14 + .24 * act);
  g.save(); g.translate(x, y); g.rotate(t * (a.id === "analista" ? -.9 : .6));
  g.strokeStyle = rgba(a.c, .3 + .3 * act); g.lineWidth = 1.2;
  for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(0, 0, r * 1.42, i * Math.PI / 3, i * Math.PI / 3 + .62); g.stroke(); }
  g.restore();
  hexa(g, x, y, r);
  const f = g.createLinearGradient(0, y - r, 0, y + r);
  f.addColorStop(0, "rgba(20,30,60,.95)"); f.addColorStop(1, "rgba(2,8,20,.95)");
  g.fillStyle = f; g.fill();
  g.strokeStyle = rgba(a.c2, .45 + .55 * act); g.lineWidth = 1.4; g.stroke();
  hexa(g, x, y, r * .78); g.strokeStyle = rgba(a.c, .3); g.lineWidth = 1; g.stroke();
  glifo(g, a.id, x, y, r * .48, act > .3 ? a.c2 : a.c);
  if (act > .5) {
    const p = (t * .8) % 1;
    g.beginPath(); g.arc(x, y, r * (1.2 + p * 1.2), 0, Math.PI * 2);
    g.strokeStyle = rgba(a.c, .5 * (1 - p) * act); g.lineWidth = 1.5; g.stroke();
  }
}

/** Texto centrado con espaciado de HUD. */
export function rotulo(g, s, x, y, size, c, alfa = 1, peso = 700, espacio = 2) {
  g.save(); g.globalAlpha = alfa; g.font = `${peso} ${size}px ${MONO}`; g.fillStyle = rgba(c, 1);
  g.textAlign = "center"; g.textBaseline = "middle";
  if ("letterSpacing" in g) { g.letterSpacing = `${espacio}px`; x += espacio / 2; }
  g.fillText(s, x, y); g.restore();
}

/** Haz curvo del agente hacia su objetivo, con dos destellos que viajan. */
export function haz(g, x1, y1, x2, y2, c, t, { punteado = false, vel = .5, curva = 0, alfa = .45, quieto = false } = {}) {
  const mx = (x1 + x2) / 2 + curva, my = (y1 + y2) / 2;
  g.save(); g.strokeStyle = rgba(c, alfa); g.lineWidth = 1.1;
  if (punteado) { g.setLineDash([3, 5]); g.lineDashOffset = -t * 20; }
  g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo(mx, my, x2, y2); g.stroke(); g.restore();
  if (quieto) return;
  for (const d of [0, .5]) {
    const p = (t * vel + d) % 1, q = 1 - p;
    const px = q * q * x1 + 2 * q * p * mx + p * p * x2, py = q * q * y1 + 2 * q * p * my + p * p * y2;
    brillo(g, px, py, 7, c, .9 * alfa / .45);
    g.fillStyle = rgba(BLANCO, .95); g.beginPath(); g.arc(px, py, 1.6, 0, Math.PI * 2); g.fill();
  }
}

/** Anillo que late sobre la app de un incidente. */
export function marcaIncidente(g, x, y, t, c = AGENTES[1].c) {
  const p = (t * .9) % 1;
  g.save(); g.strokeStyle = rgba(c, .9 * (1 - p)); g.lineWidth = 1.4;
  g.beginPath(); g.arc(x, y, 19 + p * 11, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = rgba(c, .55); g.setLineDash([2, 3]); g.beginPath(); g.arc(x, y, 18, 0, Math.PI * 2); g.stroke();
  g.restore();
}
