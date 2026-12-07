// =====================================================================
// J.A.R.V.I.S. · Contactos del celular (Fase 4E, solo en la app)
// Autor: Maldonado Jorge Matias
//
// Los contactos del teléfono y de la SIM NO se suben: la lista se lee del
// celular, queda solo en memoria (10 minutos) y con cada pregunta se mandan
// al servidor únicamente los que coinciden con lo que dijo el dueño o con
// la charla reciente (máximo 10; nombre y teléfonos). El servidor los usa
// en esa consulta, no los guarda y a Gemini le llegan como códigos.
// =====================================================================

import { esApp, llamar } from "./nativo.js";
import { $ } from "./ui.js";

const CLAVE = "jarvis_contactos_celular";
const MAX = 10;
const VIGENCIA_MS = 10 * 60_000;
let cache = null; // { t, lista }

/** Palabras comunes que nunca son nombres. */
const COMUNES = new Set(("que con por para los las del una uno unos unas como cuando donde quien cual esta este esto eso esa ese " +
  "hola chau buen buena buenos buenas dias tardes noches gracias favor mandale mandá manda mandar decile deci decir avisale " +
  "avisa llamá llama llamar mensaje whatsapp telefono numero contacto contactos jarvis senor señor mas muy ahora hoy manana " +
  "tarde temprano llego llegó voy vamos esta estoy estas todo todos nada algo tengo tiene tenes hace hacer sobre entre desde " +
  "hasta pero sin mio mia tuyo suyo cual cuales cuanto cuantos").split(" "));

const plano = (s) => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const palabras = (s) => plano(s).match(/[\p{L}\p{N}]+/gu) ?? [];

export function activo() {
  try { return localStorage.getItem(CLAVE) === "1"; } catch { return false; }
}
function guardarActivo(v) {
  try { localStorage.setItem(CLAVE, v ? "1" : "0"); } catch { /* sin almacenamiento: queda apagado */ }
}

async function lista() {
  if (cache && Date.now() - cache.t < VIGENCIA_MS) return cache.lista;
  const r = await llamar("contactosCelular");
  cache = { t: Date.now(), lista: Array.isArray(r?.contactos) ? r.contactos : [] };
  return cache.lista;
}

/**
 * Contactos cuyo nombre aparece en los textos (el mensaje y la charla reciente).
 * Exportada para probarla: no usa nada del celular.
 */
export function elegir(contactos, textos, max = MAX) {
  const dichas = new Set(textos.flatMap(palabras).filter((p) => p.length >= 3 && !COMUNES.has(p)));
  if (!dichas.size) return [];
  const puntaje = [];
  for (const c of contactos) {
    const delNombre = palabras(c.nombre).filter((p) => p.length >= 3);
    const n = delNombre.filter((p) => dichas.has(p)).length;
    if (n) puntaje.push({ c, n, largo: String(c.nombre).length });
  }
  puntaje.sort((a, b) => b.n - a.n || a.largo - b.largo);
  return puntaje.slice(0, max).map(({ c }) => ({
    nombre: String(c.nombre).slice(0, 120),
    telefonos: (c.telefonos ?? []).slice(0, 5).map((t) => String(t).slice(0, 40)),
  }));
}

/** Para mandar con la pregunta: [] si no está en la app, está apagado o no hay permiso. */
export async function paraEnviar(mensaje, recientes = []) {
  if (!esApp() || !activo()) return [];
  try { return elegir(await lista(), [mensaje, ...recientes]); } catch { return []; }
}

// ---------------- Ajustes ----------------
async function refrescar() {
  $("ctcActivo").checked = activo();
  if (!activo()) { $("ctcEstado").textContent = "apagado"; return; }
  try {
    const n = (await lista()).length;
    $("ctcEstado").textContent = `${n} contactos en el celular (se leen acá, no se suben)`;
  } catch (e) {
    $("ctcEstado").textContent = String(e?.message ?? "").includes("sin_permiso") ? "sin permiso de contactos" : "no disponible en esta versión de la app";
  }
}

export function preparar() {
  $("secContactos").hidden = !esApp();
  if (esApp()) refrescar();
}

$("ctcActivo").addEventListener("change", async () => {
  guardarActivo($("ctcActivo").checked);
  cache = null;
  if (!$("ctcActivo").checked) { $("ctcEstado").textContent = "apagado"; return; }
  $("ctcEstado").textContent = "leyendo…";
  try {
    await lista(); // pide el permiso la primera vez
    await refrescar();
  } catch (e) {
    guardarActivo(false);
    $("ctcActivo").checked = false;
    $("ctcEstado").textContent = String(e?.message ?? "").includes("sin_permiso") ? "sin permiso de contactos" : "no se pudo leer";
  }
});
