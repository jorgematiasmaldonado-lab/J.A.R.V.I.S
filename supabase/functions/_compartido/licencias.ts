// =====================================================================
// J.A.R.V.I.S. · Cronograma de licencias (vacaciones del personal)
// Autor: Maldonado Jorge Matias
//
// - El PDF se lee en el navegador; acá llegan solo las filas que el
//   dueño confirmó. Los nombres se guardan como nombres protegidos
//   (cifrados) y las licencias los referencian por número.
// - Cada carga es una versión nueva; se informa qué cambió.
// - Las preguntas ("¿quién está de licencia el 15?") se responden con
//   consultas exactas a la base, nunca adivinando.
// =====================================================================

import { normalizarNombre } from "./cifrado.ts";
import { admin } from "./seguridad.ts";
import { cargarSeudonimos, guardarSeudonimo } from "./seudonimos.ts";
import { sumarDias } from "./tiempo.ts";

export class ErrorLicencias extends Error {}

export interface Franja { desde: string; hasta: string }
export interface FilaCronograma {
  nombre: string;
  guardia: string;
  disp: number | null;
  usados: number | null;
  rest: number | null;
  franjas: Franja[];
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** "del 3 al 12 de febrero" / "del 28 de enero al 5 de febrero" / "del 28 de diciembre de 2026 al 5 de enero de 2027". */
export function rangoEnPalabras(desde: string, hasta: string): string {
  const [a1, m1, d1] = desde.split("-").map(Number), [a2, m2, d2] = hasta.split("-").map(Number);
  if (a1 !== a2) return `del ${d1} de ${MESES[m1 - 1]} de ${a1} al ${d2} de ${MESES[m2 - 1]} de ${a2}`;
  if (m1 !== m2) return `del ${d1} de ${MESES[m1 - 1]} al ${d2} de ${MESES[m2 - 1]}`;
  if (d1 === d2) return `el ${d1} de ${MESES[m1 - 1]}`;
  return `del ${d1} al ${d2} de ${MESES[m1 - 1]}`;
}

/** "GOMEZ JUAN CARLOS" → "Gomez Juan Carlos". */
export function nombrePropio(t: string): string {
  return t.trim().replace(/\s+/g, " ").toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
}

/**
 * Apodos para reconocer a la persona en una charla: el orden inverso
 * ("Juan Carlos Gomez") y el apellido solo, si nadie más lo comparte.
 * En el cronograma el formato es "Apellido Nombre".
 */
export function apodos(nombre: string, todos: string[]): string[] {
  const p = nombre.split(" ");
  if (p.length < 2) return [];
  const res = [[...p.slice(1), p[0]].join(" ")];
  const apellido = normalizarNombre(p[0]);
  const repetido = todos.filter((n) => normalizarNombre(n.split(" ")[0]) === apellido).length > 1;
  if (apellido.length >= 4 && !repetido) res.push(p[0]);
  return res;
}

// ---------------------------------------------------------------------
// Diferencias entre versiones (lógica pura)
// ---------------------------------------------------------------------
export interface Situacion { guardia: string; franjas: Franja[] }

const textoFranjas = (fs: Franja[]) =>
  fs.length ? fs.map((f) => rangoEnPalabras(f.desde, f.hasta)).join(" y ") : "sin fechas";

export function diferencias(antes: Map<number, Situacion>, ahora: Map<number, Situacion>, nombre: (id: number) => string): string[] {
  const res: string[] = [];
  const clave = (fs: Franja[]) => fs.map((f) => `${f.desde}/${f.hasta}`).sort().join(",");
  for (const [id, n] of ahora) {
    const v = antes.get(id);
    if (!v) { res.push(`${nombre(id)} se agregó al cronograma (${textoFranjas(n.franjas)}).`); continue; }
    if (clave(v.franjas) !== clave(n.franjas)) res.push(`${nombre(id)} pasó ${textoFranjas(v.franjas)} a ${textoFranjas(n.franjas)}.`);
    if (v.guardia !== n.guardia) res.push(`${nombre(id)} pasó de la guardia ${v.guardia} a la ${n.guardia}.`);
  }
  for (const id of antes.keys()) if (!ahora.has(id)) res.push(`${nombre(id)} ya no figura en el cronograma.`);
  return res;
}

// ---------------------------------------------------------------------
// Lectura del cronograma vigente
// ---------------------------------------------------------------------
interface Vigente {
  licencia_id: number; documento_id: number; persona_id: number; guardia: string;
  dias_disponibles: number | null; dias_usados: number | null; dias_restantes: number | null;
  desde: string | null; hasta: string | null;
}

export interface PersonaCronograma {
  persona_id: number;
  nombre: string;
  guardia: string;
  disponibles: number | null;
  usados: number | null;
  restantes: number | null;
  franjas: Franja[];
}

/** Cronograma vigente agrupado por persona (con nombres descifrados). null si no hay ninguno cargado. */
export async function cronogramaVigente(userId: string): Promise<PersonaCronograma[] | null> {
  const { data, error } = await admin().from("licencias_vigentes")
    .select("licencia_id, documento_id, persona_id, guardia, dias_disponibles, dias_usados, dias_restantes, desde, hasta")
    .eq("user_id", userId).limit(5000);
  if (error) throw new Error("licencias: " + error.message);
  if (!data?.length) return null;
  const nombres = new Map((await cargarSeudonimos(userId)).map((s) => [s.id, s.valor]));
  const porPersona = new Map<number, PersonaCronograma>();
  for (const f of data as Vigente[]) {
    let p = porPersona.get(f.persona_id);
    if (!p) {
      p = {
        persona_id: f.persona_id, nombre: nombres.get(f.persona_id) ?? "(nombre ilegible)", guardia: f.guardia,
        disponibles: f.dias_disponibles, usados: f.dias_usados, restantes: f.dias_restantes, franjas: [],
      };
      porPersona.set(f.persona_id, p);
    }
    if (f.desde && f.hasta) p.franjas.push({ desde: f.desde, hasta: f.hasta });
  }
  for (const p of porPersona.values()) p.franjas.sort((a, b) => a.desde.localeCompare(b.desde));
  return [...porPersona.values()].sort((a, b) => a.guardia.localeCompare(b.guardia) || a.nombre.localeCompare(b.nombre));
}

// ---------------------------------------------------------------------
// Guardar una versión nueva
// ---------------------------------------------------------------------
export interface ResultadoCarga {
  documento_id: number;
  version: number;
  personas: number;
  franjas: number;
  nombres_nuevos: number;
  cambios: string[] | null; // null = primera carga
}

export async function guardarCronograma(userId: string, archivo: string, filas: FilaCronograma[]): Promise<ResultadoCarga> {
  if (!filas.length) throw new ErrorLicencias("no hay filas para guardar");
  // Personas repetidas en el mismo archivo: no se aceptan
  const vistos = new Set<string>();
  for (const f of filas) {
    const k = normalizarNombre(f.nombre).split(" ").sort().join(" ");
    if (vistos.has(k)) throw new ErrorLicencias(`${nombrePropio(f.nombre)} figura dos veces: descarte una de las filas`);
    vistos.add(k);
  }
  const anterior = await cronogramaVigente(userId);

  // Cada persona pasa a ser un nombre protegido (cifrado)
  const nombres = filas.map((f) => nombrePropio(f.nombre));
  const idDe = new Map<number, string>();
  let nuevos = 0;
  const filasDb = [];
  for (let i = 0; i < filas.length; i++) {
    const r = await guardarSeudonimo(userId, { tipo: "PERSONA", valor: nombres[i], alias: apodos(nombres[i], nombres), origen: "cronograma" });
    if (!r.existia) nuevos++;
    idDe.set(r.id, nombres[i]);
    const f = filas[i];
    filasDb.push({ persona_id: r.id, guardia: f.guardia, disp: f.disp, usados: f.usados, rest: f.rest, franjas: f.franjas });
  }

  // Período: el año que más aparece en las fechas
  const anios = new Map<string, number>();
  for (const f of filas) for (const fr of f.franjas) anios.set(fr.desde.slice(0, 4), (anios.get(fr.desde.slice(0, 4)) ?? 0) + 1);
  const periodo = [...anios.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  const { data: docId, error } = await admin().rpc("guardar_cronograma", {
    p_user: userId, p_nombre: archivo.slice(0, 120), p_periodo: periodo, p_filas: filasDb,
  });
  if (error) throw new Error("guardar cronograma: " + error.message);
  const { data: doc } = await admin().from("licencias_documentos").select("version, personas, franjas").eq("id", docId).single();

  let cambios: string[] | null = null;
  if (anterior) {
    const antes = new Map(anterior.map((p) => [p.persona_id, { guardia: p.guardia, franjas: p.franjas }]));
    const ahora = new Map(filasDb.map((f) => [f.persona_id, { guardia: f.guardia, franjas: f.franjas }]));
    const nombreDe = new Map([...anterior.map((p) => [p.persona_id, p.nombre] as const), ...idDe]);
    cambios = diferencias(antes, ahora, (id) => nombreDe.get(id) ?? "Alguien");
  }
  return { documento_id: docId as number, version: doc?.version ?? 1, personas: doc?.personas ?? filas.length, franjas: doc?.franjas ?? 0, nombres_nuevos: nuevos, cambios };
}

export async function listarDocumentos(userId: string) {
  const { data, error } = await admin().from("licencias_documentos")
    .select("id, nombre, periodo, version, activo, personas, franjas, creado").eq("user_id", userId).order("version", { ascending: false }).limit(50);
  if (error) throw new Error("documentos: " + error.message);
  return data ?? [];
}

/** Contenido de una versión (con nombres), para la vista previa de la pantalla Documentos. */
export async function verDocumento(userId: string, documentoId: number): Promise<PersonaCronograma[]> {
  const { data, error } = await admin().from("licencias")
    .select("persona_id, guardia, dias_disponibles, dias_usados, dias_restantes, licencias_franjas(desde, hasta)")
    .eq("user_id", userId).eq("documento_id", documentoId).limit(1000);
  if (error) throw new Error("ver documento: " + error.message);
  const nombres = new Map((await cargarSeudonimos(userId)).map((s) => [s.id, s.valor]));
  return ((data ?? []) as unknown as { persona_id: number; guardia: string; dias_disponibles: number | null; dias_usados: number | null; dias_restantes: number | null; licencias_franjas: Franja[] }[])
    .map((l) => ({
      persona_id: l.persona_id, nombre: nombres.get(l.persona_id) ?? "(nombre ilegible)", guardia: l.guardia,
      disponibles: l.dias_disponibles, usados: l.dias_usados, restantes: l.dias_restantes,
      franjas: [...(l.licencias_franjas ?? [])].sort((a, b) => a.desde.localeCompare(b.desde)),
    }))
    .sort((a, b) => a.guardia.localeCompare(b.guardia) || a.nombre.localeCompare(b.nombre));
}

export async function borrarDocumento(userId: string, documentoId: number): Promise<boolean> {
  const { data, error } = await admin().rpc("borrar_cronograma", { p_user: userId, p_documento: documentoId });
  if (error) throw new Error("borrar cronograma: " + error.message);
  return !!data;
}

// ---------------------------------------------------------------------
// Consultas (lógica pura sobre el cronograma vigente)
// ---------------------------------------------------------------------
export interface Guardia { guardia: string; total: number; de_licencia: number; presentes: number; minimo: number | null; corta: boolean }

export function enFecha(c: PersonaCronograma[], fecha: string, minimo: number) {
  const de = c.filter((p) => p.franjas.some((f) => f.desde <= fecha && f.hasta >= fecha));
  const guardias = [...new Set(c.map((p) => p.guardia))].sort();
  const porGuardia: Guardia[] = guardias.map((g) => {
    const total = c.filter((p) => p.guardia === g).length, lic = de.filter((p) => p.guardia === g).length;
    return { guardia: g, total, de_licencia: lic, presentes: total - lic, minimo: minimo || null, // Solo es alerta si la falta la causan las licencias (no si el cronograma tiene poca gente)
      corta: minimo > 0 && lic > 0 && total - lic < minimo };
  });
  return {
    fecha,
    de_licencia: de.map((p) => {
      const f = p.franjas.find((x) => x.desde <= fecha && x.hasta >= fecha)!;
      return { persona: p.nombre, guardia: p.guardia, desde: f.desde, hasta: f.hasta, vuelve: sumarDias(f.hasta, 1) };
    }),
    por_guardia: porGuardia,
  };
}

export function enRango(c: PersonaCronograma[], desde: string, hasta: string) {
  const res: { persona: string; guardia: string; desde: string; hasta: string }[] = [];
  for (const p of c) for (const f of p.franjas) if (f.desde <= hasta && f.hasta >= desde) res.push({ persona: p.nombre, guardia: p.guardia, desde: f.desde, hasta: f.hasta });
  return res.sort((a, b) => a.desde.localeCompare(b.desde));
}

/** Para el resumen matutino: quién arranca hoy, quién vuelve hoy y qué guardia queda corta. */
export function novedadesDelDia(c: PersonaCronograma[], hoy: string, minimo: number) {
  const ayer = sumarDias(hoy, -1);
  const inician = c.filter((p) => p.franjas.some((f) => f.desde === hoy)).map((p) => ({ persona: p.nombre, guardia: p.guardia, hasta: p.franjas.find((f) => f.desde === hoy)!.hasta }));
  const vuelven = c.filter((p) => p.franjas.some((f) => f.hasta === ayer)).map((p) => ({ persona: p.nombre, guardia: p.guardia }));
  const cortas = enFecha(c, hoy, minimo).por_guardia.filter((g) => g.corta);
  return { inician_licencia: inician, vuelven_de_licencia: vuelven, guardias_cortas: cortas };
}
