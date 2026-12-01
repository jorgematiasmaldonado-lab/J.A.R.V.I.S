// =====================================================================
// J.A.R.V.I.S. · Herramienta del personal de Gestión de Personal ETAC
// Autor: Maldonado Jorge Matias
//
//   consultar_personal_etac (lectura)
//     "¿cuántas horas extras tiene Acosta?", "¿y la Guardia A?"
//     "¿a quién se le vencen francos este mes?", "¿quién está con carpeta hoy?"
//
// Datos tal cual los calcula ETAC (no se recalcula nada). Los nombres se
// protegen ANTES de devolverlos: el modelo solo ve [PERSONA_n].
// La salud solo se incluye si el dueño la activó en Ajustes.
// =====================================================================

import { coincidencias, mejorUnico } from "../coincidencias.ts";
import { leerEtac, marcarConectado, type PersonaEtac, protegerNombres } from "../etac.ts";
import { hoyLocal, sumarDias } from "../tiempo.ts";
import type { Herramienta } from "./tipos.ts";

/** 1530 min → "25 h 30 min" */
export function horasTexto(min: number): string {
  const h = Math.floor(Math.abs(min) / 60), m = Math.abs(min) % 60;
  return `${min < 0 ? "-" : ""}${h} h${m ? ` ${m} min` : ""}`;
}

const textoPersona = (p: PersonaEtac) => {
  const t = p.nombre.split(" ");
  return `${p.nombre} · ${[...t.slice(1), t[0]].join(" ")}`;
};

function ficha(p: PersonaEtac, salud: boolean, hoy: string) {
  return {
    persona: p.nombre, guardia: p.guardia, cargo: p.cargo || null,
    horas_extras: horasTexto(p.horas_min), horas_min: p.horas_min,
    francos: p.francos,
    licencia_anual: p.licencia_anual,
    ...(salud && p.salud ? {
      salud: {
        hoy: p.salud.episodios.filter((e) => e.desde <= hoy && e.hasta >= hoy).map((e) => ({ tipo: e.tipo, desde: e.desde, hasta: e.hasta, vuelve: sumarDias(e.hasta, 1) })),
        ultimos_90_dias: p.salud.episodios,
        dias_de_carpeta_en_la_carrera: `${p.salud.dias_carrera} de ${p.salud.tope_carrera}`,
      },
    } : {}),
  };
}

export const consultarPersonalEtac: Herramienta = {
  nombre: "consultar_personal_etac",
  descripcion:
    "Datos del personal en la app Gestión de Personal ETAC (solo lectura): horas extras acumuladas, francos (disponibles, vencidos, " +
    "próximos a vencer), licencia anual y, si está habilitado, carpetas médicas, licencias médicas y ART. Con 'persona': su ficha. " +
    "Con 'guardia': la guardia completa. Sin parámetros: un panorama (más horas, francos por vencer y vencidos, ausentes por salud hoy).",
  nivel: "lectura",
  estado: "CONSULTANDO ETAC",
  parametros: {
    type: "object",
    properties: {
      persona: { type: "string", minLength: 2, maxLength: 120, description: "Nombre, apellido o código [PERSONA_n]." },
      guardia: { type: "string", minLength: 1, maxLength: 3, description: "A, B, C…" },
      dias_vencimiento: { type: "integer", minimum: 1, maximum: 120, description: "Francos que vencen en los próximos N días (por defecto 30)." },
    },
  },
  async ejecutar(a, ctx) {
    const datos = await leerEtac();
    await marcarConectado(ctx.userId);
    // Primero se protegen los nombres (y el seudonimizador de esta charla los aprende)
    await protegerNombres(ctx.userId, datos.personas, ctx.seud);
    const salud = !!ctx.ajustes.etac_salud;
    const hoy = hoyLocal(ctx.ajustes.zona_horaria);
    const g = (a.guardia as string | undefined)?.toUpperCase();
    const base = {
      fuente: "Gestión de Personal ETAC (solo lectura)",
      datos_actualizados: datos.actualizado,
      ...(salud ? {} : { nota_salud: "Los datos de salud están desactivados en Ajustes." }),
      indicacion: "Respondé con estos datos tal cual (los calcula ETAC). Mencioná que son según la última sincronización de ETAC si es relevante.",
    };

    if (a.persona) {
      const lista = g ? datos.personas.filter((p) => p.guardia === g) : datos.personas;
      const p = mejorUnico(lista, textoPersona, a.persona as string);
      if (!p) {
        const parecidos = coincidencias(lista, textoPersona, a.persona as string, 0.4).slice(0, 4).map((x) => x.nombre);
        return parecidos.length > 1 ? { error: "Hay varias personas parecidas en ETAC; preguntá cuál.", opciones: parecidos } : { error: "No encuentro a esa persona en ETAC." };
      }
      return { ...base, ...ficha(p, salud, hoy) };
    }

    const lista = g ? datos.personas.filter((p) => p.guardia === g) : datos.personas;
    if (g && !lista.length) return { error: `No hay personal de la guardia ${g} en ETAC.` };
    const limite = sumarDias(hoy, (a.dias_vencimiento as number | undefined) ?? 30);
    const porVencer = lista.filter((p) => p.francos.proximo_a_vencer && p.francos.proximo_a_vencer.vence >= hoy && p.francos.proximo_a_vencer.vence <= limite)
      .map((p) => ({ persona: p.nombre, guardia: p.guardia, vence: p.francos.proximo_a_vencer!.vence, tipo: p.francos.proximo_a_vencer!.tipo, disponibles: p.francos.disponibles }))
      .sort((x, y) => x.vence.localeCompare(y.vence));
    const panorama = {
      ...base,
      ...(g ? { guardia: g } : {}),
      personas: lista.length,
      horas_extras_total: horasTexto(lista.reduce((s, p) => s + p.horas_min, 0)),
      mas_horas: [...lista].sort((x, y) => y.horas_min - x.horas_min).slice(0, 5).filter((p) => p.horas_min > 0)
        .map((p) => ({ persona: p.nombre, guardia: p.guardia, horas: horasTexto(p.horas_min) })),
      francos_disponibles_total: lista.reduce((s, p) => s + p.francos.disponibles, 0),
      francos_por_vencer: porVencer.slice(0, 15),
      con_francos_vencidos: lista.filter((p) => p.francos.vencidos > 0).map((p) => ({ persona: p.nombre, guardia: p.guardia, vencidos: p.francos.vencidos })).slice(0, 15),
      ...(salud ? {
        ausentes_por_salud_hoy: lista.flatMap((p) => (p.salud?.episodios ?? []).filter((e) => e.desde <= hoy && e.hasta >= hoy)
          .map((e) => ({ persona: p.nombre, guardia: p.guardia, tipo: e.tipo, hasta: e.hasta, vuelve: sumarDias(e.hasta, 1), certificado_presentado: e.certificado_presentado }))),
      } : {}),
      ...(g ? { detalle: lista.slice(0, 40).map((p) => ({ persona: p.nombre, horas: horasTexto(p.horas_min), francos: p.francos.disponibles, vencidos: p.francos.vencidos })) } : {}),
    };
    return panorama;
  },
};
