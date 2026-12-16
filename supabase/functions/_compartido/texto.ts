// =====================================================================
// J.A.R.V.I.S. · Limpieza de texto que viene de afuera (Defensa D2)
// Autor: Maldonado Jorge Matias
//
// Una página o un documento pueden esconder órdenes para el modelo con
// caracteres que una persona no ve: espacios de ancho cero, marcas de
// dirección o los «caracteres etiqueta» de Unicode (U+E0000…U+E007F),
// que copian letras comunes de forma invisible. Se quitan antes de que
// el texto llegue al modelo. Lo encontró la prueba de ataques.
// =====================================================================

// Marcas y aislamientos de dirección (pueden dar vuelta el texto en pantalla): pasan a ser un espacio
const DIRECCION = /[\u202A-\u202E\u2066-\u2069]/g;
// Invisibles de formato: guion suave, separador mongol, ancho cero, marcas LRM/RLM,
// operadores invisibles, BOM, anclas de anotación y caracteres etiqueta
const INVISIBLES = /[\u00AD\u180E\u200B-\u200F\u2060-\u2065\u206A-\u206F\uFEFF\uFFF9-\uFFFB]|[\u{E0000}-\u{E007F}]/gu;

/**
 * Quita los caracteres invisibles. Los de formato se borran (una palabra cortada
 * por uno queda entera); los de dirección pasan a ser un espacio.
 */
export function quitarInvisibles(t: string): string {
  return t.replace(DIRECCION, " ").replace(INVISIBLES, "");
}
