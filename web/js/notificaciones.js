// =====================================================================
// J.A.R.V.I.S. · Avisos nativos del celular (solo en la app de Android)
// Autor: Maldonado Jorge Matias
//
// La app programa en el propio celular una alarma por cada recordatorio
// de los próximos 7 días y 10 minutos antes de cada reunión de hoy y
// mañana. Así suenan aunque la app esté cerrada o no haya señal.
// Se reprograman al abrir la app, al volver a ella y después de cada
// respuesta de Jarvis (por si se creó un recordatorio nuevo).
// En la pantalla bloqueada el texto queda oculto (canal "privado").
// Telegram sigue avisando como siempre.
// =====================================================================

import * as api from "./api.js";
import { esApp, llamar } from "./nativo.js";

const LN = "LocalNotifications";
const CANAL = "jarvis";
const DIAS = 7;
const ANTES_REUNION = 10 * 60 * 1000;
let ultima = 0;
let canalCreado = false;

/** Número estable (31 bits) para cada aviso, a partir de su origen. */
export function idAviso(clave) {
  let h = 2166136261;
  for (const c of clave) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
  return (h >>> 1) || 1;
}

/** Arma la lista de avisos a programar (lógica pura, para probar sin celular). */
export function armarAvisos(recordatorios, eventos, ahora = Date.now()) {
  const hasta = ahora + DIAS * 86400e3;
  const avisos = [];
  for (const r of recordatorios) {
    const t = Date.parse(r.cuando);
    if (r.estado !== "pendiente" || !(t > ahora + 5000) || t > hasta) continue;
    avisos.push({ id: idAviso("r" + r.id), titulo: "Recordatorio", texto: String(r.texto ?? "").slice(0, 200), en: t });
  }
  for (const e of eventos) {
    if (!e.inicio) continue;
    const t = Date.parse(e.inicio) - ANTES_REUNION;
    if (!(t > ahora + 5000)) continue;
    avisos.push({ id: idAviso("e" + e.inicio + e.titulo), titulo: "En 10 minutos", texto: `${String(e.titulo ?? "Reunión").slice(0, 150)}${e.lugar ? " · " + String(e.lugar).slice(0, 60) : ""}`, en: t });
  }
  return avisos.sort((a, b) => a.en - b.en).slice(0, 60);
}

async function permiso() {
  let p = await llamar("checkPermissions", {}, LN);
  if (p?.display === "prompt" || p?.display === "prompt-with-rationale") p = await llamar("requestPermissions", {}, LN);
  return p?.display === "granted";
}

/** Reprograma todos los avisos de Jarvis en el celular. No hace nada en el navegador. */
export async function programarAvisos({ forzar = false } = {}) {
  if (!esApp()) return;
  if (!forzar && Date.now() - ultima < 30_000) return;
  ultima = Date.now();
  try {
    if (!(await permiso())) return;
    if (!canalCreado) {
      await llamar("createChannel", {
        id: CANAL, name: "Recordatorios de Jarvis", description: "Recordatorios y reuniones",
        importance: 5, visibility: 0, vibration: true, lights: true, lightColor: "#22D3EE",
      }, LN);
      canalCreado = true;
    }
    const recordatorios = await api.proximosRecordatorios();
    let eventos = [];
    try {
      const ag = await api.agendaHoy();
      if (ag?.conectado) eventos = ag.eventos ?? [];
    } catch { /* sin Google: solo recordatorios */ }
    const avisos = armarAvisos(recordatorios, eventos);

    // Se borran los programados antes (todos son de Jarvis) y se vuelven a poner
    const pendientes = (await llamar("getPending", {}, LN))?.notifications ?? [];
    if (pendientes.length) await llamar("cancel", { notifications: pendientes.map((n) => ({ id: n.id })) }, LN);
    if (!avisos.length) return;
    await llamar("schedule", {
      notifications: avisos.map((a) => ({
        id: a.id, title: a.titulo, body: a.texto, channelId: CANAL, smallIcon: "ic_stat_jarvis",
        schedule: { at: new Date(a.en).toISOString(), allowWhileIdle: true },
      })),
    }, LN);
  } catch (e) {
    console.warn("No pude programar los avisos del celular:", e?.message ?? e);
  }
}
