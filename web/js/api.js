// =====================================================================
// J.A.R.V.I.S. · Comunicación con el servidor
// Autor: Maldonado Jorge Matias
//
// - consultar(): habla con la Edge Function jarvis-chat (SSE).
// - El resto lee y escribe tablas propias; la RLS garantiza que solo
//   el dueño, con MFA, ve sus filas.
// =====================================================================

import { SUPABASE_CLAVE_PUBLICA, SUPABASE_URL } from "./config.js";
import { sb, usuarioId } from "./supa.js";

export class ErrorApi extends Error {
  constructor(mensaje, codigo, estado) {
    super(mensaje);
    this.codigo = codigo;
    this.estado = estado;
  }
}

const MENSAJES = {
  sin_sesion: "su sesión terminó; necesito que se identifique de nuevo",
  sesion_invalida: "su sesión venció; necesito que se identifique de nuevo",
  mfa_requerido: "falta la verificación en dos pasos",
  no_permitido: "este usuario no está autorizado",
  no_es_dueno: "falta registrar al dueño en la base de datos (paso 4 del README)",
  origen_no_permitido: "el servidor no reconoce esta dirección; revise ALLOWED_ORIGINS",
  limite: "recibí demasiadas consultas seguidas; deme un momento",
  peticion_invalida: "el mensaje no tiene un formato válido",
  mensaje_demasiado_grande: "el mensaje es demasiado largo",
  configuracion_incompleta: "falta configurar algo en el servidor (vea el README)",
  no_se_pudo: "no se pudo completar",
};

/**
 * Envía un mensaje y va entregando la respuesta.
 * @param {string} mensaje
 * @param {{ ubicacion?: {lat:number, lon:number}, onEstado?: (t:string)=>void, onTexto?: (t:string)=>void,
 *          onConfirmacion?: (accion: {id:string, resumen:string, detalle:string[], vence:string})=>void }} op
 * @returns {Promise<{ texto: string, aviso: string|null }>}
 */
export async function consultar(mensaje, op = {}) {
  const { data } = await sb.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ErrorApi(MENSAJES.sin_sesion, "sin_sesion", 401);

  let r;
  try {
    r = await fetch(`${SUPABASE_URL}/functions/v1/jarvis-chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`,
        "apikey": SUPABASE_CLAVE_PUBLICA,
      },
      body: JSON.stringify({ mensaje, canal: "web", ...(op.ubicacion ? { ubicacion: op.ubicacion } : {}), ...(op.bloqueado ? { bloqueado: true } : {}),
        ...(op.contactosCelular?.length ? { contactos_celular: op.contactosCelular } : {}) }),
    });
  } catch {
    throw new ErrorApi("no logro comunicarme con el servidor; revise la conexión", "red", 0);
  }

  if (!r.ok) {
    let j = {};
    try { j = await r.json(); } catch { /* sin cuerpo */ }
    throw new ErrorApi(MENSAJES[j.error] ?? j.mensaje ?? `error ${r.status} del servidor`, j.error ?? "http", r.status);
  }

  // Lectura de Server-Sent Events: bloques separados por una línea en blanco
  const lector = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let final = null;
  while (true) {
    const { value, done } = await lector.read();
    if (done) break;
    buffer += value.replace(/\r\n/g, "\n");
    let corte;
    while ((corte = buffer.indexOf("\n\n")) >= 0) {
      const bloque = buffer.slice(0, corte);
      buffer = buffer.slice(corte + 2);
      let evento = "message", datos = "";
      for (const linea of bloque.split("\n")) {
        if (linea.startsWith("event:")) evento = linea.slice(6).trim();
        else if (linea.startsWith("data:")) datos += linea.slice(5).trim();
      }
      let d = {};
      try { d = JSON.parse(datos || "{}"); } catch { continue; }
      if (evento === "texto") op.onTexto?.(d.t ?? "");
      else if (evento === "estado") op.onEstado?.(d.texto ?? "");
      else if (evento === "confirmacion") op.onConfirmacion?.(d);
      else if (evento === "traza") op.onTraza?.(d);
      else if (evento === "fin") final = { texto: d.texto ?? "", aviso: d.aviso ?? null, adjuntos: Array.isArray(d.adjuntos) ? d.adjuntos : [] };
      else if (evento === "error") throw new ErrorApi(d.mensaje ?? "tuve un inconveniente", "servidor", 200);
    }
  }
  if (!final) throw new ErrorApi("la respuesta se cortó a mitad de camino", "cortada", 200);
  return final;
}

/** Últimos mensajes guardados (para mostrar la charla al abrir). */
export async function cargarHistorial(cantidad = 30) {
  const { data, error } = await sb.from("mensajes").select("rol, contenido").order("id", { ascending: false }).limit(cantidad);
  if (error) throw new ErrorApi("no pude cargar la conversación", "db", 0);
  return (data ?? []).reverse();
}

export async function borrarHistorial() {
  const uid = await usuarioId();
  const { error } = await sb.from("mensajes").delete().eq("user_id", uid);
  if (error) throw new ErrorApi("no pude borrar la conversación", "db", 0);
}

const COLUMNAS_AJUSTES =
  "nombre_trato, ciudad_base, resumen_activo, resumen_hora, no_molestar_desde, no_molestar_hasta, avisar_eventos, google_conectado, telegram_chat_id, temas_noticias, licencias_minimo, etac_salud";

export async function leerAjustes() {
  const { data, error } = await sb.from("ajustes").select(COLUMNAS_AJUSTES).maybeSingle();
  if (error) throw new ErrorApi("no pude leer los ajustes", "db", 0);
  return data ?? {
    nombre_trato: "señor", ciudad_base: null, resumen_activo: true, resumen_hora: "07:30:00",
    no_molestar_desde: "23:00:00", no_molestar_hasta: "07:00:00", avisar_eventos: true, google_conectado: false, telegram_chat_id: null,
    temas_noticias: ["cordoba", "argentina", "ia", "tecnologia", "ciberseguridad"], licencias_minimo: 0,
  };
}

/** Guarda solo columnas que la app puede escribir (el servidor protege el resto). */
export async function guardarAjustes({ ciudadCambio, ...campos }) {
  const uid = await usuarioId();
  const permitidos = ["nombre_trato", "ciudad_base", "resumen_activo", "resumen_hora", "no_molestar_desde", "no_molestar_hasta", "avisar_eventos", "temas_noticias", "licencias_minimo", "etac_salud"];
  const fila = { user_id: uid, actualizado: new Date().toISOString() };
  for (const k of permitidos) if (k in campos) fila[k] = campos[k];
  if ("ciudad_base" in fila) fila.ciudad_base = fila.ciudad_base || null;
  // Si cambió la ciudad, se borran las coordenadas para que el servidor la vuelva a buscar
  if (ciudadCambio) Object.assign(fila, { ciudad_lat: null, ciudad_lon: null });
  // Primero se actualiza; si todavía no hay fila, se crea. (No se usa "upsert" porque
  // reescribiría user_id, y la base solo permite cambiar estas columnas puntuales.)
  const { user_id, ...cambios } = fila;
  const { data, error } = await sb.from("ajustes").update(cambios).eq("user_id", user_id).select("user_id");
  if (error) throw new ErrorApi("no pude guardar los ajustes", "db", 0);
  if (!data?.length) {
    const { error: e2 } = await sb.from("ajustes").insert(fila);
    if (e2) throw new ErrorApi("no pude guardar los ajustes", "db", 0);
  }
}

// =====================================================================
// Fase 1 · Memoria, perfil, nombres protegidos, actividad y confirmaciones
// =====================================================================

/** Llama a una Edge Function propia con la sesión actual. */
// Motivo de la última salida forzada (pánico o sesión vencida), para el inicio
let salida = "";
export const motivoSalida = () => salida;
export const olvidarMotivoSalida = () => { salida = ""; };

async function llamarFuncion(nombre, cuerpo) {
  const { data } = await sb.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ErrorApi(MENSAJES.sin_sesion, "sin_sesion", 401);
  let r;
  try {
    r = await fetch(`${SUPABASE_URL}/functions/v1/${nombre}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}`, "apikey": SUPABASE_CLAVE_PUBLICA },
      body: JSON.stringify(cuerpo),
    });
  } catch {
    throw new ErrorApi("no logro comunicarme con el servidor; revise la conexión", "red", 0);
  }
  let j = {};
  try { j = await r.json(); } catch { /* sin cuerpo */ }
  // Si la sesión se cerró con el botón de pánico (desde otro equipo) o venció
  // (Fase 5: cada 7 días), se sale también acá y se explica en el inicio
  if (r.status === 401 && (j.error === "sesion_cerrada" || j.error === "sesion_vencida")) {
    salida = j.mensaje ?? "";
    await sb.auth.signOut({ scope: "local" }).catch(() => {});
  }
  if (!r.ok) throw new ErrorApi(j.mensaje ?? MENSAJES[j.error] ?? `error ${r.status} del servidor`, j.error ?? "http", r.status);
  return j;
}

const llamarAcciones = (cuerpo) => llamarFuncion("jarvis-acciones", cuerpo);

export const crearMemoria = (texto, categoria) => llamarAcciones({ accion: "memoria_crear", texto, categoria });
export const editarMemoria = (id, texto, categoria) => llamarAcciones({ accion: "memoria_editar", id, texto, categoria });
export const guardarPerfil = (texto) => llamarAcciones({ accion: "perfil_guardar", texto });
export const resolverAccion = (id, confirmar) => llamarAcciones({ accion: confirmar ? "confirmar" : "cancelar", id });

function errorDb(error, que) {
  if (error) throw new ErrorApi(`no pude ${que}`, "db", 0);
}

export async function listarMemorias() {
  const { data, error } = await sb.from("memorias")
    .select("id, texto, categoria, fuente, creado, actualizado").order("creado", { ascending: false }).limit(500);
  errorDb(error, "leer los recuerdos");
  return data ?? [];
}

export async function borrarMemoria(id) {
  const { error } = await sb.from("memorias").delete().eq("id", id);
  errorDb(error, "borrar el recuerdo");
}

export async function leerPerfil() {
  const { data, error } = await sb.from("perfil").select("texto").maybeSingle();
  errorDb(error, "leer el perfil");
  return data?.texto ?? "";
}

// Nombres protegidos: se guardan CIFRADOS y solo el servidor los puede leer o escribir
export async function listarSeudonimos() {
  return (await llamarAcciones({ accion: "nombres_listar" })).nombres ?? [];
}

export async function agregarSeudonimo({ tipo, valor, alias }) {
  await llamarAcciones({ accion: "nombre_crear", tipo, valor, alias });
}

export async function borrarSeudonimo(id) {
  await llamarAcciones({ accion: "nombre_borrar", id });
}

// Cronograma de licencias (las filas ya revisadas y confirmadas por el dueño)
export const cargarLicencias = (archivo, filas) => llamarAcciones({ accion: "licencias_cargar", archivo, filas });
export const documentosLicencias = async () => (await llamarAcciones({ accion: "licencias_documentos" })).documentos ?? [];
export const verLicencias = async (id) => (await llamarAcciones({ accion: "licencias_ver", id })).personas ?? [];
export const borrarLicencias = (id) => llamarAcciones({ accion: "licencias_borrar", id });

// Reglamentos y manuales (Fase 3B-2): fragmentos de texto, nunca el PDF
export const crearDocumento = (d) => llamarAcciones({ accion: "documento_crear", ...d });
export const enviarFragmentos = (id, fragmentos) => llamarAcciones({ accion: "documento_fragmentos", id, fragmentos });
export const listarDocumentos = async () => (await llamarAcciones({ accion: "documentos_listar" })).documentos ?? [];
export const borrarDocumento = (id) => llamarAcciones({ accion: "documento_borrar", id });

// Guardián (Fase 6A): la web solo lee; altas y bajas las valida el servidor
export async function listarSitiosVigilados() {
  const columnas = "id, nombre, categoria, url, repo, activo, estado, problema, ms, ultima_revision, detalle, huella";
  let { data, error } = await sb.from("vigia_sitios").select(columnas + ", problema_desde").order("creado").limit(50);
  // Si la base todavía no tiene la columna nueva (despliegue pendiente), se lee sin ella
  if (error) ({ data, error } = await sb.from("vigia_sitios").select(columnas).order("creado").limit(50));
  errorDb(error, "leer las apps vigiladas");
  return data ?? [];
}
/** Vigía del código (Fase 6B): un resumen por repositorio, solo cantidades. */
export async function listarCodigoVigilado() {
  const { data, error } = await sb.from("vigia_codigo")
    .select("repo, privado, estado, detalle, claves, libs_criticas, libs_altas, libs_otras, codigo_graves, codigo_otros, fuentes, revisado")
    .order("repo").limit(100);
  errorDb(error, "leer el vigía del código");
  return data ?? [];
}
/** Vigía de las bases (Fase 6C): resultado de la prueba desde afuera. La clave pública NO se lee (la base no la deja). */
export async function listarBasesVigiladas() {
  const { data, error } = await sb.from("vigia_bases")
    .select("sitio_id, motor, estado, detalle, expuestas, protegidas, vacias, errores, clave_servicio, revisado")
    .order("sitio_id").limit(100);
  errorDb(error, "leer el vigía de las bases");
  return data ?? [];
}
/** Sensor de las bases (Fase 6C-2): estado por app. La contraseña del sensor NO se lee (la base no la deja). */
export async function listarSensores() {
  const { data, error } = await sb.from("vigia_sensores")
    .select("sitio_id, instalado, estado, detalle, sin_rls, politicas_abiertas, funciones_anon, usuarios, nuevos_24h, ingresos_1h, revisado")
    .order("sitio_id").limit(50);
  errorDb(error, "leer los sensores");
  return data ?? [];
}
/** Genera la contraseña del sensor de una app y devuelve el SQL para pegar en esa app. */
export const generarSensor = (id) => llamarAcciones({ accion: "guardian_sensor", id });
export const guardarSitioVigilado = (d) => llamarAcciones({ accion: "guardian_guardar", ...d });
export const borrarSitioVigilado = (id) => llamarAcciones({ accion: "guardian_borrar", id });
export const aprobarSitioVigilado = (id) => llamarAcciones({ accion: "guardian_aprobar", id });
export const revisarGuardianAhora = () => llamarAcciones({ accion: "guardian_revisar" });
/** Incidentes abiertos del Analista (Fase 7). Solo lectura: los escribe el servidor. */
export async function listarIncidentes() {
  const { data, error } = await sb.from("incidentes")
    .select("id, nombre, sitio_id, tipos, gravedad, explicacion, explicada_con_ia, pasos, medidas, creado")
    .eq("estado", "abierto").order("gravedad", { ascending: false }).limit(10);
  errorDb(error, "leer los incidentes");
  return data ?? [];
}
export const descartarIncidente = (id) => llamarAcciones({ accion: "incidente_descartar", id });
/** Arma la tarjeta Confirmar de una medida (Fase 7B). NO la ejecuta: devuelve { accion }. */
export const proponerMedida = (id, medida) => llamarAcciones({ accion: "incidente_medida", id, medida });

export async function listarActividad(cantidad = 60) {
  const { data, error } = await sb.from("actividad")
    .select("id, tipo, herramienta, ok, canal, creado, parametros, resultado").order("id", { ascending: false }).limit(cantidad);
  errorDb(error, "leer la actividad");
  return data ?? [];
}

/** Defensa D1: último control de la cadena del registro (lo escribe la vigilancia diaria). */
export async function ultimoControlRegistro() {
  const { data, error } = await sb.from("actividad")
    .select("ok, creado, resultado").eq("herramienta", "registro").order("id", { ascending: false }).limit(1);
  errorDb(error, "leer el control del registro");
  return data?.[0] ?? null;
}

export async function accionesPendientes() {
  const { data, error } = await sb.from("acciones_pendientes")
    .select("id, tipo, resumen, detalle, vence").eq("estado", "pendiente").gt("vence", new Date().toISOString())
    .order("creado", { ascending: true });
  errorDb(error, "leer las acciones pendientes");
  return data ?? [];
}

// =====================================================================
// Fase 2 · Hoy, tareas, recordatorios, agenda y conexiones
// =====================================================================

export async function ultimoResumen() {
  const { data, error } = await sb.from("resumenes").select("fecha, texto").order("fecha", { ascending: false }).limit(1).maybeSingle();
  errorDb(error, "leer el resumen");
  return data;
}
export const resumenAhora = () => llamarAcciones({ accion: "resumen_ahora" });
export const agendaHoy = () => llamarAcciones({ accion: "agenda_hoy" });
export const crearTarea = (titulo, vence, prioridad) =>
  llamarAcciones({ accion: "tarea_crear", titulo, ...(vence ? { vence } : {}), ...(prioridad ? { prioridad } : {}) });

export async function tareasPendientes() {
  const { data, error } = await sb.from("tareas").select("id, titulo, vence, prioridad, proyecto_id")
    .eq("estado", "pendiente").order("vence", { ascending: true, nullsFirst: false }).order("prioridad").limit(100);
  errorDb(error, "leer las tareas");
  return data ?? [];
}

export async function completarTarea(id) {
  const ahora = new Date().toISOString();
  const { error } = await sb.from("tareas").update({ estado: "hecha", completada: ahora, actualizado: ahora }).eq("id", id);
  errorDb(error, "completar la tarea");
}

export async function borrarTarea(id) {
  const { error } = await sb.from("tareas").delete().eq("id", id);
  errorDb(error, "borrar la tarea");
}

export async function proximosRecordatorios() {
  const desde = new Date(Date.now() - 12 * 3600e3).toISOString();
  const { data, error } = await sb.from("recordatorios").select("id, texto, cuando, estado, origen")
    .in("estado", ["pendiente", "avisado"]).gte("cuando", desde).order("cuando").limit(50);
  errorDb(error, "leer los recordatorios");
  return data ?? [];
}

/** Recordatorios ya avisados que esperan "Entendido" (para el aviso dentro de la app). */
export async function avisosSinConfirmar() {
  const desde = new Date(Date.now() - 12 * 3600e3).toISOString();
  const { data, error } = await sb.from("recordatorios").select("id, texto, cuando")
    .eq("estado", "avisado").gte("cuando", desde).order("cuando").limit(10);
  errorDb(error, "leer los avisos");
  return data ?? [];
}

export async function confirmarRecordatorio(id) {
  const { error } = await sb.from("recordatorios").update({ estado: "confirmado", confirmado: new Date().toISOString() }).eq("id", id);
  errorDb(error, "confirmar el recordatorio");
}

export async function cancelarRecordatorio(id) {
  const { error } = await sb.from("recordatorios").update({ estado: "cancelado" }).eq("id", id);
  errorDb(error, "cancelar el recordatorio");
}

export const conexiones = () => llamarAcciones({ accion: "conexiones" });
export const telegramCodigo = () => llamarAcciones({ accion: "telegram_codigo" });
export const telegramDesvincular = () => llamarAcciones({ accion: "telegram_desvincular" });
export const telegramReactivar = () => llamarAcciones({ accion: "telegram_reactivar" });
export const panico = (confirmacion) => llamarAcciones({ accion: "panico", confirmacion });
export const googleIniciar = () => llamarFuncion("jarvis-google", { accion: "iniciar" });
export const googleDesconectar = () => llamarFuncion("jarvis-google", { accion: "desconectar" });

// =====================================================================
// Pantalla Cerebro (solo lectura)
// =====================================================================

async function contar(tabla, filtro = (q) => q) {
  const { count, error } = await filtro(sb.from(tabla).select("id", { count: "exact", head: true }));
  return error ? null : count;
}

/** Números reales para el tablero del cerebro. Solo consultas de lectura. */
export async function estadoCerebro() {
  const [recuerdos, nombres, recordatorios, tareas, uso] = await Promise.all([
    contar("memorias"),
    contar("seudonimos"),
    contar("recordatorios", (q) => q.in("estado", ["pendiente", "avisado"])),
    contar("tareas", (q) => q.eq("estado", "pendiente")),
    sb.from("uso_contadores").select("clave, cuenta").like("clave", "llm:dia:%").order("clave", { ascending: false }).limit(1),
  ]);
  const hoy = new Date();
  const iso = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-${String(hoy.getDate()).padStart(2, "0")}`;
  const fila = uso.data?.[0];
  return { recuerdos, nombres, recordatorios, tareas, llmHoy: fila && fila.clave.endsWith(iso) ? fila.cuenta : 0 };
}

/** Últimas consultas (solo metadatos de la auditoría) para la repetición. */
export async function consultasRecientes(cantidad = 6) {
  const { data, error } = await sb.from("actividad").select("creado, canal, ok, parametros")
    .eq("tipo", "chat").eq("ok", true).order("id", { ascending: false }).limit(cantidad);
  errorDb(error, "leer la actividad");
  return (data ?? []).reverse();
}

/** Vectores de los recuerdos (sin el texto) para el mapa de memoria. */
export async function vectoresMemoria() {
  const { data, error } = await sb.from("memorias").select("categoria, embedding").not("embedding", "is", null).limit(400);
  errorDb(error, "leer la memoria");
  return (data ?? []).map((m) => ({
    categoria: m.categoria,
    v: typeof m.embedding === "string" ? JSON.parse(m.embedding) : m.embedding,
  })).filter((m) => Array.isArray(m.v) && m.v.length);
}
