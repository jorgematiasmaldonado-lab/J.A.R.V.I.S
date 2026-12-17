// =====================================================================
// J.A.R.V.I.S. · Edge Function "jarvis-acciones"
// Autor: Maldonado Jorge Matias
//
// Lo que la app hace "a mano" y no puede hacer directo en la base:
//   memoria_crear    { texto, categoria }        (calcula el vector)
//   memoria_editar   { id, texto, categoria }    (recalcula el vector)
//   perfil_guardar   { texto }
//   confirmar        { id }   ← única forma de ejecutar una acción sensible
//   cancelar         { id }
//   tarea_crear      { titulo, vence?, prioridad? }
//   agenda_hoy       {}       eventos de hoy y mañana (Google Calendar)
//   conexiones       {}       estado de Google, Telegram y GitHub
//   telegram_codigo  {}       activa el bot y da un código de vínculo de un solo uso
//   telegram_desvincular {}
//   telegram_reactivar {}    vuelve a activar Telegram después del pánico
//   panico { confirmacion: "CERRAR" }   cierra todo (Fase 4S)
//   resumen_ahora    {}       genera (y envía) el resumen del día
//   nombres_listar / nombre_crear / nombre_borrar   nombres protegidos (cifrados)
//   licencias_cargar   { archivo, filas[] }  cronograma confirmado por el dueño
//   licencias_documentos {} · licencias_ver { id } · licencias_borrar { id }
//   documento_crear { titulo, tipo, archivo, paginas, total } · documento_fragmentos { id, fragmentos[] }
//   documentos_listar {} · documento_borrar { id }      reglamentos y manuales (Fase 3B-2)
//   guardian_guardar { id?, nombre, categoria, url, activo?, repo? } · guardian_borrar { id }   apps vigiladas (Fase 6A)
//   guardian_aprobar { id }   la versión actual pasa a ser la buena · guardian_revisar {}   barrido ya (Fase 6A-2)
//   guardian_sensor { id }   genera la contraseña del sensor y devuelve el SQL para pegar en esa app (Fase 6C-2)
//   incidente_descartar { id }   el dueño lo da por visto (vuelve solo si empeora) (Fase 7A)
//   incidente_medida { id, medida }   arma la tarjeta Confirmar de una medida del catálogo; NO la ejecuta (Fase 7B)
// Misma seguridad que jarvis-chat: CORS, JWT, email, MFA (aal2), dueño,
// límites y validación estricta. Todo queda en `actividad`.
// =====================================================================

import { ErrorConfirmacion, proponer, resolver } from "../_compartido/confirmaciones.ts";
import { armarPropuestaMedida, ErrorMedida, MEDIDAS } from "../_compartido/respuesta.ts";
import { aleatorio, Calendario, ErrorGoogle, permisosGoogle, sha256Hex } from "../_compartido/google.ts";
import { AJUSTES_POR_DEFECTO, type Ajustes, COLUMNAS_AJUSTES } from "../_compartido/herramientas/tipos.ts";
import { generarResumen } from "../_compartido/resumen.ts";
import { githubConfigurado, revisarToken } from "../_compartido/github.ts";
import { etacConfigurado, leerEtac, marcarConectado, protegerNombres } from "../_compartido/etac.ts";

/** Estado de la conexión con ETAC para Ajustes (nunca devuelve credenciales). */
async function estadoEtac(userId: string): Promise<Record<string, unknown>> {
  if (!etacConfigurado()) return { etac: false };
  try {
    const d = await leerEtac();
    await marcarConectado(userId);
    await protegerNombres(userId, d.personas);
    return { etac: true, etac_personas: d.personas.length, etac_actualizado: d.actualizado };
  } catch (e) {
    return { etac: false, etac_error: (e as Error).message };
  }
}
import {
  agregarFragmentos, borrarDocumento as borrarDocumentoLeido, crearDocumento, ErrorDocumentos, type Fragmento,
  listarDocumentos as listarDocumentosLeidos, MAX_PAGINAS, TIPOS_DOCUMENTO, type TipoDocumento,
} from "../_compartido/documentos.ts";
import { borrarSeudonimo, cargarSeudonimos, ErrorSeudonimos, guardarSeudonimo } from "../_compartido/seudonimos.ts";
import {
  borrarDocumento, ErrorLicencias, type FilaCronograma, guardarCronograma, listarDocumentos, verDocumento,
} from "../_compartido/licencias.ts";
import { configurarWebhook, ErrorTelegram, nombreDelBot, telegramConfigurado } from "../_compartido/telegram.ts";
import { describirCuando, hoyLocal, localAUtc, sumarDias, utcALocal } from "../_compartido/tiempo.ts";
import { motivoProhibido } from "../_compartido/memoria.ts";
import { aprobarSitio, borrarSitio, CATEGORIAS_GUARDIAN, type CategoriaGuardian, ErrorGuardian, guardarSitio } from "../_compartido/guardian.ts";
import { barrer } from "../_compartido/guardian-barrido.ts";
import { ErrorSensor, generarSensor } from "../_compartido/vigia-sensor.ts";
import { ejecutarPanico, esPalabraPanico, PALABRA_PANICO, textoPanico } from "../_compartido/panico.ts";
import { crearEmbeddings } from "../_compartido/llm/embeddings.ts";
import { ErrorLLM } from "../_compartido/llm/tipos.ts";
import { CATEGORIAS, type Categoria, editarMemoria, ErrorMemoria, guardarMemoria, guardarPerfil } from "../_compartido/memoria.ts";
import {
  admin, config, consumirCupo, encabezadosCors, ErrorAcceso, origenPermitido, registrarActividad, respuestaJson,
  verificarUsuario,
} from "../_compartido/seguridad.ts";
import { type EntradaSeudonimo, Seudonimizador } from "../_compartido/seudonimizar.ts";
import { ErrorValidacion, type Esquema, validar } from "../_compartido/validar.ts";

const TAMANO_MAXIMO = 8_000;
const TAMANO_MAXIMO_CRONOGRAMA = 200_000; // hasta 500 personas con sus fechas

const ESQUEMAS: Record<string, Esquema> = {
  memoria_crear: {
    type: "object",
    properties: {
      accion: { type: "string" },
      texto: { type: "string", minLength: 3, maxLength: 1000 },
      categoria: { type: "string", enum: [...CATEGORIAS] },
    },
    required: ["accion", "texto", "categoria"],
  },
  memoria_editar: {
    type: "object",
    properties: {
      accion: { type: "string" },
      id: { type: "integer", minimum: 1 },
      texto: { type: "string", minLength: 3, maxLength: 1000 },
      categoria: { type: "string", enum: [...CATEGORIAS] },
    },
    required: ["accion", "id", "texto", "categoria"],
  },
  perfil_guardar: {
    type: "object",
    properties: { accion: { type: "string" }, texto: { type: "string", maxLength: 2000 } },
    required: ["accion", "texto"],
  },
  confirmar: {
    type: "object",
    properties: { accion: { type: "string" }, id: { type: "string", minLength: 36, maxLength: 36 } },
    required: ["accion", "id"],
  },
  cancelar: {
    type: "object",
    properties: { accion: { type: "string" }, id: { type: "string", minLength: 36, maxLength: 36 } },
    required: ["accion", "id"],
  },
  tarea_crear: {
    type: "object",
    properties: {
      accion: { type: "string" },
      titulo: { type: "string", minLength: 2, maxLength: 300 },
      vence: { type: "string", minLength: 10, maxLength: 10 },
      prioridad: { type: "integer", minimum: 1, maximum: 3 },
    },
    required: ["accion", "titulo"],
  },
  agenda_hoy: { type: "object", properties: { accion: { type: "string" } }, required: ["accion"] },
  conexiones: { type: "object", properties: { accion: { type: "string" } }, required: ["accion"] },
  telegram_codigo: { type: "object", properties: { accion: { type: "string" } }, required: ["accion"] },
  telegram_desvincular: { type: "object", properties: { accion: { type: "string" } }, required: ["accion"] },
  telegram_reactivar: { type: "object", properties: { accion: { type: "string" } }, required: ["accion"] },
  panico: {
    type: "object",
    properties: { accion: { type: "string" }, confirmacion: { type: "string", minLength: 6, maxLength: 6 } },
    required: ["accion", "confirmacion"],
  },
  resumen_ahora: { type: "object", properties: { accion: { type: "string" } }, required: ["accion"] },
  nombres_listar: { type: "object", properties: { accion: { type: "string" } }, required: ["accion"] },
  nombre_crear: {
    type: "object",
    properties: {
      accion: { type: "string" },
      tipo: { type: "string", enum: ["PERSONA", "LUGAR", "ORG"] },
      valor: { type: "string", minLength: 2, maxLength: 120 },
      alias: { type: "array", maxItems: 10, items: { type: "string", minLength: 2, maxLength: 60 } },
    },
    required: ["accion", "tipo", "valor"],
  },
  nombre_borrar: {
    type: "object",
    properties: { accion: { type: "string" }, id: { type: "integer", minimum: 1 } },
    required: ["accion", "id"],
  },
  licencias_cargar: {
    type: "object",
    properties: {
      accion: { type: "string" },
      archivo: { type: "string", minLength: 1, maxLength: 120 },
      filas: {
        type: "array", maxItems: 500,
        items: {
          type: "object",
          properties: {
            nombre: { type: "string", minLength: 3, maxLength: 80 },
            guardia: { type: "string", minLength: 1, maxLength: 3 },
            disp: { type: "integer", minimum: 0, maximum: 400 },
            usados: { type: "integer", minimum: 0, maximum: 400 },
            rest: { type: "integer", minimum: -400, maximum: 400 },
            franjas: {
              type: "array", maxItems: 6,
              items: {
                type: "object",
                properties: { desde: { type: "string", minLength: 10, maxLength: 10 }, hasta: { type: "string", minLength: 10, maxLength: 10 } },
                required: ["desde", "hasta"],
              },
            },
          },
          required: ["nombre", "guardia", "franjas"],
        },
      },
    },
    required: ["accion", "archivo", "filas"],
  },
  licencias_documentos: { type: "object", properties: { accion: { type: "string" } }, required: ["accion"] },
  licencias_ver: { type: "object", properties: { accion: { type: "string" }, id: { type: "integer", minimum: 1 } }, required: ["accion", "id"] },
  licencias_borrar: { type: "object", properties: { accion: { type: "string" }, id: { type: "integer", minimum: 1 } }, required: ["accion", "id"] },
  documento_crear: {
    type: "object",
    properties: {
      accion: { type: "string" },
      titulo: { type: "string", minLength: 2, maxLength: 120 },
      tipo: { type: "string", enum: [...TIPOS_DOCUMENTO] },
      archivo: { type: "string", minLength: 1, maxLength: 120 },
      paginas: { type: "integer", minimum: 1, maximum: MAX_PAGINAS },
      total: { type: "integer", minimum: 1, maximum: 3000 },
    },
    required: ["accion", "titulo", "tipo", "archivo", "paginas", "total"],
  },
  documento_fragmentos: {
    type: "object",
    properties: {
      accion: { type: "string" },
      id: { type: "integer", minimum: 1 },
      fragmentos: {
        type: "array", maxItems: 40,
        items: {
          type: "object",
          properties: {
            orden: { type: "integer", minimum: 0, maximum: 2999 },
            pagina: { type: "integer", minimum: 1, maximum: MAX_PAGINAS },
            texto: { type: "string", minLength: 1, maxLength: 2000 },
          },
          required: ["orden", "pagina", "texto"],
        },
      },
    },
    required: ["accion", "id", "fragmentos"],
  },
  documentos_listar: { type: "object", properties: { accion: { type: "string" } }, required: ["accion"] },
  documento_borrar: { type: "object", properties: { accion: { type: "string" }, id: { type: "integer", minimum: 1 } }, required: ["accion", "id"] },
  guardian_guardar: {
    type: "object",
    properties: {
      accion: { type: "string" },
      id: { type: "integer", minimum: 1 },
      nombre: { type: "string", minLength: 2, maxLength: 40 },
      categoria: { type: "string", enum: [...CATEGORIAS_GUARDIAN] },
      url: { type: "string", minLength: 12, maxLength: 300 },
      activo: { type: "boolean" },
      repo: { type: "string", maxLength: 200 },
      registro_abierto: { type: "boolean" },
    },
    required: ["accion", "nombre", "categoria", "url"],
  },
  guardian_aprobar: { type: "object", properties: { accion: { type: "string" }, id: { type: "integer", minimum: 1 } }, required: ["accion", "id"] },
  guardian_revisar: { type: "object", properties: { accion: { type: "string" } }, required: ["accion"] },
  guardian_borrar: { type: "object", properties: { accion: { type: "string" }, id: { type: "integer", minimum: 1 } }, required: ["accion", "id"] },
  guardian_sensor: { type: "object", properties: { accion: { type: "string" }, id: { type: "integer", minimum: 1 } }, required: ["accion", "id"] },
  incidente_descartar: { type: "object", properties: { accion: { type: "string" }, id: { type: "integer", minimum: 1 } }, required: ["accion", "id"] },
  incidente_medida: {
    type: "object",
    properties: { accion: { type: "string" }, id: { type: "integer", minimum: 1 }, medida: { type: "string", enum: Object.keys(MEDIDAS) } },
    required: ["accion", "id", "medida"],
  },
};

/** Fechas reales y en orden; guardia en mayúsculas; nombre sin datos prohibidos. */
function revisarFilas(filas: FilaCronograma[]): string | null {
  const fecha = (f: string) => /^\d{4}-\d{2}-\d{2}$/.test(f) && !isNaN(Date.parse(f)) && new Date(f).toISOString().startsWith(f);
  for (const f of filas) {
    if (!/^[A-Za-z0-9]{1,3}$/.test(f.guardia)) return `guardia inválida para ${f.nombre}`;
    f.guardia = f.guardia.toUpperCase();
    if (!/^[\p{L}' .-]+$/u.test(f.nombre)) return `el nombre "${f.nombre.slice(0, 40)}" tiene caracteres no válidos`;
    const m = motivoProhibido(f.nombre);
    if (m) return `no guardo eso por seguridad: ${m}`;
    for (const fr of f.franjas) {
      if (!fecha(fr.desde) || !fecha(fr.hasta)) return `fecha inválida para ${f.nombre}`;
      if (fr.hasta < fr.desde) return `${f.nombre}: el fin de una franja es anterior al inicio`;
    }
  }
  return null;
}

async function leerAjustes(userId: string): Promise<Ajustes> {
  const { data } = await admin().from("ajustes").select(COLUMNAS_AJUSTES).eq("user_id", userId).maybeSingle();
  return { ...AJUSTES_POR_DEFECTO, ...(data ?? {}) };
}

Deno.serve(async (req) => {
  try {
    return await atender(req);
  } catch (e) {
    const msg = (e as Error).message ?? "";
    console.error("jarvis-acciones:", msg);
    const configuracion = msg.startsWith("Falta configurar");
    return new Response(JSON.stringify({ error: configuracion ? "configuracion_incompleta" : "error_interno" }), {
      status: configuracion ? 503 : 500,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
});

async function atender(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: origenPermitido(req) ? 204 : 403, headers: encabezadosCors(req) });
  }
  if (!origenPermitido(req)) return respuestaJson(req, 403, { error: "origen_no_permitido" });
  if (req.method !== "POST") return respuestaJson(req, 405, { error: "metodo_no_permitido" });

  let userId: string;
  try {
    userId = (await verificarUsuario(req, "web")).id;
  } catch (e) {
    if (e instanceof ErrorAcceso) return respuestaJson(req, e.estado, { error: e.codigo, mensaje: e.message });
    throw e;
  }

  // --- Cuerpo ------------------------------------------------------------
  let p: Record<string, unknown>;
  try {
    const crudo = await req.text();
    const limite = crudo.includes('"licencias_cargar"') || crudo.includes('"documento_fragmentos"') ? TAMANO_MAXIMO_CRONOGRAMA : TAMANO_MAXIMO;
    if (crudo.length > limite) return respuestaJson(req, 413, { error: "mensaje_demasiado_grande" });
    const json = JSON.parse(crudo);
    const esquema = ESQUEMAS[json?.accion];
    if (!esquema) return respuestaJson(req, 400, { error: "peticion_invalida", mensaje: "acción desconocida" });
    p = validar(json, esquema) as Record<string, unknown>;
  } catch (e) {
    const msg = e instanceof ErrorValidacion ? e.message : "JSON inválido";
    return respuestaJson(req, 400, { error: "peticion_invalida", mensaje: msg });
  }

  // --- Límite ------------------------------------------------------------
  const { data: aj } = await admin().from("ajustes").select("zona_horaria").eq("user_id", userId).maybeSingle();
  const zona = aj?.zona_horaria ?? "America/Argentina/Cordoba";
  const cupo = await consumirCupo(userId, "accion", config.limiteAccionesMinuto, config.limiteAccionesDia, zona);
  if (!cupo.permitido) return respuestaJson(req, 429, { error: "limite", mensaje: "Demasiadas acciones seguidas." });

  const accion = p.accion as string;
  try {
    switch (accion) {
      case "memoria_crear":
      case "memoria_editar": {
        const emb = crearEmbeddings();
        if (!emb) return respuestaJson(req, 503, { error: "configuracion_incompleta" });
        const lista = await cargarSeudonimos(userId);
        const deps = {
          userId, emb, canal: "web",
          seud: new Seudonimizador((lista ?? []) as EntradaSeudonimo[]),
          contarEmb: async () => {
            const c = await consumirCupo(userId, "emb", 60, config.limiteEmbDia, zona);
            if (!c.permitido) throw new ErrorMemoria("se alcanzó el tope diario de la memoria");
          },
        };
        if (accion === "memoria_crear") {
          const r = await guardarMemoria(deps, { texto: p.texto as string, categoria: p.categoria as Categoria, fuente: "manual" });
          await registrarActividad(userId, { tipo: "memoria", herramienta: "memoria_crear", canal: "web", resultado: r });
          return respuestaJson(req, 200, { ok: true, ...r });
        }
        await editarMemoria(deps, { id: p.id as number, texto: p.texto as string, categoria: p.categoria as Categoria });
        await registrarActividad(userId, { tipo: "memoria", herramienta: "memoria_editar", canal: "web", parametros: { id: p.id } });
        return respuestaJson(req, 200, { ok: true });
      }
      case "perfil_guardar":
        await guardarPerfil(userId, p.texto as string);
        await registrarActividad(userId, { tipo: "memoria", herramienta: "perfil_guardar", canal: "web" });
        return respuestaJson(req, 200, { ok: true });
      case "confirmar":
      case "cancelar": {
        const r = await resolver(userId, p.id as string, accion === "confirmar", "web");
        return respuestaJson(req, 200, { ok: true, ...r });
      }
      case "tarea_crear": {
        const m = motivoProhibido(p.titulo as string);
        if (m) throw new ErrorMemoria(`no lo guardo por seguridad: ${m}`);
        if (p.vence) {
          try { localAUtc(p.vence as string, zona); } catch { throw new ErrorMemoria("la fecha no es válida"); }
        }
        const { error } = await admin().from("tareas").insert({
          user_id: userId, titulo: (p.titulo as string).trim(), vence: p.vence ?? null, prioridad: p.prioridad ?? 2, canal: "web",
        });
        if (error) throw new Error("crear tarea: " + error.message);
        return respuestaJson(req, 200, { ok: true });
      }
      case "agenda_hoy": {
        const aj = await leerAjustes(userId);
        if (!aj.google_conectado) return respuestaJson(req, 200, { conectado: false, eventos: [] });
        const hoy = hoyLocal(zona);
        const eventos = await new Calendario(userId).listar(localAUtc(hoy, zona), localAUtc(sumarDias(hoy, 2), zona));
        return respuestaJson(req, 200, {
          conectado: true,
          eventos: eventos.map((e) => ({
            titulo: e.titulo, lugar: e.lugar, todoElDia: e.todoElDia,
            dia: e.todoElDia ? (e.inicio === hoy ? "hoy" : "mañana") : (utcALocal(new Date(e.inicio), zona).fecha === hoy ? "hoy" : "mañana"),
            hora: e.todoElDia ? null : utcALocal(new Date(e.inicio), zona).hora,
            cuando: e.todoElDia ? null : describirCuando(new Date(e.inicio), zona),
            // Para las alarmas del celular (app de Android): momento exacto, en UTC
            inicio: e.todoElDia ? null : new Date(e.inicio).toISOString(),
          })),
        });
      }
      case "conexiones": {
        const aj = await leerAjustes(userId);
        // GitHub: si hay token, una consulta liviana dice si anda y cuándo vence (nunca se devuelve el token)
        const github = githubConfigurado() ? await revisarToken() : null;
        const permisos = await permisosGoogle(userId);
        return respuestaJson(req, 200, {
          google_drive: permisos.drive,
          google_contactos: permisos.contactos,
          google_copias: permisos.copias,
          etac_configurado: etacConfigurado(),
          ...(await estadoEtac(userId)),
          github_configurado: githubConfigurado(),
          github: github?.ok ?? false,
          github_vence: github?.vence ?? null,
          github_error: github?.ok === false ? github.error : null,
          google: aj.google_conectado,
          google_configurado: !!(Deno.env.get("GOOGLE_CLIENT_ID") && Deno.env.get("GOOGLE_CLIENT_SECRET") && Deno.env.get("APP_URL")),
          telegram: !!aj.telegram_chat_id,
          telegram_pausado: await telegramPausado(userId),
          ...(await saludGuardada()),
          telegram_configurado: telegramConfigurado(),
          limite_llm_dia: config.limiteLlmDia,
        });
      }
      case "telegram_codigo": {
        if (!telegramConfigurado()) return respuestaJson(req, 503, { error: "configuracion_incompleta", mensaje: "Falta cargar TELEGRAM_BOT_TOKEN en Supabase." });
        // (Re)configura el webhook con el secreto generado en la base
        const { data: c } = await admin().from("config_privada").select("secreto_telegram").eq("id", 1).single();
        await configurarWebhook(`${Deno.env.get("SUPABASE_URL")!.replace(/\/$/, "")}/functions/v1/jarvis-telegram`, c!.secreto_telegram);
        const codigo = aleatorio(12);
        await admin().from("telegram_vinculos").delete().eq("user_id", userId);
        await admin().from("telegram_vinculos").insert({ codigo_hash: await sha256Hex(codigo), user_id: userId });
        const bot = await nombreDelBot();
        await registrarActividad(userId, { tipo: "vinculo", herramienta: "telegram_codigo", canal: "web" });
        return respuestaJson(req, 200, { codigo, bot, enlace: `https://t.me/${bot}?start=${codigo}` });
      }
      case "telegram_desvincular": {
        await admin().from("ajustes").update({ telegram_chat_id: null }).eq("user_id", userId);
        await registrarActividad(userId, { tipo: "vinculo", herramienta: "telegram_desvinculado", canal: "web" });
        return respuestaJson(req, 200, { ok: true });
      }
      case "telegram_reactivar": {
        const { data, error } = await admin().rpc("telegram_reactivar", { p_user: userId });
        if (error) throw new Error(error.message);
        await registrarActividad(userId, { tipo: "vinculo", herramienta: "telegram_reactivado", canal: "web" });
        return respuestaJson(req, 200, { ok: !!data });
      }
      case "panico": {
        if (!esPalabraPanico(p.confirmacion as string)) {
          return respuestaJson(req, 400, { error: "peticion_invalida", mensaje: `Para confirmar hay que escribir ${PALABRA_PANICO}.` });
        }
        const r = await ejecutarPanico(userId, "web");
        return respuestaJson(req, 200, { ...r, mensaje: textoPanico(r) });
      }
      case "nombres_listar": {
        const lista = await cargarSeudonimos(userId);
        return respuestaJson(req, 200, { nombres: lista.sort((a, b) => a.valor.localeCompare(b.valor)) });
      }
      case "nombre_crear": {
        const valor = (p.valor as string).trim();
        const m = motivoProhibido(valor);
        if (m) return respuestaJson(req, 422, { error: "no_se_pudo", mensaje: `no guardo eso por seguridad: ${m}` });
        const r = await guardarSeudonimo(userId, { tipo: p.tipo as "PERSONA", valor, alias: (p.alias as string[]) ?? [] });
        if (r.existia) return respuestaJson(req, 409, { error: "duplicado", mensaje: "ese nombre ya está protegido" });
        await registrarActividad(userId, { tipo: "nombres", herramienta: "nombre_crear", canal: "web", parametros: { tipo: p.tipo } });
        return respuestaJson(req, 200, { id: r.id });
      }
      case "nombre_borrar": {
        await borrarSeudonimo(userId, p.id as number);
        await registrarActividad(userId, { tipo: "nombres", herramienta: "nombre_borrar", canal: "web" });
        return respuestaJson(req, 200, { ok: true });
      }
      case "guardian_guardar": {
        const nombre = (p.nombre as string).trim();
        const m = motivoProhibido(nombre);
        if (m) return respuestaJson(req, 422, { error: "no_se_pudo", mensaje: `no guardo eso por seguridad: ${m}` });
        try {
          const id = await guardarSitio(userId, {
            nombre, categoria: p.categoria as CategoriaGuardian, url: p.url as string, activo: p.activo as boolean | undefined,
            repo: p.repo as string | undefined, registro_abierto: p.registro_abierto as boolean | undefined,
          }, p.id as number | undefined);
          // En la auditoría: sin nombre, dirección ni repositorio (quedan solo en la tabla del dueño)
          await registrarActividad(userId, { tipo: "guardian", herramienta: "guardian_guardar", canal: "web", parametros: { id, categoria: p.categoria, edicion: !!p.id, con_repo: !!p.repo } });
          return respuestaJson(req, 200, { id });
        } catch (e) {
          if (!(e instanceof ErrorGuardian)) throw e;
          const estado = { url_invalida: 400, duplicado: 409, limite: 422, no_existe: 404 }[e.codigo];
          return respuestaJson(req, estado, { error: e.codigo, mensaje: e.message });
        }
      }
      case "guardian_sensor": {
        try {
          const r = await generarSensor(userId, p.id as number);
          // En la auditoría: sin contraseña, sin huella y sin proyecto
          await registrarActividad(userId, { tipo: "guardian", herramienta: "guardian_sensor", canal: "web", parametros: { id: p.id } });
          return respuestaJson(req, 200, r);
        } catch (e) {
          if (!(e instanceof ErrorSensor)) throw e;
          return respuestaJson(req, e.codigo === "no_existe" ? 404 : 409, { error: e.codigo, mensaje: e.message });
        }
      }
      case "guardian_aprobar": {
        try {
          const ok = await aprobarSitio(userId, p.id as number);
          await registrarActividad(userId, { tipo: "guardian", herramienta: "guardian_aprobar", canal: "web", ok, parametros: { id: p.id } });
          return ok ? respuestaJson(req, 200, { ok }) : respuestaJson(req, 409, { error: "sin_version", mensaje: "todavía no hay una visita sana para aprobar" });
        } catch (e) {
          if (!(e instanceof ErrorGuardian)) throw e;
          return respuestaJson(req, 404, { error: e.codigo, mensaje: e.message });
        }
      }
      case "guardian_revisar": {
        // Barrido inmediato. Usa la misma marca que el reloj: como máximo uno por minuto.
        const db = admin();
        const { data: cfg } = await db.from("config_privada").select("guardian_ultimo, guardian_barridos").eq("id", 1).maybeSingle();
        const ahora = new Date();
        if (cfg?.guardian_ultimo && ahora.getTime() - new Date(cfg.guardian_ultimo).getTime() < 60e3) {
          return respuestaJson(req, 429, { error: "muy_seguido", mensaje: "acabo de revisar; espere un minuto" });
        }
        let q = db.from("config_privada").update({ guardian_ultimo: ahora.toISOString(), guardian_barridos: (cfg?.guardian_barridos ?? 0) + 1 }).eq("id", 1);
        q = cfg?.guardian_ultimo ? q.eq("guardian_ultimo", cfg.guardian_ultimo) : q.is("guardian_ultimo", null);
        const { data: tomado } = await q.select("id");
        if (!tomado?.length) return respuestaJson(req, 429, { error: "muy_seguido", mensaje: "ya hay una revisión en curso" });
        const { data: aj } = await db.from("ajustes").select("telegram_chat_id, zona_horaria").eq("user_id", userId).maybeSingle();
        const r = await barrer(userId, { chatId: aj?.telegram_chat_id ?? null, zona: aj?.zona_horaria ?? AJUSTES_POR_DEFECTO.zona_horaria, ahora });
        return respuestaJson(req, 200, r);
      }
      case "incidente_descartar": {
        const { data } = await admin().from("incidentes").update({ estado: "descartado", actualizado: new Date().toISOString() })
          .eq("id", p.id as number).eq("user_id", userId).eq("estado", "abierto").select("id");
        const ok = !!data?.length;
        await registrarActividad(userId, { tipo: "agente", herramienta: "incidente_descartar", canal: "web", ok, parametros: { id: p.id } });
        return respuestaJson(req, ok ? 200 : 404, ok ? { ok } : { error: "no_existe", mensaje: "ese incidente ya no está abierto" });
      }
      case "incidente_medida": {
        // Solo PROPONE: la medida corre recién cuando el dueño toca Confirmar (acción "confirmar")
        try {
          const accionPendiente = await proponer(userId, await armarPropuestaMedida(userId, p.id, p.medida), "web");
          return respuestaJson(req, 200, { accion: accionPendiente });
        } catch (e) {
          if (!(e instanceof ErrorMedida)) throw e;
          return respuestaJson(req, 409, { error: "medida_invalida", mensaje: e.message });
        }
      }
      case "guardian_borrar": {
        const ok = await borrarSitio(userId, p.id as number);
        await registrarActividad(userId, { tipo: "guardian", herramienta: "guardian_borrar", canal: "web", ok });
        return respuestaJson(req, ok ? 200 : 404, ok ? { ok } : { error: "no_existe" });
      }
      case "licencias_cargar": {
        const filas = p.filas as FilaCronograma[];
        for (const f of filas) { f.disp ??= null; f.usados ??= null; f.rest ??= null; }
        const problema = revisarFilas(filas);
        if (problema) return respuestaJson(req, 400, { error: "peticion_invalida", mensaje: problema });
        const r = await guardarCronograma(userId, (p.archivo as string).replace(/[^\p{L}\p{N} ._()-]/gu, "_"), filas);
        // En la auditoría: solo cantidades (los nombres son datos de terceros)
        await registrarActividad(userId, {
          tipo: "documento", herramienta: "licencias_cargar", canal: "web",
          parametros: { version: r.version, personas: r.personas, franjas: r.franjas, nombres_nuevos: r.nombres_nuevos, cambios: r.cambios?.length ?? null },
        });
        return respuestaJson(req, 200, r);
      }
      case "licencias_documentos":
        return respuestaJson(req, 200, { documentos: await listarDocumentos(userId) });
      case "licencias_ver":
        return respuestaJson(req, 200, { personas: await verDocumento(userId, p.id as number) });
      case "licencias_borrar": {
        const ok = await borrarDocumento(userId, p.id as number);
        await registrarActividad(userId, { tipo: "documento", herramienta: "licencias_borrar", canal: "web", ok });
        return respuestaJson(req, ok ? 200 : 404, ok ? { ok } : { error: "no_existe" });
      }
      case "documento_crear": {
        if (!crearEmbeddings()) return respuestaJson(req, 503, { error: "configuracion_incompleta", mensaje: "faltan los embeddings (GEMINI_API_KEY)" });
        const titulo = (p.titulo as string).trim();
        const m = motivoProhibido(titulo);
        if (m) return respuestaJson(req, 422, { error: "no_se_pudo", mensaje: `no guardo ese título por seguridad: ${m}` });
        const r = await crearDocumento(userId, {
          titulo, tipo: p.tipo as TipoDocumento, archivo: (p.archivo as string).replace(/[^\p{L}\p{N} ._()-]/gu, "_"),
          paginas: p.paginas as number, total: p.total as number,
        });
        await registrarActividad(userId, { tipo: "documento", herramienta: "documento_crear", canal: "web", parametros: { tipo: p.tipo, paginas: p.paginas, fragmentos: p.total } });
        return respuestaJson(req, 200, r);
      }
      case "documento_fragmentos": {
        const emb = crearEmbeddings();
        if (!emb) return respuestaJson(req, 503, { error: "configuracion_incompleta" });
        try {
          const r = await agregarFragmentos({
            userId, emb, seud: new Seudonimizador(await cargarSeudonimos(userId)),
            contarEmb: async (n) => {
              const c = await consumirCupo(userId, "emb", 60, config.limiteEmbDia, zona, n);
              if (!c.permitido) throw new ErrorDocumentos("se alcanzó el cupo de vectores por ahora; la carga sigue desde donde quedó");
            },
          }, p.id as number, p.fragmentos as Fragmento[]);
          if (r.estado === "listo") await registrarActividad(userId, { tipo: "documento", herramienta: "documento_listo", canal: "web", parametros: { fragmentos: r.total } });
          return respuestaJson(req, 200, r);
        } catch (e) {
          // Sin cupo (el nuestro o el de Google): la app ofrece seguir más tarde
          if ((e instanceof ErrorDocumentos && e.message.startsWith("se alcanzó")) || (e instanceof ErrorLLM && e.estado === 429)) {
            return respuestaJson(req, 429, { error: "cupo", mensaje: e.message });
          }
          throw e;
        }
      }
      case "documentos_listar":
        return respuestaJson(req, 200, { documentos: await listarDocumentosLeidos(userId) });
      case "documento_borrar": {
        const ok = await borrarDocumentoLeido(userId, p.id as number);
        await registrarActividad(userId, { tipo: "documento", herramienta: "documento_borrar", canal: "web", ok });
        return respuestaJson(req, ok ? 200 : 404, ok ? { ok } : { error: "no_existe" });
      }
      case "resumen_ahora": {
        const aj = await leerAjustes(userId);
        const texto = await generarResumen(userId, aj, { enviarTelegram: !!aj.telegram_chat_id });
        return respuestaJson(req, 200, { ok: true, texto });
      }
    }
  } catch (e) {
    if (e instanceof ErrorSeudonimos) {
      return respuestaJson(req, e.codigo === "configuracion" ? 503 : 422, { error: e.codigo === "configuracion" ? "configuracion_incompleta" : "no_se_pudo", mensaje: e.message });
    }
    if (e instanceof ErrorLicencias || e instanceof ErrorDocumentos) return respuestaJson(req, 422, { error: "no_se_pudo", mensaje: e.message });
    if (e instanceof ErrorMemoria || e instanceof ErrorConfirmacion || e instanceof ErrorLLM || e instanceof ErrorGoogle || e instanceof ErrorTelegram) {
      return respuestaJson(req, 422, { error: "no_se_pudo", mensaje: e.message });
    }
    throw e;
  }
  return respuestaJson(req, 400, { error: "peticion_invalida" });
}

/** ¿Telegram quedó en pausa por el botón de pánico? */
async function telegramPausado(userId: string): Promise<boolean> {
  const { data } = await admin().from("ajustes").select("telegram_pausado_chat").eq("user_id", userId).maybeSingle();
  return !!data?.telegram_pausado_chat;
}

/** Resultado de la última vigilancia diaria (lo calcula el reloj a las 08:00). */
async function saludGuardada(): Promise<Record<string, unknown>> {
  const { data } = await admin().from("config_privada").select("vigilancia_resultado, vigilancia_hora, copia_ultima").eq("id", 1).maybeSingle();
  return { salud: data?.vigilancia_resultado ?? null, salud_hora: data?.vigilancia_hora ?? null, copia_ultima: data?.copia_ultima ?? null };
}
