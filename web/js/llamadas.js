// =====================================================================
// J.A.R.V.I.S. · Llamadas: anunciar quién llama y atender por voz (Fase 4C)
// Autor: Maldonado Jorge Matias
//
// Solo en la app de Android. Todo lo hace el celular (Llamadas.java y la
// escucha permanente): el número y el nombre no pasan por esta web, ni por
// Supabase ni por Gemini. Acá solo se prende, se apaga y se piden permisos.
// El anuncio usa la misma voz, velocidad y tono elegidos para Jarvis.
// Todo lo que se muestra va con textContent.
// =====================================================================

import { esApp, llamar } from "./nativo.js";
import { $ } from "./ui.js";
import { prefs } from "./voz.js";

/** Qué permisos faltan, en palabras. Exportada para probarla. */
export function faltantes(e) {
  if (!e?.activo) return [];
  const f = [];
  if (!e.permisoTelefono) f.push("saber cuándo suena el teléfono");
  if (!e.permisoNumero) f.push("ver el número que llama");
  if (!e.permisoContactos) f.push("leer los contactos");
  if (e.voz && e.puedeAtender && !e.permisoAtender) f.push("atender y cortar llamadas");
  return f;
}

/** El estado en una frase corta. Exportada para probarla. */
export function resumen(e) {
  if (!e?.activo) return "apagado";
  if (!e.permisoTelefono) return "sin permiso: no puede saber cuándo suena";
  const cuando = e.siempre ? "en todas las llamadas" : e.auriculares ? "con auriculares o auto (conectados ahora)" : "solo con auriculares o auto";
  const voz = e.voz && e.escucha && e.permisoAtender ? ", y espera «atender» o «rechazar»" : "";
  return `anuncia ${cuando}${voz}`;
}

function pintar(e) {
  if (!e) return;
  $("llmActivo").checked = !!e.activo;
  $("llmSiempre").checked = !!e.siempre;
  $("llmVoz").checked = e.voz !== false;
  $("llmSiempre").disabled = !e.activo;
  $("llmVoz").disabled = !e.activo;
  $("llmSinEscucha").hidden = !e.activo || !e.voz || !!e.escucha;
  const f = faltantes(e);
  $("llmPermisos").hidden = !f.length;
  $("llmPermisosTxt").textContent = f.length ? `Falta el permiso para: ${f.join(", ")}.` : "";
  $("llmEstado").textContent = resumen(e);
}

async function refrescar() {
  try { pintar(await llamar("llamadasEstado")); } catch { $("llmEstado").textContent = "no disponible en esta versión de la app"; }
}

async function guardar() {
  $("llmEstado").textContent = "guardando…";
  try {
    pintar(await llamar("llamadasConfigurar", {
      activo: $("llmActivo").checked,
      siempre: $("llmSiempre").checked,
      voz: $("llmVoz").checked,
      nombreVoz: prefs.voz,
      velocidad: prefs.rate,
      tono: prefs.pitch,
    }));
  } catch (err) {
    $("llmActivo").checked = false;
    $("llmEstado").textContent = String(err?.message ?? "").includes("sin_permiso") ? "sin permiso: no puede saber cuándo suena" : "no se pudo guardar";
  }
}

/** Se llama al abrir Ajustes: la sección solo existe en la app. */
export function preparar() {
  $("secLlamadas").hidden = !esApp();
  if (esApp()) refrescar();
}

for (const id of ["llmActivo", "llmSiempre", "llmVoz"]) $(id).addEventListener("change", guardar);
$("llmPermisoBtn").onclick = guardar;
$("llmProbar").onclick = async () => {
  // Guarda antes, así el ejemplo sale con la voz elegida
  try { await guardar(); await llamar("llamadasProbar"); } catch { /* sin voz en el celular */ }
};
document.addEventListener("visibilitychange", () => { if (!document.hidden && !$("modal").hidden && esApp()) refrescar(); });
