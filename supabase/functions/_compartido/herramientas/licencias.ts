// =====================================================================
// J.A.R.V.I.S. · Herramienta de licencias del personal
// Autor: Maldonado Jorge Matias
//
//   consultar_licencias (lectura)
//     "¿quién está de licencia el 15 de enero?"   → fecha
//     "¿cuándo vuelve Pérez?" / "¿cuántos días le quedan?" → persona
//     "¿quién sale de licencia en febrero?"       → desde + hasta
//
// Respuestas EXACTAS sobre el cronograma vigente (nada se adivina).
// Los nombres vuelven al modelo convertidos en códigos [PERSONA_n]:
// figuran en "Nombres protegidos", así que el seudonimizador los oculta.
// =====================================================================

import { coincidencias, mejorUnico } from "../coincidencias.ts";
import { cronogramaVigente, enFecha, enRango, type PersonaCronograma } from "../licencias.ts";
import { hoyLocal, sumarDias } from "../tiempo.ts";
import type { Herramienta } from "./tipos.ts";

const FECHA = { type: "string", minLength: 10, maxLength: 10, description: "AAAA-MM-DD" } as const;

const textoPersona = (p: PersonaCronograma) => {
  const t = p.nombre.split(" ");
  return [p.nombre, [...t.slice(1), t[0]].join(" ")].join(" · ");
};

export const consultarLicencias: Herramienta = {
  nombre: "consultar_licencias",
  descripcion:
    "Consulta el cronograma de licencias (vacaciones) del personal. Con 'fecha': quién está de licencia ese día y cuánta gente queda " +
    "por guardia. Con 'persona': sus fechas de licencia, cuándo vuelve y sus días disponibles, usados y restantes. Con 'desde' y " +
    "'hasta': quién tiene licencia en ese período. Sin parámetros: hoy.",
  nivel: "lectura",
  estado: "CONSULTANDO LICENCIAS",
  parametros: {
    type: "object",
    properties: {
      fecha: FECHA,
      persona: { type: "string", minLength: 2, maxLength: 120, description: "Nombre, apellido o código [PERSONA_n]." },
      desde: FECHA,
      hasta: FECHA,
      guardia: { type: "string", minLength: 1, maxLength: 3, description: "Filtrar por guardia (A, B, C…)." },
    },
  },
  async ejecutar(a, ctx) {
    const todo = await cronogramaVigente(ctx.userId);
    if (!todo) return { error: "Todavía no hay un cronograma de licencias cargado: se carga desde la pantalla Documentos." };
    const g = (a.guardia as string | undefined)?.toUpperCase();
    const c = g ? todo.filter((p) => p.guardia === g) : todo;
    const minimo = ctx.ajustes.licencias_minimo ?? 0;
    const hoy = hoyLocal(ctx.ajustes.zona_horaria);
    const valida = (f: unknown) => typeof f === "string" && /^\d{4}-\d{2}-\d{2}$/.test(f) && !isNaN(Date.parse(f));
    for (const k of ["fecha", "desde", "hasta"]) if (a[k] !== undefined && !valida(a[k])) return { error: `la ${k} debe tener la forma AAAA-MM-DD` };

    if (a.persona) {
      const consulta = a.persona as string;
      const p = mejorUnico(c, textoPersona, consulta);
      if (!p) {
        const parecidos = coincidencias(c, textoPersona, consulta, 0.4).slice(0, 4).map((x) => x.nombre);
        return parecidos.length > 1
          ? { error: "Hay varias personas con ese nombre en el cronograma; preguntá cuál.", opciones: parecidos }
          : { error: "No encuentro a esa persona en el cronograma vigente." };
      }
      const actual = p.franjas.find((f) => f.desde <= hoy && f.hasta >= hoy);
      const proxima = p.franjas.find((f) => f.desde > hoy);
      return {
        hoy,
        persona: p.nombre,
        guardia: p.guardia,
        dias_disponibles: p.disponibles, dias_usados: p.usados, dias_restantes: p.restantes,
        franjas: p.franjas,
        esta_de_licencia_hoy: !!actual,
        ...(actual ? { vuelve: sumarDias(actual.hasta, 1) } : {}),
        proxima_licencia: proxima ?? null,
        indicacion: "'vuelve' es el día siguiente al último día de licencia. Decí las fechas en palabras ('el 13 de enero').",
      };
    }
    if (a.desde || a.hasta) {
      const desde = (a.desde as string) ?? hoy, hasta = (a.hasta as string) ?? desde;
      if (hasta < desde) return { error: "el período termina antes de empezar" };
      const lista = enRango(c, desde, hasta);
      return { desde, hasta, cantidad: lista.length, licencias: lista.slice(0, 60) };
    }
    const fecha = (a.fecha as string) ?? hoy;
    return {
      hoy,
      ...enFecha(c, fecha, minimo),
      ...(minimo ? {} : { nota: "No hay un mínimo de personal configurado: no se puede decir si una guardia queda corta." }),
    };
  },
};
