// =====================================================================
// J.A.R.V.I.S. · Lector del cronograma de licencias (PDF)
// Autor: Maldonado Jorge Matias
//
// Se ejecuta SOLO en el navegador: el PDF no sale del dispositivo ni
// pasa por Gemini. Al servidor llegan únicamente las filas que el
// dueño confirmó en la vista previa.
//
// Basado en el lector probado de "Gestión de Personal ETAC":
//   1) ubica los encabezados DISPONIBLES / USADOS / RESTANTES / FRANJA
//      para saber dónde empieza cada columna;
//   2) cada número en la columna "disponibles" marca una fila;
//   3) cada palabra va a la fila más cercana y a su columna (así se
//      arman nombres y fechas cortados en dos renglones).
//
// pdf.js 6.5.438 alojado en web/vendor (versión fija, verificada contra
// el paquete oficial con scripts/verificar-librerias.sh). Se abre con
// isEvalSupported: false (defensa adicional contra PDF maliciosos).
// =====================================================================

const PDFJS = "../vendor/pdfjs-6.5.438/pdf.min.mjs";
const PDFJS_WORKER = "../vendor/pdfjs-6.5.438/pdf.worker.min.mjs";
const MAX_PAGINAS = 40;
const MAX_BYTES = 15 * 1024 * 1024;

export const norm = (s) => String(s || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-zñ0-9 ]/g, " ").replace(/\s+/g, " ").trim();

/** dd/mm/aaaa, dd-mm-aa, dd.mm.aaaa o aaaa-mm-dd → "aaaa-mm-dd" (o null si no es una fecha real). */
export function parseFecha(t) {
  if (t == null || t === "") return null;
  t = String(t).trim();
  const valida = (y, mo, d) => {
    const s = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const x = new Date(s + "T00:00:00Z");
    return !isNaN(x) && x.toISOString().slice(0, 10) === s ? s : null;
  };
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return valida(+m[1], +m[2], +m[3]);
  m = t.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/);
  if (m) { let y = +m[3]; if (y < 100) y += 2000; return valida(y, +m[2], +m[1]); }
  return null;
}

/** Busca fechas en un texto y las arma de a pares (desde, hasta). */
export function franjasDeTexto(t) {
  const fs = (String(t || "").match(/\d{1,2}\s*[/\-.]\s*\d{1,2}\s*[/\-.]\s*\d{2,4}/g) || []).map((x) => parseFecha(x.replace(/\s/g, ""))).filter(Boolean);
  const out = [];
  for (let i = 0; i + 1 < fs.length; i += 2) out.push({ desde: fs[i], hasta: fs[i + 1] });
  return out;
}

const ES_FECHA = /\d{1,2}\s*[/\-.]\s*\d{1,2}\s*[/\-.]\s*\d{2,4}/;

/** Arma las filas a partir de las palabras con su posición: { t, x, y, page, W }. */
export function filasDesdePalabras(ws) {
  const pags = [...new Set(ws.map((w) => w.page))].sort((a, b) => a - b);
  let cols = null;
  const filas = [];
  for (const pg of pags) {
    const P = ws.filter((w) => w.page === pg);
    const fh = (re) => P.filter((w) => re.test(norm(w.t)));
    const disp = fh(/disponible/)[0], us = fh(/usado/)[0], re = fh(/restante/)[0], fr = fh(/franja/).sort((a, b) => a.x - b.x);
    let headY = -Infinity;
    if (disp && us && re) {
      const W = P[0].W, tol = W * 0.015;
      // Las fechas empiezan donde dice "1ª"/"2ª", un poco antes de la palabra FRANJA
      const c3 = fr[0] ? Math.max(re.x + W * 0.05, fr[0].x - W * 0.04) : re.x + W * 0.1;
      const c4 = fr[1] ? fr[1].x - W * 0.04 : W;
      cols = [disp.x - tol, us.x - tol, re.x - tol, c3, c4];
      headY = Math.max(disp.y, us.y, re.y, ...fr.map((f) => f.y));
    }
    if (!cols) continue;
    // Ajuste con los datos: dónde empiezan realmente las fechas y dónde se separan la 1ª y la 2ª franja.
    // (Si los encabezados están centrados y las fechas alineadas a la izquierda, los encabezados solos engañan.)
    const xs = P.filter((w) => w.y > headY + 2 && ES_FECHA.test(w.t)).map((w) => w.x).sort((a, b) => a - b);
    if (xs.length) {
      const W = P[0].W;
      let hueco = 0, corte = null;
      for (let i = 0; i + 1 < xs.length; i++) if (xs[i + 1] - xs[i] > hueco) { hueco = xs[i + 1] - xs[i]; corte = (xs[i] + xs[i + 1]) / 2; }
      cols[3] = Math.max(cols[2] + W * 0.01, Math.min(cols[3], xs[0] - W * 0.01));
      if (hueco > W * 0.08) cols[4] = corte;
    }
    const colDe = (w) => { let c = 0; cols.forEach((x, i) => { if (w.x >= x) c = i + 1; }); return c; }; // 0 nombre, 1 disp, 2 usados, 3 rest, 4 franja 1, 5 franja 2
    const cuerpo = P.filter((w) => w.y > headY + 2 && !/^(apellido|nombre|dias|y|\(inicio|inicio|fin\)|-?\s*fin\)?)$/.test(norm(w.t)) && !/^file|cronograma|listado de efectivos/i.test(w.t));
    const anclas = cuerpo.filter((w) => colDe(w) === 1 && /^\d{1,3}$/.test(w.t.trim())).sort((a, b) => a.y - b.y);
    if (!anclas.length) continue;
    const esp = anclas.length > 1 ? anclas.slice(1).map((a, i) => a.y - anclas[i].y).sort((a, b) => a - b)[Math.floor((anclas.length - 1) / 2)] : 60;
    const grupos = anclas.map((a) => ({ a, ws: [] }));
    cuerpo.forEach((w) => {
      let best = null, bd = Infinity;
      grupos.forEach((g) => { const d = Math.abs(w.y - g.a.y); if (d < bd) { bd = d; best = g; } });
      if (best && bd <= esp * 0.62) best.ws.push(w);
    });
    for (const g of grupos) {
      const por = [[], [], [], [], [], []];
      g.ws.forEach((w) => por[colDe(w)].push(w));
      const txt = (arr) => arr.sort((a, b) => (Math.abs(a.y - b.y) < 6 ? a.x - b.x : a.y - b.y)).map((w) => w.t).join(" ");
      const num = (arr) => { const m = txt(arr).match(/\d{1,3}/); return m ? +m[0] : null; };
      const nombre = txt(por[0]).replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ' ]/g, " ").replace(/\s+/g, " ").trim().replace(/^(\S\s)+/, "").replace(/(\s\S)+$/, "");
      if (!nombre) continue;
      filas.push({ nombre, disp: num(por[1]), usados: num(por[2]), rest: num(por[3]), franjas: [...franjasDeTexto(txt(por[4])), ...franjasDeTexto(txt(por[5]))] });
    }
  }
  if (!filas.length) { // Plan B: renglones con el patrón nombre + 3 números + fechas
    const lineas = {};
    ws.forEach((w) => { const k = w.page + "_" + Math.round(w.y / 8); (lineas[k] = lineas[k] || []).push(w); });
    Object.values(lineas).forEach((l) => {
      const t = l.sort((a, b) => a.x - b.x).map((w) => w.t).join(" ");
      const m = t.match(/^([A-Za-zÁÉÍÓÚÑáéíóúñ' .]+?)\s+(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\s+(.*)$/);
      if (m) filas.push({ nombre: m[1].trim(), disp: +m[2], usados: +m[3], rest: +m[4], franjas: franjasDeTexto(m[5]) });
    });
  }
  return filas;
}

/** Días de lunes a viernes entre dos fechas (sin feriados) y días corridos. */
function dias(desde, hasta) {
  let habiles = 0;
  const a = new Date(desde + "T00:00:00Z"), b = new Date(hasta + "T00:00:00Z");
  for (const d = new Date(a); d <= b; d.setUTCDate(d.getUTCDate() + 1)) if (d.getUTCDay() % 6 !== 0) habiles++;
  return { habiles, corridos: Math.round((b - a) / 86400000) + 1 };
}

/** Avisos de una fila para marcarla en amarillo en la vista previa. */
export function chequeos(f) {
  const out = [];
  if (f.disp == null) out.push("Falta días disponibles");
  if (f.disp != null && f.usados != null && f.rest != null && f.usados + f.rest !== f.disp) out.push(`Usados + restantes (${f.usados + f.rest}) no da los disponibles (${f.disp})`);
  for (const [j, fr] of f.franjas.entries()) {
    if (!fr.desde || !fr.hasta) out.push(`Franja ${j + 1} con fecha inválida`);
    else if (fr.hasta < fr.desde) out.push(`Franja ${j + 1}: el fin es anterior al inicio`);
  }
  const validas = f.franjas.filter((fr) => fr.desde && fr.hasta && fr.hasta >= fr.desde);
  if (f.usados != null && validas.length) {
    const h = validas.reduce((s, fr) => s + dias(fr.desde, fr.hasta).habiles, 0);
    const c = validas.reduce((s, fr) => s + dias(fr.desde, fr.hasta).corridos, 0);
    if (h !== f.usados && c !== f.usados) out.push(`Las franjas suman ${h} días hábiles (${c} corridos) y el archivo dice ${f.usados} usados (puede haber feriados)`);
  }
  if (!f.franjas.length) out.push("Sin franjas de licencia");
  return out;
}

/**
 * Abre un PDF en el navegador de forma segura y devuelve la "tarea" de pdf.js
 * (hay que llamar a tarea.destroy() al terminar).
 */
export async function abrirPdf(archivo) {
  if (archivo.size > MAX_BYTES) throw new Error("el PDF es demasiado grande (máximo 15 MB)");
  const cabecera = new Uint8Array(await archivo.slice(0, 5).arrayBuffer());
  if (String.fromCharCode(...cabecera) !== "%PDF-") throw new Error("el archivo no es un PDF");
  const pdfjs = await import(PDFJS);
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(PDFJS_WORKER, import.meta.url).href;
  return pdfjs.getDocument({
    data: new Uint8Array(await archivo.arrayBuffer()),
    isEvalSupported: false, // nunca ejecutar código armado desde el PDF
    enableXfa: false,
    disableFontFace: true,
    useSystemFonts: false,
    stopAtErrors: false,
  });
}

/** Lee el PDF (en el navegador) y devuelve { filas, paginas }. */
export async function leerCronograma(archivo) {
  const tarea = await abrirPdf(archivo);
  try {
    const pdf = await tarea.promise;
    if (pdf.numPages > MAX_PAGINAS) throw new Error(`el PDF tiene ${pdf.numPages} páginas (máximo ${MAX_PAGINAS})`);
    const palabras = [];
    let letras = 0;
    for (let n = 1; n <= pdf.numPages; n++) {
      const pg = await pdf.getPage(n);
      const vp = pg.getViewport({ scale: 1 });
      const tc = await pg.getTextContent();
      for (const it of tc.items) {
        if (!it.str?.trim()) continue;
        letras += it.str.trim().length;
        palabras.push({ t: it.str, x: it.transform[4], y: vp.height - it.transform[5], page: n, W: vp.width });
      }
    }
    if (letras < 40) throw new Error("el PDF no tiene texto (parece una foto o un escaneo). Expórtelo desde el archivo original (Word o Excel) y vuelva a cargarlo");
    const filas = filasDesdePalabras(palabras);
    if (!filas.length) throw new Error("no encontré filas de licencias en el PDF (¿tiene las columnas Disponibles, Usados y Restantes?)");
    return { filas, paginas: pdf.numPages };
  } finally {
    tarea.destroy(); // libera el worker y la memoria del PDF
  }
}
