// =====================================================================
// J.A.R.V.I.S. · WhatsApp: número internacional y enlace wa.me
// Autor: Maldonado Jorge Matias
//
// Jarvis NO manda mensajes de WhatsApp: arma un enlace oficial
// (https://wa.me/<número>?text=<mensaje>) que, después de que el dueño
// toca Confirmar, abre WhatsApp con el texto listo. El envío lo hace la
// persona, con su dedo. Lógica pura, sin red ni base de datos.
// =====================================================================

/**
 * Pasa un teléfono al formato que pide wa.me (solo dígitos, con código de país).
 * Argentina: los celulares van como 54 9 + característica sin 0 + número sin 15.
 *   "0351 15-555-1234"   → "5493515551234"
 *   "+54 9 3541 22-3344" → "5493541223344"
 *   "+34 612 345 678"    → "34612345678"  (otro país: tal cual)
 * Devuelve null si no se puede saber el número completo (falta la característica).
 */
export function numeroWhatsapp(telefono: string): string | null {
  const t = telefono.trim();
  let d = t.replace(/\D/g, "");
  if (!d) return null;
  const internacional = t.startsWith("+") || t.startsWith("00");
  if (t.startsWith("00")) d = d.slice(2);
  if (internacional && !d.startsWith("54")) return d.length >= 8 && d.length <= 15 ? d : null;
  if (d.startsWith("54")) d = d.slice(2);
  if (d.startsWith("9") && d.length === 11) d = d.slice(1);
  if (d.startsWith("0")) d = d.slice(1);
  // "351 15 5551234": se quita el 15 que va después de la característica (2 a 4 cifras)
  if (d.length === 12) {
    for (const largo of [2, 3, 4]) {
      if (d.slice(largo, largo + 2) === "15") { d = d.slice(0, largo) + d.slice(largo + 2); break; }
    }
  }
  return d.length === 10 ? "549" + d : null;
}

/** Enlace oficial de WhatsApp con el texto ya escrito. */
export function enlaceWhatsapp(numero: string, mensaje: string): string {
  if (!/^\d{8,15}$/.test(numero)) throw new Error("número de WhatsApp inválido");
  return `https://wa.me/${numero}?text=${encodeURIComponent(mensaje)}`;
}

/** El número para mostrar en la tarjeta: "+54 9 351 555-1234" aproximado (solo para leer). */
export function numeroLegible(numero: string): string {
  if (numero.startsWith("549") && numero.length === 13) {
    const n = numero.slice(3);
    return `+54 9 ${n.slice(0, n.length - 7)} ${n.slice(-7, -4)}-${n.slice(-4)}`;
  }
  return "+" + numero;
}
