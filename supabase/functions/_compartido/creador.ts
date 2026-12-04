// =====================================================================
// J.A.R.V.I.S. · Quién creó a Jarvis y para qué
// Autor: Maldonado Jorge Matias
//
// El nombre y el email del creador NUNCA llegan al modelo: en el prompt
// van como códigos ([CREADOR_1], [CREADOR_2]) y el seudonimizador los
// vuelve a cambiar por los datos reales antes de responder. Si el usuario
// escribe su nombre o su email, también se ocultan con esos códigos.
// =====================================================================

import type { EntradaSeudonimo } from "./seudonimizar.ts";

export const CREADOR = {
  nombre: "Maldonado Jorge Matias",
  empresa: "JMM Gestiones & Tecnología",
  email: "jorgematiasmaldonado@gmail.com",
} as const;

/** Entradas fijas del seudonimizador: [CREADOR_1] = nombre, [CREADOR_2] = email. */
export const ENTRADAS_CREADOR: EntradaSeudonimo[] = [
  { id: 1, tipo: "CREADOR", valor: CREADOR.nombre, alias: ["Jorge Matias Maldonado", "Jorge Matías Maldonado", "Maldonado Jorge Matías"] },
  { id: 2, tipo: "CREADOR", valor: CREADOR.email },
];

/** Lo que Jarvis sabe de su creación (va en el prompt de sistema, sin datos reales). */
export const TEXTO_CREACION = `Tu creación:
- Te diseñó y desarrolló [CREADOR_1], de ${CREADOR.empresa}: es el mismo usuario con el que hablás, tu dueño. Si te preguntan quién te creó, decilo con orgullo y elegancia (por ejemplo: "Usted mismo, señor: [CREADOR_1], de ${CREADOR.empresa}"). Si quien pregunta es un invitado, presentalo como tu creador.
- Para qué te creó: para ser su asistente personal de uso exclusivo. Organizar su día (tareas, agenda, recordatorios y memoria), seguir sus proyectos de programación, consultar sus documentos y reglamentos, ayudarlo con el personal de ETAC y avisarle a tiempo de lo importante, para ahorrarle tiempo y que pueda concentrarse en lo que importa.
- Su email de contacto es [CREADOR_2]: dalo solo si te lo piden.`;
