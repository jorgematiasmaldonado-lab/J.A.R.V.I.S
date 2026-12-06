// =====================================================================
// J.A.R.V.I.S. · Prueba de la palabra "Jarvis" (Fase 4B-1, solo en la app)
// Autor: Maldonado Jorge Matias
//
// Usa Vosk dentro del celular (PalabraJarvis.java): el audio no sale del
// teléfono. Cuenta detecciones, tiempo y batería para decidir si la
// escucha permanente (4B-2) vale la pena. Solo corre con Ajustes abierto
// y la app en primer plano; al salir, se detiene.
// Todo lo que viene del reconocedor se muestra con textContent.
// =====================================================================

import { esApp, llamar } from "./nativo.js";
import { $, el } from "./ui.js";
import * as voz from "./voz.js";

let activa = false, detecciones = 0, inicio = 0, bateriaInicio = null, reloj = 0;
const lista = [];

const minutos = () => (inicio ? (Date.now() - inicio) / 60e3 : 0);
const mmss = (min) => `${Math.floor(min)}:${String(Math.floor((min % 1) * 60)).padStart(2, "0")}`;

async function bateria() {
  try { return await llamar("bateria"); } catch { return null; }
}

function pintar(b = null) {
  $("palDetecciones").textContent = String(detecciones);
  $("palTiempo").textContent = mmss(minutos());
  if (b?.nivel >= 0) $("palBateria").textContent = bateriaInicio != null ? `${bateriaInicio}→${b.nivel}%` : `${b.nivel}%`;
  $("palLista").replaceChildren(...lista.map((d) => el("div", "", `✓ ${d.hora} · oyó «${d.texto}»`)));
}

/** Tono corto para saber que detectó, sin mirar la pantalla. */
function tono() {
  try {
    const ctx = new AudioContext(), o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 880; g.gain.value = .15;
    o.connect(g).connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + .15);
    o.onended = () => ctx.close();
  } catch { /* sin audio: alcanza con la pantalla */ }
  navigator.vibrate?.(120);
}

function alEvento(r) {
  if (!r) return;
  const t = r.texto ?? "";
  switch (r.tipo) {
    case "cargando": $("palEstado").textContent = "cargando el modelo de voz (la primera vez tarda unos segundos)…"; break;
    case "listo": $("palEstado").textContent = "escuchando · diga «Jarvis»"; break;
    case "parcial": case "final": if (t) $("palOido").textContent = t; break;
    case "detectada":
      detecciones++;
      lista.unshift({ hora: new Date().toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }), texto: t.slice(0, 60) });
      lista.length = Math.min(lista.length, 6);
      tono();
      pintar();
      break;
    case "error": $("palEstado").textContent = t === "sin_permiso" ? "sin permiso de micrófono" : `error: ${t}`; break;
    case "fin": parada(); break;
  }
}

async function empezar() {
  activa = true;
  // El micrófono no se comparte: el manos libres se apaga mientras dura la prueba
  if (voz.manosLibres) { voz.activarManosLibres(false); $("chkManos").checked = false; }
  voz.pararEscucha();
  $("palBoton").textContent = "■ Parar";
  $("palModo").disabled = true;
  if (!inicio) { inicio = Date.now(); bateriaInicio = (await bateria())?.nivel ?? null; }
  window.Capacitor.nativeCallback("JarvisNativo", "palabraPrueba", { modo: $("palModo").value }, (r, error) => {
    if (error) { alEvento({ tipo: "error", texto: "otro" }); alEvento({ tipo: "fin" }); return; }
    alEvento(r);
  });
  clearInterval(reloj);
  reloj = setInterval(async () => pintar(await bateria()), 15_000);
  pintar(await bateria());
}

function parada() {
  activa = false;
  clearInterval(reloj);
  $("palBoton").textContent = "▶ Empezar";
  $("palModo").disabled = false;
  if (!$("palEstado").textContent.startsWith("error") && !$("palEstado").textContent.startsWith("sin permiso")) $("palEstado").textContent = "detenida";
  resumen();
}

export async function detener() {
  if (!activa) return;
  try { await llamar("palabraParar"); } catch { /* ya estaba detenida */ }
  parada();
}

function resumen() {
  if (!inicio) return "";
  const b = $("palBateria").textContent;
  const texto = `Prueba Jarvis · modo ${$("palModo").value} · ${mmss(minutos())} min · ${detecciones} detecciones · batería ${b}`;
  $("palResumen").textContent = texto;
  return texto;
}

/** Se llama al abrir Ajustes: la sección solo existe en la app. */
export function preparar() {
  $("secPalabra").hidden = !esApp();
}

$("palBoton").onclick = () => (activa ? detener() : empezar());
$("palReiniciar").onclick = async () => {
  detecciones = 0; lista.length = 0; inicio = activa ? Date.now() : 0;
  bateriaInicio = activa ? (await bateria())?.nivel ?? null : null;
  $("palResumen").textContent = ""; $("palOido").textContent = "–"; $("palBateria").textContent = "–";
  pintar();
};
$("palCopiar").onclick = async () => {
  const t = resumen();
  if (!t) return;
  try { await navigator.clipboard.writeText(t); $("palResumen").textContent = t + " · copiado ✓"; } catch { /* queda a la vista para copiar a mano */ }
};
// Al cerrar Ajustes, la prueba se detiene
new MutationObserver(() => { if ($("modal").hidden) detener(); }).observe($("modal"), { attributes: true, attributeFilter: ["hidden"] });
// En la 4B-1 solo funciona con la app en primer plano
document.addEventListener("visibilitychange", () => { if (document.hidden) detener(); });
