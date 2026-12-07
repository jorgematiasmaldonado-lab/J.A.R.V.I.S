// =====================================================================
// J.A.R.V.I.S. · Herramienta: preparar un mensaje de WhatsApp
// Autor: Maldonado Jorge Matias
//
//   preparar_whatsapp (sensible) "Mandale a Gómez que llego tarde"
//
// Nivel SENSIBLE: el modelo solo PROPONE. Se busca el contacto en Google
// y en el celular (Fase 4E),
// se arma la tarjeta (a quién, a qué número y el texto exacto) y recién
// cuando el dueño toca Confirmar se abre WhatsApp con el mensaje escrito.
// El envío final lo hace la persona en WhatsApp: Jarvis nunca envía solo.
// =====================================================================

import { coincidencias, mejorUnico } from "../coincidencias.ts";
import { contactosDisponibles } from "../contactos.ts";
import { permisosGoogle } from "../google.ts";
import { motivoProhibido } from "../memoria.ts";
import { numeroLegible, numeroWhatsapp } from "../whatsapp.ts";
import { textoContacto } from "./google-datos.ts";
import type { Herramienta } from "./tipos.ts";

export const prepararWhatsapp: Herramienta = {
  nombre: "preparar_whatsapp",
  descripcion: "Prepara un mensaje de WhatsApp para un contacto del usuario. NO lo envía: deja una tarjeta para que " +
    "el usuario confirme, y al confirmar se abre WhatsApp con el texto listo para que él lo envíe.",
  nivel: "sensible",
  estado: "PREPARANDO WHATSAPP",
  parametros: {
    type: "object",
    properties: {
      contacto: { type: "string", minLength: 2, maxLength: 120, description: "Nombre del contacto, código [PERSONA_n] o número de teléfono." },
      mensaje: { type: "string", minLength: 1, maxLength: 1000, description: "El texto exacto del mensaje, escrito en primera persona como si lo escribiera el usuario." },
    },
    required: ["contacto", "mensaje"],
  },
  async proponer(a, ctx) {
    const mensaje = (a.mensaje as string).trim();
    const motivo = motivoProhibido(mensaje);
    if (motivo) return { nada: `No preparo ese mensaje: ${motivo}. Ese tipo de datos no se manda por WhatsApp.` };
    const contacto = (a.contacto as string).trim();

    let nombre: string, telefono: string | undefined;
    if (/^[+\d][\d\s()-]{7,}$/.test(contacto)) {
      nombre = contacto;
      telefono = contacto;
    } else {
      const celular = ctx.contactosCelular ?? [];
      if (!celular.length && !(await permisosGoogle(ctx.userId)).contactos) {
        return { nada: "No tengo permiso para leer sus contactos: conecte Google en Ajustes marcando Contactos, active los contactos del celular en la app, o dígame el número." };
      }
      const lista = (await contactosDisponibles(ctx.userId, celular)).lista.filter((c) => c.telefonos.length);
      const elegido = mejorUnico(lista, textoContacto, contacto);
      if (!elegido) {
        const parecidos = coincidencias(lista, textoContacto, contacto).slice(0, 4).map((c) => c.nombre);
        return {
          nada: parecidos.length
            ? `Hay más de un contacto parecido (${parecidos.join(", ")}). Pregúntele a cuál.`
            : "No encuentro ese contacto con teléfono en sus contactos. Pídale el nombre completo o el número.",
        };
      }
      nombre = elegido.nombre;
      telefono = elegido.telefonos.find((t) => numeroWhatsapp(t)) ?? elegido.telefonos[0];
    }
    const numero = telefono ? numeroWhatsapp(telefono) : null;
    if (!numero) {
      return { nada: "El número de ese contacto está incompleto (le falta la característica). Pídale el número completo." };
    }
    return {
      tipo: "enviar_whatsapp",
      resumen: `Abrir WhatsApp con un mensaje para ${nombre}`,
      detalle: [`Número: ${numeroLegible(numero)}`, `Mensaje: «${mensaje}»`, "Usted lo envía en WhatsApp: Jarvis no lo manda solo."],
      datos: { numero, mensaje },
    };
  },
};
