// =====================================================================
// J.A.R.V.I.S. · Sin conexión (Fase 4D)
// Autor: Maldonado Jorge Matias
//
// Que Jarvis siga útil sin internet:
//   - guarda en el equipo la última pantalla Hoy (resumen, agenda, tareas y
//     recordatorios). Vence a las 48 horas y se borra al cerrar sesión o
//     con el botón de pánico;
//   - responde solo la hora, la fecha y lo que tiene guardado;
//   - lo demás queda en una cola, y al volver la señal se PREGUNTA antes
//     de mandarlo (decisión del dueño).
// Nunca guarda claves ni tokens. Sin internet no hay Gemini: no hay charla libre.
// =====================================================================

const CLAVE_HOY = "jarvis_hoy_offline";
const CLAVE_COLA = "jarvis_cola";
export const VIGENCIA_MS = 48 * 3600e3;
const MAX_COLA = 20;
const MAX_TEXTO = 2000;

const leerJson = (k) => { try { return JSON.parse(localStorage.getItem(k) ?? "null"); } catch { return null; } };
const escribirJson = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const quitar = (k) => { try { localStorage.removeItem(k); } catch { /* modo privado */ } };

/** ¿El equipo dice que no hay red? */
export const sinRed = () => typeof navigator !== "undefined" && navigator.onLine === false;

/** Error de red de la API (no del servidor). */
export const esErrorDeRed = (e) => e?.codigo === "red" || e instanceof TypeError;

// ---------------- Pantalla Hoy guardada ----------------
/** Guarda una parte de Hoy: "resumen", "agenda", "tareas" o "recordatorios". */
export function guardarHoy(parte, datos, ahora = Date.now()) {
  const g = leerHoy(ahora) ?? { partes: {} };
  g.partes[parte] = datos;
  g.guardado = ahora;
  escribirJson(CLAVE_HOY, g);
}

/** Lo guardado, si no venció (48 h). */
export function leerHoy(ahora = Date.now()) {
  const g = leerJson(CLAVE_HOY);
  if (!g || typeof g.guardado !== "number" || typeof g.partes !== "object") return null;
  if (ahora - g.guardado > VIGENCIA_MS) { quitar(CLAVE_HOY); return null; }
  return g;
}

/**
 * Pide los datos al servidor y los guarda; si no hay red, devuelve lo
 * guardado (con `desdeEquipo: true`). Si tampoco hay nada guardado, falla.
 */
export async function conRespaldo(parte, pedir) {
  // Sin red ni se intenta: se muestra lo guardado enseguida
  const previo = sinRed() ? leerHoy() : null;
  if (previo && parte in previo.partes) return { datos: previo.partes[parte], desdeEquipo: true, guardado: previo.guardado };
  try {
    const d = await pedir();
    guardarHoy(parte, d);
    return { datos: d, desdeEquipo: false };
  } catch (e) {
    const g = leerHoy();
    if ((sinRed() || esErrorDeRed(e)) && g && parte in g.partes) return { datos: g.partes[parte], desdeEquipo: true, guardado: g.guardado };
    throw e;
  }
}

// ---------------- Cola de mensajes ----------------
export function cola() {
  const c = leerJson(CLAVE_COLA);
  return Array.isArray(c) ? c.filter((x) => typeof x?.texto === "string") : [];
}

/** Agrega un mensaje a la cola. Devuelve cuántos quedan, o 0 si no se pudo. */
export function encolar(texto, ahora = Date.now()) {
  const t = String(texto ?? "").trim().slice(0, MAX_TEXTO);
  if (!t) return 0;
  const c = cola();
  if (c.length >= MAX_COLA) return 0;
  c.push({ texto: t, ts: ahora });
  return escribirJson(CLAVE_COLA, c) ? c.length : 0;
}

export function vaciarCola() { quitar(CLAVE_COLA); }

/** Al cerrar sesión, al vencer la sesión o con el pánico: no queda nada en el equipo. */
export function borrarTodo() {
  quitar(CLAVE_HOY);
  quitar(CLAVE_COLA);
}

// ---------------- Respuestas sin internet ----------------
const normalizar = (t) => String(t ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function horaDe(d) {
  return d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });
}

function cuandoDe(iso, ahora) {
  const d = new Date(iso);
  const manana = new Date(ahora.getTime() + 86400e3);
  if (d.toDateString() === ahora.toDateString()) return `hoy a las ${horaDe(d)}`;
  if (d.toDateString() === manana.toDateString()) return `mañana a las ${horaDe(d)}`;
  return d.toLocaleString("es-AR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
}

/**
 * Respuesta que se puede dar sin internet, o null si hace falta el servidor.
 * `hoy` es lo guardado (leerHoy()); `trato` es "señor".
 */
export function respuestaLocal(texto, hoy, trato = "señor", ahora = new Date()) {
  const t = normalizar(texto);
  if (/\b(que hora|hora es)\b/.test(t)) return `Son las ${horaDe(ahora)}, ${trato}.`;
  if (/\b(que dia|que fecha|fecha de hoy|dia es hoy|dia de hoy)\b/.test(t)) {
    return `Hoy es ${ahora.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}, ${trato}.`;
  }
  if (!/\b(recordatorio|recordatorios|recorda|pendiente|pendientes|tarea|tareas|agenda|reunion|reuniones|que tengo)\b/.test(t)) return null;
  if (!hoy) return `Sin conexión no tengo nada guardado de su agenda, ${trato}. Apenas vuelva la señal se lo digo.`;
  const partes = [];
  const recs = (hoy.partes.recordatorios ?? []).filter((r) => new Date(r.cuando) > ahora).slice(0, 3);
  if (recs.length) partes.push("Recordatorios: " + recs.map((r) => `${r.texto}, ${cuandoDe(r.cuando, ahora)}`).join("; ") + ".");
  const eventos = hoy.partes.agenda?.eventos ?? [];
  if (eventos.length) partes.push("En la agenda: " + eventos.slice(0, 3).map((e) => `${e.titulo} (${e.dia} ${e.hora ?? "todo el día"})`).join("; ") + ".");
  const tareas = hoy.partes.tareas ?? [];
  if (tareas.length) partes.push(`Tiene ${tareas.length} ${tareas.length === 1 ? "tarea pendiente" : "tareas pendientes"}.`);
  const desde = horaDe(new Date(hoy.guardado));
  if (!partes.length) return `Según lo que guardé a las ${desde}, no tiene nada pendiente, ${trato}.`;
  return `Sin conexión, ${trato}. Según lo que guardé a las ${desde}: ${partes.join(" ")}`;
}
