// =====================================================================
// J.A.R.V.I.S. · Lector de reglamentos y manuales (PDF → fragmentos)
// Autor: Maldonado Jorge Matias
//
// En el navegador: se extrae el texto de cada página, se rearman los
// renglones y se divide en fragmentos de un párrafo largo, sin mezclar
// páginas (así cada cita dice su página exacta). El PDF no sale del
// dispositivo: al servidor llegan solo los fragmentos.
// =====================================================================

import { abrirPdf } from "./lector-cronograma.js";

export const MAX_PAGINAS = 300;
const LARGO_IDEAL = 900;   // caracteres por fragmento
const LARGO_MAXIMO = 1500;

/** Rearma el texto de una página a partir de los trozos de pdf.js (renglón por renglón). */
export function textoDePagina(items, alto) {
  const trozos = items.filter((it) => it.str?.trim()).map((it) => ({ t: it.str, x: it.transform[4], y: alto - it.transform[5], h: Math.abs(it.transform[3]) || 10 }));
  trozos.sort((a, b) => a.y - b.y || a.x - b.x);
  const renglones = [];
  for (const t of trozos) {
    const r = renglones[renglones.length - 1];
    if (r && Math.abs(r.y - t.y) < Math.max(3, t.h * 0.5)) r.partes.push(t);
    else renglones.push({ y: t.y, h: t.h, partes: [t] });
  }
  let texto = "", anterior = null;
  for (const r of renglones) {
    const linea = r.partes.sort((a, b) => a.x - b.x).map((p) => p.t).join(" ").replace(/\s+/g, " ").trim();
    if (!linea) continue;
    // Un salto grande entre renglones = párrafo nuevo
    const parrafo = anterior && r.y - anterior.y > anterior.h * 1.9;
    if (texto.endsWith("-") && /^\p{Ll}/u.test(linea)) texto = texto.slice(0, -1) + linea; // pala- / bra
    else texto += (texto ? (parrafo ? "\n\n" : "\n") : "") + linea;
    anterior = r;
  }
  return texto.trim();
}

/** Divide el texto de cada página en fragmentos (sin mezclar páginas). Lógica pura. */
export function fragmentar(paginas) {
  const res = [];
  for (const { pagina, texto } of paginas) {
    const limpio = texto.replace(/[ \t]+/g, " ").trim();
    if (limpio.length < 20) continue;
    const parrafos = limpio.split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, " ").trim()).filter(Boolean);
    let actual = "";
    const cerrar = () => { if (actual.trim().length >= 20) res.push({ pagina, texto: actual.trim() }); actual = ""; };
    for (const p of parrafos) {
      if (p.length > LARGO_MAXIMO) {
        // Párrafo muy largo: se corta por oraciones
        cerrar();
        for (const o of p.match(/[^.!?;]+[.!?;]*\s*/g) ?? [p]) {
          if ((actual + o).length > LARGO_IDEAL && actual) cerrar();
          actual += o;
          while (actual.length > LARGO_MAXIMO) { res.push({ pagina, texto: actual.slice(0, LARGO_MAXIMO).trim() }); actual = actual.slice(LARGO_MAXIMO); }
        }
        cerrar();
        continue;
      }
      if (actual && (actual + "\n\n" + p).length > LARGO_IDEAL) cerrar();
      actual += (actual ? "\n\n" : "") + p;
    }
    cerrar();
  }
  return res.map((f, orden) => ({ orden, ...f }));
}

/** Lee el PDF y devuelve { paginas, fragmentos }. */
export async function leerDocumento(archivo, alAvanzar = () => {}) {
  const tarea = await abrirPdf(archivo);
  try {
    const pdf = await tarea.promise;
    if (pdf.numPages > MAX_PAGINAS) throw new Error(`el PDF tiene ${pdf.numPages} páginas (máximo ${MAX_PAGINAS})`);
    const paginas = [];
    let letras = 0;
    for (let n = 1; n <= pdf.numPages; n++) {
      const pg = await pdf.getPage(n);
      const vp = pg.getViewport({ scale: 1 });
      const texto = textoDePagina((await pg.getTextContent()).items, vp.height);
      letras += texto.length;
      paginas.push({ pagina: n, texto });
      alAvanzar(n, pdf.numPages);
    }
    if (letras < 100) throw new Error("el PDF no tiene texto (parece un escaneo). Expórtelo desde el archivo original y vuelva a cargarlo");
    const fragmentos = fragmentar(paginas);
    if (!fragmentos.length) throw new Error("no encontré texto para guardar en el PDF");
    if (fragmentos.length > 3000) throw new Error("el documento es demasiado largo (más de 3.000 fragmentos)");
    return { paginas: pdf.numPages, fragmentos };
  } finally {
    tarea.destroy();
  }
}
