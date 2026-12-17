// =====================================================================
// J.A.R.V.I.S. · Registro de herramientas y ejecución controlada
// Autor: Maldonado Jorge Matias
//
// Agregar una herramienta = crear su módulo y sumarla a REGISTRO.
// Toda ejecución pasa por acá: valida parámetros, aplica el nivel de
// permiso y deja el registro en `actividad`.
//   lectura / escritura → se ejecutan
//   sensible            → solo se PROPONEN: tarjeta Confirmar / Cancelar
// =====================================================================

import { proponer } from "../confirmaciones.ts";
import { ErrorLLM } from "../llm/tipos.ts";
import { ErrorMemoria } from "../memoria.ts";
import { registrarActividad } from "../seguridad.ts";
import { ErrorValidacion, validar } from "../validar.ts";
import type { DeclaracionHerramienta } from "../llm/tipos.ts";
import { clima } from "./clima.ts";
import { buscarRecuerdos, guardarRecuerdo, olvidarRecuerdo } from "./memoria.ts";
import {
  borrarTarea, cancelarRecordatorio, completarTarea, crearProyecto, crearRecordatorio, crearTarea, listarRecordatorios, listarTareas,
} from "./organizacion.ts";
import { anotarParaClaude, estadoProyecto, listarProyectos } from "./proyectos.ts";
import { noticias } from "./noticias.ts";
import { buscarWikipediaHerramienta, cotizacionDolar, leerPaginaHerramienta } from "./internet.ts";
import { ErrorInternet } from "../internet.ts";
import { consultarLicencias } from "./licencias.ts";
import { buscarDocumentos } from "./documentos.ts";
import { buscarContacto, buscarDrive, leerDrive } from "./google-datos.ts";
import { consultarPersonalEtac } from "./etac.ts";
import { prepararWhatsapp } from "./whatsapp.ts";
import { estadoGuardian } from "./guardian.ts";
import { estadoCodigo } from "./codigo.ts";
import { estadoBases } from "./bases.ts";
import { estadoIncidentes, proponerMedida } from "./incidentes.ts";
import { ErrorEtac } from "../etac.ts";
import { ErrorDocumentos } from "../documentos.ts";
import { ErrorGitHub } from "../github.ts";
import { crearEvento, listarEventos } from "./agenda.ts";
import { ErrorGoogle } from "../google.ts";
import type { Contexto, Herramienta } from "./tipos.ts";

const REGISTRO: Herramienta[] = [
  clima,
  guardarRecuerdo, buscarRecuerdos, olvidarRecuerdo,
  crearTarea, listarTareas, completarTarea, borrarTarea,
  crearProyecto, listarProyectos,
  crearRecordatorio, listarRecordatorios, cancelarRecordatorio,
  listarEventos, crearEvento,
  estadoProyecto, anotarParaClaude, noticias,
  buscarWikipediaHerramienta, cotizacionDolar, leerPaginaHerramienta,
  consultarLicencias, buscarDocumentos,
  buscarDrive, leerDrive, buscarContacto,
  consultarPersonalEtac,
  prepararWhatsapp,
  estadoGuardian, estadoCodigo, estadoBases, estadoIncidentes, proponerMedida,
];

/** Herramientas cuyos parámetros son datos personales: en la auditoría va solo el tamaño. */
const PARAMETROS_PRIVADOS = new Set([
  "guardar_memoria", "buscar_memorias", "crear_tarea", "completar_tarea", "crear_proyecto", "crear_recordatorio", "crear_evento",
  "anotar_para_claude", "leer_pagina", "consultar_licencias", "buscar_en_documentos", "buscar_en_drive", "buscar_contacto", "consultar_personal_etac",
]);
const POR_NOMBRE = new Map(REGISTRO.map((h) => [h.nombre, h]));

/**
 * Fase 4B-2: con el celular bloqueado, cualquiera cerca puede hablarle a Jarvis.
 * Solo quedan las herramientas generales, sin datos personales.
 * Crear recordatorios sí (decisión del dueño): escribe, pero no muestra nada.
 */
export const HERRAMIENTAS_BLOQUEADO: ReadonlySet<string> = new Set(["obtener_clima", "noticias", "crear_recordatorio"]);

export function declaraciones(bloqueado = false): DeclaracionHerramienta[] {
  return REGISTRO.filter((h) => !bloqueado || HERRAMIENTAS_BLOQUEADO.has(h.nombre))
    .map((h) => ({ name: h.nombre, description: h.descripcion, parameters: h.parametros }));
}

export function estadoDe(nombre: string): string {
  return POR_NOMBRE.get(nombre)?.estado ?? "PROCESANDO";
}

/** Mensaje de error apto para mostrar (los errores internos no se detallan). */
function mensajeDeError(e: unknown): string {
  if (e instanceof ErrorMemoria || e instanceof ErrorLLM || e instanceof ErrorValidacion || e instanceof ErrorGoogle || e instanceof ErrorGitHub || e instanceof ErrorDocumentos || e instanceof ErrorEtac || e instanceof ErrorInternet) return e.message;
  const msg = (e as Error)?.message ?? "";
  // Los errores de herramientas propias (p. ej. clima) ya vienen redactados para el usuario
  if (/^(no |el servicio|la ciudad|no tengo|fecha|esa |alcanzamos|se agotó)/i.test(msg)) return msg;
  console.error("Error en herramienta:", msg);
  return "tuve un problema interno con esa función";
}

/** Ejecuta una herramienta pedida por el modelo. Nunca lanza: devuelve { error } para que el modelo lo explique. */
export async function ejecutarHerramienta(
  nombre: string, argsCrudos: Record<string, unknown>, ctx: Contexto,
): Promise<Record<string, unknown>> {
  const h = POR_NOMBRE.get(nombre);
  if (!h) return { error: "Herramienta desconocida" };
  // Segunda barrera: aunque el modelo la pida, con el celular bloqueado no se ejecuta
  if (ctx.bloqueado && !HERRAMIENTAS_BLOQUEADO.has(nombre)) return { error: "no disponible con el celular bloqueado: pida que lo desbloquee" };

  let args: Record<string, unknown>;
  try {
    args = validar(argsCrudos, h.parametros) as Record<string, unknown>;
  } catch (e) {
    const msg = e instanceof ErrorValidacion ? e.message : "parámetros inválidos";
    await registrarActividad(ctx.userId, { tipo: "herramienta", herramienta: nombre, ok: false, canal: ctx.canal, resultado: { error: msg } });
    return { error: msg };
  }

  // ---- Sensibles: solo se proponen ------------------------------------
  if (h.nivel === "sensible") {
    if (!h.proponer) return { error: "Esta acción todavía no está habilitada." };
    try {
      const p = await h.proponer(args, ctx);
      if ("nada" in p) return { resultado: p.nada };
      const accion = await proponer(ctx.userId, p, ctx.canal);
      ctx.onConfirmacion?.(accion);
      return {
        estado: "pendiente_de_confirmacion",
        resumen: p.resumen,
        detalle: p.detalle,
        instruccion: "Todavía NO se hizo. El usuario tiene que tocar Confirmar en la tarjeta de la pantalla.",
      };
    } catch (e) {
      const msg = mensajeDeError(e);
      await registrarActividad(ctx.userId, { tipo: "herramienta", herramienta: nombre, ok: false, canal: ctx.canal, resultado: { error: msg } });
      return { error: msg };
    }
  }

  // ---- Lectura y escritura ---------------------------------------------
  if (!h.ejecutar) return { error: "Herramienta mal configurada" };
  try {
    const res = await h.ejecutar(args, ctx);
    await registrarActividad(ctx.userId, {
      tipo: "herramienta", herramienta: nombre, ok: true, canal: ctx.canal,
      // Los parámetros de memoria son datos personales: se registra solo su tamaño
      parametros: PARAMETROS_PRIVADOS.has(nombre) ? { largo: JSON.stringify(args).length } : args,
      resultado: PARAMETROS_PRIVADOS.has(nombre) ? { ok: !("error" in res) } : resumir(res),
    });
    return res;
  } catch (e) {
    const msg = mensajeDeError(e);
    await registrarActividad(ctx.userId, { tipo: "herramienta", herramienta: nombre, ok: false, canal: ctx.canal, resultado: { error: msg } });
    return { error: msg };
  }
}

/** Guarda un resultado acotado en la auditoría (máx. ~2 KB). */
function resumir(res: unknown): unknown {
  const s = JSON.stringify(res);
  return s.length <= 2000 ? res : { recortado: s.slice(0, 2000) };
}

export type { Contexto } from "./tipos.ts";
