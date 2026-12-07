// =====================================================================
// J.A.R.V.I.S. · Contactos: Google + celular, mezclados (Fase 4E)
// Autor: Maldonado Jorge Matias
//
// Los contactos del celular (teléfono y SIM) NO se suben a Supabase: la
// app manda solo los que coinciden con lo que dijo el dueño (máximo 10,
// nombre y teléfonos), se usan en esa consulta y se olvidan.
// Se mezclan con los de Google sin repetir (mismo número o mismo nombre).
// =====================================================================

import { listarContactos, type Contacto } from "./google-datos.ts";
import { permisosGoogle } from "./google.ts";
import { limpiar } from "./github.ts";
import type { EntradaSeudonimo } from "./seudonimizar.ts";

export type ContactoMixto = Contacto & { origen: "google" | "celular" };

export const MAX_CONTACTOS_CELULAR = 10;
/** Los códigos de los contactos del celular van desde acá (no chocan con la tabla de nombres protegidos). */
const BASE_CODIGO = 900_001;

/** Limpia lo que manda la app (ya validado por esquema) y descarta lo vacío. */
export function contactosDelCelular(crudos: { nombre: string; telefonos?: string[] }[] | undefined): Contacto[] {
  return (crudos ?? []).slice(0, MAX_CONTACTOS_CELULAR).map((c) => ({
    nombre: limpiar(c.nombre, 120),
    telefonos: (c.telefonos ?? []).map((t) => limpiar(t, 40)).filter((t) => /\d{6,}/.test(t.replace(/\D/g, ""))).slice(0, 5),
    emails: [],
  })).filter((c) => c.nombre.length >= 2);
}

/** Para el seudonimizador: los nombres del celular también llegan a Gemini como [PERSONA_n]. */
export function entradasSeudonimo(lista: Contacto[]): EntradaSeudonimo[] {
  return lista.map((c, i) => ({ id: BASE_CODIGO + i, tipo: "PERSONA", valor: c.nombre }));
}

const digitos = (t: string) => t.replace(/\D/g, "").slice(-8);
const nombrePlano = (n: string) => n.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Mezcla sin repetidos: mismo número (últimos 8 dígitos) o mismo nombre = la misma persona. */
export function mezclar(google: Contacto[], celular: Contacto[]): ContactoMixto[] {
  // Copias: la lista de Google viene de una caché y no se toca
  const res: ContactoMixto[] = google.map((c) => ({ ...c, telefonos: [...c.telefonos], origen: "google" as const }));
  for (const c of celular) {
    const numeros = new Set(c.telefonos.map(digitos).filter((d) => d.length >= 6));
    const igual = res.find((g) => nombrePlano(g.nombre) === nombrePlano(c.nombre) || g.telefonos.some((t) => numeros.has(digitos(t))));
    if (igual) {
      // Suma los números que Google no tenía
      for (const t of c.telefonos) if (!igual.telefonos.some((x) => digitos(x) === digitos(t))) igual.telefonos.push(t);
      continue;
    }
    res.push({ ...c, origen: "celular" });
  }
  return res;
}

/**
 * Todos los contactos que Jarvis puede ver en esta consulta. Si Google no
 * está conectado (o falla), quedan igual los del celular.
 */
export async function contactosDisponibles(userId: string, celular: Contacto[] = []): Promise<{ lista: ContactoMixto[]; google: boolean }> {
  let google: Contacto[] = [];
  let conGoogle = false;
  try {
    if ((await permisosGoogle(userId)).contactos) { google = await listarContactos(userId); conGoogle = true; }
  } catch (e) {
    if (!celular.length) throw e;
    console.error("Contactos de Google no disponibles:", (e as Error).message);
  }
  return { lista: mezclar(google, celular), google: conGoogle };
}
