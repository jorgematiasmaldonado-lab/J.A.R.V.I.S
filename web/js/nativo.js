// =====================================================================
// J.A.R.V.I.S. · Puente con la app de Android
// Autor: Maldonado Jorge Matias
//
// La misma web corre en el navegador y dentro de la app (Capacitor).
// Dentro de la app, Android inyecta `window.Capacitor` y este módulo
// llama al código nativo: el complemento propio "JarvisNativo" (voz,
// huella, abrir WhatsApp) y el oficial "LocalNotifications" (avisos).
// En el navegador, esApp() es falso y nada de esto se usa.
// No hace falta ninguna librería: el puente lo trae la app.
// =====================================================================

const cap = () => window.Capacitor;

/** ¿Estamos dentro de la app de Android? */
export function esApp() {
  try {
    return !!cap()?.isNativePlatform?.() && cap().getPlatform?.() === "android";
  } catch {
    return false;
  }
}

/** Llama a un método nativo y devuelve una promesa con el resultado. */
export function llamar(metodo, opciones = {}, complemento = "JarvisNativo") {
  if (!esApp()) return Promise.reject(new Error("solo disponible en la app"));
  return cap().nativePromise(complemento, metodo, opciones);
}

/**
 * Escucha con el reconocimiento de voz del celular. `alAviso` recibe varias
 * veces { tipo: "listo" | "parcial" | "final" | "error" | "fin", texto? }.
 */
export function escucharNativo(opciones, alAviso) {
  cap().nativeCallback("JarvisNativo", "escuchar", opciones, (r, error) => {
    if (error) { alAviso({ tipo: "error", texto: "otro" }); alAviso({ tipo: "fin" }); return; }
    if (r) alAviso(r);
  });
}

/**
 * Huella / rostro / PIN antes de una acción sensible.
 * Devuelve true si se verificó, o si el celular no tiene bloqueo de pantalla
 * (en ese caso avisa con `sinBloqueo`). En el navegador no se pide.
 */
export async function verificarIdentidad(motivo) {
  if (!esApp()) return { ok: true };
  const r = await llamar("verificarIdentidad", { titulo: "Confirmar con J.A.R.V.I.S.", motivo: String(motivo ?? "").slice(0, 140) });
  if (r?.ok) return { ok: true };
  if (r?.sinBloqueo) return { ok: true, sinBloqueo: true };
  return { ok: false, motivo: r?.motivo ?? "cancelado" };
}

/** Solo se abren enlaces de WhatsApp (wa.me) y del teléfono (tel:). */
export function enlacePermitido(url) {
  try {
    const u = new URL(url);
    return (u.protocol === "https:" && u.hostname === "wa.me") || u.protocol === "tel:";
  } catch {
    return false;
  }
}

/** Abre WhatsApp (o el teléfono). Devuelve false si no se pudo abrir solo. */
export async function abrirExterno(url) {
  if (!enlacePermitido(url)) throw new Error("enlace no permitido");
  if (esApp()) {
    await llamar("abrirExterno", { url });
    return true;
  }
  // (con "noopener" window.open siempre devuelve null y no se sabría si se abrió)
  const v = window.open(url, "_blank");
  if (v) v.opener = null;
  return !!v;
}
