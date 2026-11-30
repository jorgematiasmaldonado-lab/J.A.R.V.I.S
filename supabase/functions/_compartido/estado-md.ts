// =====================================================================
// J.A.R.V.I.S. · Lectura de ESTADO.md (la "ficha" de cada proyecto)
// Autor: Maldonado Jorge Matias
//
// Extrae avance, fase, última actualización, pendientes, problemas y
// próximos pasos de la plantilla de docs/plantillas/ESTADO.md. Es
// tolerante: si el archivo no sigue la plantilla, devuelve lo que pueda
// y el texto recortado. Lógica pura, sin red ni base.
// =====================================================================

import { normalizar } from "./coincidencias.ts";

export interface FichaEstado {
  avance: number | null;
  fase: string | null;
  actualizado: string | null;
  descripcion: string | null;
  ultimo_trabajo: string[];
  pendientes: string[];
  hechos_recientes: number;
  problemas: string[];
  proximos: string[];
}

/** Quita el formato markdown de una línea (negritas, enlaces, código). */
function sinMarkdown(t: string): string {
  return t
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/[*_`~]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Divide el archivo en secciones "## Título" → líneas. */
function secciones(md: string): Map<string, string[]> {
  const mapa = new Map<string, string[]>();
  let actual = "_inicio";
  mapa.set(actual, []);
  for (const linea of md.split("\n")) {
    const t = /^#{2,3}\s+(.+)$/.exec(linea.trim());
    if (t) { actual = normalizar(sinMarkdown(t[1])); mapa.set(actual, []); continue; }
    mapa.get(actual)!.push(linea);
  }
  return mapa;
}

function buscarSeccion(mapa: Map<string, string[]>, ...claves: string[]): string[] {
  for (const [titulo, lineas] of mapa) if (claves.some((c) => titulo.startsWith(c))) return lineas;
  return [];
}

/** Viñetas de una sección (sin las tildadas si `soloPendientes`). */
function vinetas(lineas: string[], max: number): string[] {
  const res: string[] = [];
  for (const l of lineas) {
    const m = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(.+)$/.exec(l);
    if (m) { const t = sinMarkdown(m[1]); if (t) res.push(t.slice(0, 200)); }
    if (res.length >= max) break;
  }
  return res;
}

export function leerFicha(md: string): FichaEstado {
  const mapa = secciones(md);
  const todo = md.split("\n");

  // Avance: "**50 %** · **Fase 2.5 — Cerebro…**" en la sección Avance, o "Avance: 50%" en cualquier lado
  const avanceLineas = buscarSeccion(mapa, "avance", "progreso");
  const textoAvance = sinMarkdown(avanceLineas.join(" "));
  let avance: number | null = null;
  const pct = /(\d{1,3})\s*%/.exec(textoAvance) ?? /avance[^0-9\n]{0,20}(\d{1,3})\s*%/i.exec(md);
  if (pct) avance = Math.min(100, Number(pct[1]));

  let fase: string | null = null;
  // El nombre termina en "·", en un salto de línea o en un punto seguido de espacio ("v0.34" no corta)
  const f = /(fase\s+[\w.]+(?:[^·\n.]|\.(?=\S))*)/i.exec(textoAvance) ?? /(?:^|\n)\s*\**fase actual\**\s*:?\s*\**([^\n]+)/i.exec(md);
  if (f) fase = sinMarkdown(f[1]).replace(/[.·]\s*$/, "").slice(0, 120);

  let actualizado: string | null = null;
  const a = todo.map(sinMarkdown).find((l) => /^[úu]ltima actualizaci[oó]n/i.test(l));
  if (a) actualizado = a.replace(/^[^:]*:\s*/, "").slice(0, 40) || null;

  const desc = buscarSeccion(mapa, "descripcion");
  const descripcion = sinMarkdown(desc.filter((l) => l.trim() && !l.trim().startsWith(">")).join(" ")).slice(0, 300) || null;

  const pend = buscarSeccion(mapa, "pendientes");
  const pendientes = vinetas(pend.filter((l) => !/\[[xX]\]/.test(l)), 10);
  const hechos = pend.filter((l) => /^\s*[-*+]\s+\[[xX]\]/.test(l)).length;

  return {
    avance,
    fase,
    actualizado,
    descripcion,
    ultimo_trabajo: vinetas(buscarSeccion(mapa, "ultimo trabajo", "ultimos trabajos", "ultima sesion"), 6),
    pendientes,
    hechos_recientes: hechos,
    problemas: vinetas(buscarSeccion(mapa, "problemas"), 6),
    proximos: vinetas(buscarSeccion(mapa, "proximos pasos", "siguientes pasos", "proximo paso"), 6),
  };
}

/** Primeros párrafos del README, sin markdown (para la descripción si falta ESTADO.md). */
export function resumenReadme(md: string, max = 600): string {
  const parrafos = md.split(/\n\s*\n/).map((p) => p.trim())
    .filter((p) => p && !p.startsWith("#") && !p.startsWith("```") && !p.startsWith("|") && !p.startsWith("<") && !/^!\[/.test(p));
  return sinMarkdown(parrafos.slice(0, 3).join(" ")).slice(0, max);
}
