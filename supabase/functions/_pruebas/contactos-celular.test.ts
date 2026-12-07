// =====================================================================
// J.A.R.V.I.S. · Pruebas: contactos del celular (Fase 4E)
// Autor: Maldonado Jorge Matias
// Se mezclan con los de Google sin repetir y sus nombres no llegan a Gemini.
// =====================================================================

import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { contactosDelCelular, entradasSeudonimo, mezclar } from "../_compartido/contactos.ts";
import { Seudonimizador } from "../_compartido/seudonimizar.ts";

const google = [
  { nombre: "Juan Gómez", telefonos: ["351 555-1234"], emails: ["juan@ejemplo.com"] },
  { nombre: "Ana Ríos", telefonos: [], emails: [] },
];

Deno.test("contactos: se mezclan sin repetir (mismo número o mismo nombre) y se marca el origen", () => {
  const celular = contactosDelCelular([
    { nombre: "Juancito", telefonos: ["+54 9 351 555-1234"] }, // mismo número que Juan Gómez
    { nombre: "ana rios", telefonos: ["3541 22-3344"] },        // mismo nombre que Ana Ríos
    { nombre: "Tío Beto SIM", telefonos: ["3541 11-2233"] },    // solo en la SIM
  ]);
  const r = mezclar(google, celular);
  assertEquals(r.length, 3);
  assertEquals(r.find((c) => c.nombre === "Ana Ríos")!.telefonos, ["3541 22-3344"], "suma el número que Google no tenía");
  assertEquals(r.find((c) => c.nombre === "Tío Beto SIM")!.origen, "celular");
  assertEquals(r.find((c) => c.nombre === "Juan Gómez")!.origen, "google");
  assertEquals(google[1].telefonos, [], "la caché de Google no se modifica");
});

Deno.test("contactos: lo que manda la app se limpia y se acota", () => {
  const muchos = Array.from({ length: 15 }, (_, i) => ({ nombre: `Persona ${i}`, telefonos: ["351 555-0000", "12", "x"] }));
  const r = contactosDelCelular([{ nombre: "A", telefonos: [] }, ...muchos]);
  assertEquals(r.length, 9, "máximo 10 y sin nombres de una letra");
  assertEquals(r[0].telefonos, ["351 555-0000"], "solo números de verdad");
  assertEquals(r[0].emails, [], "no viajan emails");
});

Deno.test("contactos: un nombre que solo está en el celular no llega a Gemini", () => {
  const celular = contactosDelCelular([{ nombre: "Tío Beto", telefonos: ["3541 11-2233"] }]);
  const s = new Seudonimizador();
  s.agregar(entradasSeudonimo(celular));
  const oculto = s.ocultar("Mandale a tío beto al 3541 11-2233 que llego tarde");
  assert(!/beto/i.test(oculto) && !oculto.includes("2233"), oculto);
  assertEquals(s.revelar("[PERSONA_900001]"), "Tío Beto");
});
