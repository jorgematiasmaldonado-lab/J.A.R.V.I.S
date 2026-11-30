// =====================================================================
// J.A.R.V.I.S. · Nombres protegidos (tabla `seudonimos`, cifrada)
// Autor: Maldonado Jorge Matias
//
// Única puerta de entrada a la tabla: el servidor descifra al leer y
// cifra al guardar. La app nunca ve la clave ni escribe la tabla.
// Las filas anteriores a la Fase 3B (en texto plano) se cifran solas la
// primera vez que se leen.
// =====================================================================

import { type Claves, cifrar, derivarClaves, descifrar, ErrorCifrado, estaCifrado, huella } from "./cifrado.ts";
import { admin } from "./seguridad.ts";
import type { EntradaSeudonimo } from "./seudonimizar.ts";

export class ErrorSeudonimos extends Error {
  constructor(public codigo: "duplicado" | "en_uso" | "no_existe" | "configuracion", mensaje: string) { super(mensaje); }
}

export interface Seudonimo extends EntradaSeudonimo {
  alias: string[];
  origen: "manual" | "cronograma";
}

let _claves: Promise<Claves> | null = null;
/** Claves derivadas de la clave maestra de Vault (se piden una vez por instancia). */
export function claves(): Promise<Claves> {
  if (!_claves) {
    _claves = (async () => {
      const { data, error } = await admin().rpc("clave_datos");
      if (error || !data) throw new ErrorSeudonimos("configuracion", "falta la clave de cifrado en Vault (migración de la Fase 3B)");
      return await derivarClaves(String(data));
    })();
    _claves.catch(() => { _claves = null; });
  }
  return _claves;
}

/** Solo para pruebas: inyecta claves sin pasar por la base. */
export function usarClavesDePrueba(c: Claves | null): void {
  _claves = c ? Promise.resolve(c) : null;
}

interface Fila { id: number; tipo: EntradaSeudonimo["tipo"]; valor: string; alias: string[] | null; cifrado: boolean; origen: string }

/** Lista completa y descifrada. Cifra de paso las filas viejas. */
export async function cargarSeudonimos(userId: string): Promise<Seudonimo[]> {
  const { data, error } = await admin().from("seudonimos").select("id, tipo, valor, alias, cifrado, origen").eq("user_id", userId);
  if (error) throw new Error("nombres protegidos: " + error.message);
  const c = await claves();
  const lista: Seudonimo[] = [];
  const pendientes: Fila[] = [];
  for (const f of (data ?? []) as Fila[]) {
    try {
      const enClaro = f.cifrado || estaCifrado(f.valor);
      lista.push({
        id: f.id, tipo: f.tipo, origen: f.origen === "cronograma" ? "cronograma" : "manual",
        valor: enClaro ? await descifrar(c, f.valor) : f.valor,
        alias: enClaro ? await Promise.all((f.alias ?? []).map((a) => descifrar(c, a))) : (f.alias ?? []),
      });
      if (!enClaro) pendientes.push(f);
    } catch (e) {
      if (e instanceof ErrorCifrado) { console.error("Nombre protegido ilegible, id", f.id); continue; }
      throw e;
    }
  }
  // Migración perezosa: lo que estaba en texto plano se cifra ahora
  for (const f of pendientes) {
    const cambios = {
      valor: await cifrar(c, f.valor),
      alias: await Promise.all((f.alias ?? []).map((a) => cifrar(c, a))),
      huella: await huella(c, f.tipo, f.valor),
      cifrado: true,
    };
    let { error: e } = await admin().from("seudonimos").update(cambios).eq("id", f.id).eq("cifrado", false);
    // Dos filas viejas con el mismo nombre: se cifra igual, sin huella
    if (e?.code === "23505") ({ error: e } = await admin().from("seudonimos").update({ ...cambios, huella: null }).eq("id", f.id));
    if (e) console.error("No se pudo cifrar el nombre", f.id, e.message);
  }
  return lista;
}

/** Guarda un nombre nuevo. Si ya existía (misma huella), devuelve el existente. */
export async function guardarSeudonimo(
  userId: string,
  n: { tipo: EntradaSeudonimo["tipo"]; valor: string; alias?: string[]; origen?: "manual" | "cronograma" },
): Promise<{ id: number; existia: boolean }> {
  const c = await claves();
  const h = await huella(c, n.tipo, n.valor);
  const { data: previo } = await admin().from("seudonimos").select("id").eq("user_id", userId).eq("tipo", n.tipo).eq("huella", h).maybeSingle();
  if (previo) return { id: previo.id as number, existia: true };
  const { data, error } = await admin().from("seudonimos").insert({
    user_id: userId, tipo: n.tipo, cifrado: true, huella: h, origen: n.origen ?? "manual",
    valor: await cifrar(c, n.valor.trim()),
    alias: await Promise.all((n.alias ?? []).map((a) => cifrar(c, a.trim()))),
  }).select("id").single();
  if (error?.code === "23505") {
    const { data: otra } = await admin().from("seudonimos").select("id").eq("user_id", userId).eq("tipo", n.tipo).eq("huella", h).single();
    return { id: otra!.id as number, existia: true };
  }
  if (error) throw new Error("guardar nombre protegido: " + error.message);
  return { id: data.id as number, existia: false };
}

/** Cambia los apodos de un nombre (se guardan cifrados). */
export async function cambiarAlias(userId: string, id: number, alias: string[]): Promise<void> {
  const c = await claves();
  const { error } = await admin().from("seudonimos")
    .update({ alias: await Promise.all(alias.map((a) => cifrar(c, a.trim()))) }).eq("id", id).eq("user_id", userId);
  if (error) throw new Error("cambiar apodos: " + error.message);
}

export async function borrarSeudonimo(userId: string, id: number): Promise<void> {
  const { data, error } = await admin().from("seudonimos").delete().eq("id", id).eq("user_id", userId).select("id");
  if (error?.code === "23503") {
    throw new ErrorSeudonimos("en_uso", "ese nombre figura en el cronograma de licencias; se borra al borrar el cronograma");
  }
  if (error) throw new Error("borrar nombre protegido: " + error.message);
  if (!data?.length) throw new ErrorSeudonimos("no_existe", "ese nombre ya no existe");
}
