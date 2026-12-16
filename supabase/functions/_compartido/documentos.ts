// =====================================================================
// J.A.R.V.I.S. · Reglamentos y manuales (búsqueda por significado con citas)
// Autor: Maldonado Jorge Matias
//
// - El PDF se lee en el navegador y llega dividido en fragmentos, cada
//   uno con su página. Acá se calcula el vector de cada fragmento (con
//   el texto YA seudonimizado) y se guarda el texto CIFRADO.
// - La carga es por partes y se puede retomar: si se corta el cupo de
//   vectores, el documento queda "cargando" y sigue desde donde quedó.
// - Al terminar, si había un documento con el mismo título, se reemplaza.
// - Buscar devuelve los fragmentos más parecidos a la pregunta, con el
//   título y la página, para que Jarvis responda citando.
// =====================================================================

import { cifrar, descifrar, normalizarNombre } from "./cifrado.ts";
import { type ProveedorEmbeddings, vectoresDe, vectorTexto } from "./llm/embeddings.ts";
import { admin } from "./seguridad.ts";
import { claves } from "./seudonimos.ts";
import type { Seudonimizador } from "./seudonimizar.ts";
import { quitarInvisibles } from "./texto.ts";

export class ErrorDocumentos extends Error {}

export const MAX_DOCUMENTOS = 30;
export const MAX_PAGINAS = 300;
export const TIPOS_DOCUMENTO = ["reglamento", "manual", "protocolo", "otro"] as const;
export type TipoDocumento = typeof TIPOS_DOCUMENTO[number];

export interface DepsDocumentos {
  userId: string;
  seud: Seudonimizador;
  emb: ProveedorEmbeddings;
  /** Control de cupo antes de calcular vectores (cantidad = textos). Si no hay cupo, lanza. */
  contarEmb: (cantidad: number) => Promise<void>;
}

export interface Fragmento { orden: number; pagina: number; texto: string }

/** Limpia el texto de un fragmento: sin caracteres de control ni espacios de más. */
export function limpiarFragmento(t: string): string {
  // deno-lint-ignore no-control-regex
  return quitarInvisibles(t).replace(/[\u0000-\u0008\u000B-\u001F\u007F‪-‮⁦-⁩]/g, " ").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

// ---------------------------------------------------------------------
// Carga
// ---------------------------------------------------------------------
export async function crearDocumento(
  userId: string,
  d: { titulo: string; tipo: TipoDocumento; archivo: string; paginas: number; total: number },
): Promise<{ id: number; reemplaza: string | null }> {
  const titulo = d.titulo.trim().replace(/\s+/g, " ");
  const { data: existentes, error } = await admin().from("documentos").select("id, titulo, estado").eq("user_id", userId);
  if (error) throw new Error("documentos: " + error.message);
  const mismo = (x: { titulo: string }) => normalizarNombre(x.titulo) === normalizarNombre(titulo);
  // Cargas abandonadas del mismo título: se descartan para empezar de nuevo
  const abandonadas = (existentes ?? []).filter((x) => x.estado === "cargando" && mismo(x)).map((x) => x.id);
  if (abandonadas.length) await admin().from("documentos").delete().in("id", abandonadas).eq("user_id", userId);
  const anterior = (existentes ?? []).find((x) => x.estado === "listo" && mismo(x)) ?? null;
  const cuenta = (existentes ?? []).filter((x) => !abandonadas.includes(x.id) && x.id !== anterior?.id).length;
  if (cuenta >= MAX_DOCUMENTOS) throw new ErrorDocumentos(`ya hay ${MAX_DOCUMENTOS} documentos cargados; borre alguno para sumar otro`);
  const { data, error: e2 } = await admin().from("documentos").insert({
    user_id: userId, titulo, tipo: d.tipo, archivo: d.archivo.slice(0, 120), paginas: d.paginas,
    fragmentos_total: d.total, reemplaza_a: anterior?.id ?? null,
  }).select("id").single();
  if (e2) throw new Error("crear documento: " + e2.message);
  return { id: data.id as number, reemplaza: anterior?.titulo ?? null };
}

export interface Avance { listos: number; total: number; estado: "cargando" | "listo"; reemplazado: string | null }

/** Agrega una tanda de fragmentos (se puede repetir: los que ya estaban se saltean). */
export async function agregarFragmentos(dep: DepsDocumentos, documentoId: number, fragmentos: Fragmento[]): Promise<Avance> {
  const { data: doc, error } = await admin().from("documentos")
    .select("id, estado, fragmentos_total, reemplaza_a").eq("id", documentoId).eq("user_id", dep.userId).maybeSingle();
  if (error) throw new Error("documento: " + error.message);
  if (!doc) throw new ErrorDocumentos("ese documento ya no existe; vuelva a cargarlo");
  if (doc.estado === "listo") return { listos: doc.fragmentos_total, total: doc.fragmentos_total, estado: "listo", reemplazado: null };

  const { data: ya } = await admin().from("documentos_fragmentos").select("orden").eq("documento_id", documentoId).in("orden", fragmentos.map((f) => f.orden));
  const existentes = new Set((ya ?? []).map((x) => x.orden as number));
  const nuevos = fragmentos
    .filter((f) => !existentes.has(f.orden) && f.orden < doc.fragmentos_total)
    .map((f) => ({ ...f, texto: limpiarFragmento(f.texto) || "(página sin texto)" }));

  if (nuevos.length) {
    await dep.contarEmb(nuevos.length);
    // El vector se calcula con el texto seudonimizado; lo que se guarda es el texto real, cifrado
    const vectores = await vectoresDe(dep.emb, nuevos.map((f) => dep.seud.ocultar(f.texto)), "documento");
    const c = await claves();
    const filas = await Promise.all(nuevos.map(async (f, i) => ({
      user_id: dep.userId, documento_id: documentoId, orden: f.orden, pagina: f.pagina,
      texto: await cifrar(c, f.texto), embedding: vectorTexto(vectores[i]),
    })));
    const { error: e2 } = await admin().from("documentos_fragmentos").upsert(filas, { onConflict: "documento_id,orden", ignoreDuplicates: true });
    if (e2) throw new Error("guardar fragmentos: " + e2.message);
  }

  const { count } = await admin().from("documentos_fragmentos").select("id", { count: "exact", head: true }).eq("documento_id", documentoId);
  const listos = Math.min(doc.fragmentos_total, count ?? 0);
  const terminado = listos >= doc.fragmentos_total;
  let reemplazado: string | null = null;
  if (terminado) {
    if (doc.reemplaza_a) {
      const { data: viejo } = await admin().from("documentos").delete().eq("id", doc.reemplaza_a).eq("user_id", dep.userId).select("titulo");
      reemplazado = viejo?.[0]?.titulo ?? null;
    }
    await admin().from("documentos").update({ estado: "listo", fragmentos_listos: doc.fragmentos_total, actualizado: new Date().toISOString() }).eq("id", documentoId);
  } else {
    await admin().from("documentos").update({ fragmentos_listos: listos, actualizado: new Date().toISOString() }).eq("id", documentoId);
  }
  return { listos: terminado ? doc.fragmentos_total : listos, total: doc.fragmentos_total, estado: terminado ? "listo" : "cargando", reemplazado };
}

export async function listarDocumentos(userId: string) {
  const { data, error } = await admin().from("documentos")
    .select("id, titulo, tipo, archivo, paginas, fragmentos_total, fragmentos_listos, estado, creado").eq("user_id", userId).order("creado", { ascending: false });
  if (error) throw new Error("documentos: " + error.message);
  return data ?? [];
}

export async function borrarDocumento(userId: string, id: number): Promise<boolean> {
  const { data, error } = await admin().from("documentos").delete().eq("id", id).eq("user_id", userId).select("id");
  if (error) throw new Error("borrar documento: " + error.message);
  return !!data?.length;
}

// ---------------------------------------------------------------------
// Búsqueda
// ---------------------------------------------------------------------
export interface Cita { documento: string; tipo: string; pagina: number; texto: string; similitud: number }

export async function buscarEnDocumentos(
  dep: DepsDocumentos, consulta: string, op: { limite?: number; umbral?: number; documentoId?: number } = {},
): Promise<Cita[]> {
  await dep.contarEmb(1);
  const [vector] = await vectoresDe(dep.emb, [dep.seud.ocultar(consulta)], "consulta");
  const { data, error } = await admin().rpc("buscar_fragmentos", {
    p_user: dep.userId, p_embedding: vectorTexto(vector), p_limite: op.limite ?? 5,
    p_umbral: op.umbral ?? Number(Deno.env.get("DOCUMENTOS_UMBRAL") ?? 0.55), p_documento: op.documentoId ?? null,
  });
  if (error) throw new Error("buscar_fragmentos: " + error.message);
  const c = await claves();
  const res: Cita[] = [];
  for (const f of (data ?? []) as { titulo: string; tipo: string; pagina: number; texto: string; similitud: number }[]) {
    try {
      res.push({ documento: f.titulo, tipo: f.tipo, pagina: f.pagina, texto: await descifrar(c, f.texto), similitud: Math.round(f.similitud * 100) / 100 });
    } catch {
      console.error("Fragmento ilegible en", f.titulo, "página", f.pagina);
    }
  }
  return res;
}
