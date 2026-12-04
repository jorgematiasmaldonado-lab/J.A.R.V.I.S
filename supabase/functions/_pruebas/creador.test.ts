// =====================================================================
// J.A.R.V.I.S. · Pruebas: quién creó a Jarvis (sin datos reales al modelo)
// Autor: Maldonado Jorge Matias
// Ejecutar: deno test supabase/functions/_pruebas
// =====================================================================

import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import { Seudonimizador } from "../_compartido/seudonimizar.ts";
import { promptSistema } from "../_compartido/prompt.ts";
import { CREADOR } from "../_compartido/creador.ts";

Deno.test("creador: el prompt habla del creador solo con códigos", () => {
  const p = promptSistema({ nombreTrato: "señor", zonaHoraria: "America/Argentina/Cordoba", canal: "web" });
  assertStringIncludes(p, "[CREADOR_1]");
  assertStringIncludes(p, "[CREADOR_2]");
  assertStringIncludes(p, "Para qué te creó");
  assert(!p.includes(CREADOR.nombre), "el nombre real no va en el prompt");
  assert(!p.includes(CREADOR.email), "el email real no va en el prompt");
  assert(!/maldonado/i.test(p), "ninguna parte del nombre va en el prompt");
});

Deno.test("creador: la respuesta del modelo se revela con los datos reales", () => {
  const s = new Seudonimizador();
  assertEquals(
    s.revelar("Usted mismo, señor: [CREADOR_1]. Su email es [CREADOR_2]."),
    `Usted mismo, señor: ${CREADOR.nombre}. Su email es ${CREADOR.email}.`,
  );
  // En streaming, con el código partido en dos pedazos
  const r = s.revelador();
  assertEquals(r.agregar("Lo creó [CREA") + r.agregar("DOR_1], señor.") + r.cerrar(), `Lo creó ${CREADOR.nombre}, señor.`);
});

Deno.test("creador: si el usuario escribe su nombre o su email, se ocultan", () => {
  const s = new Seudonimizador([{ id: 1, tipo: "PERSONA", valor: "Otra Persona" }]);
  assertEquals(s.ocultar("Soy Jorge Matías Maldonado"), "Soy [CREADOR_1]");
  assertEquals(s.ocultar(`Escribime a ${CREADOR.email.toUpperCase()}`), "Escribime a [CREADOR_2]");
  // La lista propia sigue funcionando y no choca con los códigos del creador
  assertEquals(s.ocultar("Otra Persona"), "[PERSONA_1]");
});
