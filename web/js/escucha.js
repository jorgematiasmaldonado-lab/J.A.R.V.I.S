// =====================================================================
// J.A.R.V.I.S. · Escucha permanente de "Jarvis" (Fase 4B-2, solo en la app)
// Autor: Maldonado Jorge Matias
//
// El servicio de Android (EscuchaServicio) espera la palabra con Vosk,
// dentro del celular. Al oírla abre la app y avisa con el evento
// "despertar"; acá se escucha la pregunta con la voz de siempre.
// Con el celular bloqueado:
//   - se muestra una vista mínima (sin historial, memoria, documentos ni Ajustes);
//   - el servidor recibe `bloqueado: true` y solo usa herramientas generales.
// Todo lo que se muestra va con textContent.
// =====================================================================

import { esApp, llamar } from "./nativo.js";
import { $ } from "./ui.js";
import * as voz from "./voz.js";

const cap = () => window.Capacitor;
let enVistaMinima = false;
let esperaDesbloqueo = 0;

/** Suscribe a un evento del complemento nativo (despertar, bloqueo). */
function alEvento(nombre, fn) {
  cap().nativeCallback("JarvisNativo", "addListener", { eventName: nombre }, (r) => { if (r) fn(r); });
}

/** ¿El celular está bloqueado ahora? (en el navegador, nunca) */
export async function estaBloqueado() {
  if (!esApp()) return false;
  try { return !!(await llamar("bloqueo"))?.bloqueado; } catch { return false; }
}

// ---------------- Vista mínima ----------------
function vistaMinima(mostrar) {
  enVistaMinima = mostrar;
  $("vistaBloqueo").hidden = !mostrar;
  if (!mostrar) { $("vbPregunta").textContent = ""; $("vbRespuesta").textContent = ""; }
}

/** La app refleja acá la pregunta y la respuesta (solo si está la vista mínima). */
export function reflejar(pregunta, respuesta) {
  if (!enVistaMinima) return;
  if (pregunta != null) $("vbPregunta").textContent = `«${String(pregunta).slice(0, 200)}»`;
  if (respuesta != null) $("vbRespuesta").textContent = String(respuesta).slice(0, 600);
}

function preguntar(bloqueado) {
  vistaMinima(bloqueado);
  if (voz.manosLibres) { voz.activarManosLibres(false); $("chkManos").checked = false; }
  setTimeout(() => voz.escuchar(), 250);
}

async function alDespertar(r) {
  if (r.bloqueado && !r.responder) { esperaDesbloqueo = Date.now() + 60_000; return; }
  preguntar(!!r.bloqueado);
}

function alBloqueo(r) {
  if (r.bloqueado) {
    // Se apagó la pantalla: nada queda a la vista para la próxima
    vistaMinima(false);
    voz.pararEscucha();
    return;
  }
  // Desbloqueó: vuelve la app completa
  const pendiente = esperaDesbloqueo > Date.now();
  esperaDesbloqueo = 0;
  vistaMinima(false);
  if (pendiente) preguntar(false);
}

/** Al iniciar la app: escuchar los eventos del servicio. */
export function iniciar() {
  if (!esApp()) return;
  alEvento("despertar", alDespertar);
  alEvento("bloqueo", alBloqueo);
}

// ---------------- Ajustes ----------------
const aMin = (hhmm) => { const [h, m] = String(hhmm || "00:00").split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const aHora = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

function haceCuanto(ms) {
  const min = Math.round((Date.now() - ms) / 60_000);
  if (min < 1) return "recién";
  if (min < 60) return `hace ${min} min`;
  return new Date(ms).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function pintar(e) {
  if (!e) return;
  $("escActivo").checked = !!e.activo;
  $("escDesde").value = aHora(e.desde ?? 420);
  $("escHasta").value = aHora(e.hasta ?? 1380);
  $("escBloqueado").checked = e.bloqueado !== false;
  $("escSuperposicion").hidden = !e.activo || !!e.superposicion;
  $("escPantallaCompleta").hidden = !e.activo || e.pantallaCompleta !== false;
  $("escXiaomi").hidden = !e.activo || !e.xiaomi;
  $("escUltima").textContent = e.ultima ? haceCuanto(e.ultima) : "nunca";
  $("escEstado").textContent = !e.activo ? "apagada"
    : e.escuchando ? "escuchando «Jarvis»"
    : e.corriendo ? "en pausa (fuera de horario o mientras habla)" : "arrancando…";
}

async function refrescar() {
  try { pintar(await llamar("escuchaEstado")); } catch { $("escEstado").textContent = "no disponible en esta versión de la app"; }
}

async function guardar() {
  $("escEstado").textContent = "guardando…";
  try {
    const e = await llamar("escuchaConfigurar", {
      activo: $("escActivo").checked,
      desde: aMin($("escDesde").value),
      hasta: aMin($("escHasta").value),
      bloqueado: $("escBloqueado").checked,
    });
    // La escucha permanente reemplaza al manos libres de la pantalla
    if ($("escActivo").checked && voz.manosLibres) { voz.activarManosLibres(false); $("chkManos").checked = false; }
    pintar(e);
    setTimeout(refrescar, 3000);
  } catch (err) {
    $("escActivo").checked = false;
    $("escEstado").textContent = String(err?.message ?? "").includes("sin_permiso") ? "sin permiso de micrófono" : "no se pudo activar";
  }
}

/** Se llama al abrir Ajustes: la sección solo existe en la app. */
export function preparar() {
  $("secEscucha").hidden = !esApp();
  if (esApp()) refrescar();
}

for (const id of ["escActivo", "escDesde", "escHasta", "escBloqueado"]) $(id).addEventListener("change", guardar);
const abrirAjuste = (metodo) => async () => {
  try { await llamar(metodo); } catch { /* sin ese ajuste en este Android */ }
};
$("escPermiso").onclick = abrirAjuste("pedirSuperposicion");
$("escPermisoPC").onclick = abrirAjuste("pedirPantallaCompleta");
$("escPermisoXiaomi").onclick = abrirAjuste("abrirPermisosApp");
// Al volver de Ajustes de Android, ver si ya dio el permiso
document.addEventListener("visibilitychange", () => { if (!document.hidden && !$("modal").hidden && esApp()) refrescar(); });
