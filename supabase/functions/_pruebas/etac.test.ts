// =====================================================================
// J.A.R.V.I.S. · Pruebas de la Fase 3C-2: conector a Gestión de Personal ETAC
// Autor: Maldonado Jorge Matias
// Ejecutar: deno test --allow-env --allow-net=127.0.0.1 --allow-read supabase/functions/_pruebas
// =====================================================================

import { assertEquals } from "jsr:@std/assert@1.0.13";
import { armarPersonas } from "../_compartido/etac.ts";
import { horasTexto } from "../_compartido/herramientas/etac.ts";
import { Seudonimizador } from "../_compartido/seudonimizar.ts";

Deno.test("ETAC: arma personas con resumen y salud, nombres prolijos y la fecha más nueva", () => {
  const d = armarPersonas([
    { coleccion: "jarvis_resumen", persona_id: "p1", guardia: "A", updated_at: "2026-12-01T08:00:00Z", data: { nombre: "ACOSTA  MARIANO", guardia: "a", horas_min: "90", francos: { disponibles: 2 } } },
    { coleccion: "jarvis_salud", persona_id: "p1", guardia: "A", updated_at: "2026-12-01T09:30:00Z", data: { episodios: [{ tipo: "ART", desde: "2026-12-01", hasta: "2026-12-05", dias: 5, certificado_presentado: 1 }], dias_carrera: 3, tope_carrera: 180 } },
    { coleccion: "otra", persona_id: "", guardia: null, updated_at: "2027-01-01T00:00:00Z", data: {} },
  ]);
  assertEquals(d.personas.length, 1);
  assertEquals(d.personas[0].nombre, "Acosta Mariano");
  assertEquals(d.personas[0].guardia, "A");
  assertEquals(d.personas[0].horas_min, 90);
  assertEquals(d.personas[0].salud?.episodios[0].certificado_presentado, true);
  assertEquals(d.actualizado, "2026-12-01T09:30:00Z");
});

Deno.test("horasTexto: minutos a horas legibles", () => {
  assertEquals(horasTexto(1530), "25 h 30 min");
  assertEquals(horasTexto(120), "2 h");
  assertEquals(horasTexto(-90), "-1 h 30 min");
});

Deno.test("el seudonimizador aprende nombres en medio de una charla (y prioriza el más largo)", () => {
  const s = new Seudonimizador([{ id: 1, tipo: "PERSONA", valor: "Acosta" }]);
  s.agregar([{ id: 2, tipo: "PERSONA", valor: "Acosta Mariano", alias: ["Mariano Acosta"] }, { id: 1, tipo: "PERSONA", valor: "Acosta" }]);
  assertEquals(s.ocultar("Mariano Acosta y Acosta Mariano; otro Acosta"), "[PERSONA_2] y [PERSONA_2]; otro [PERSONA_1]");
});

Deno.test("ETAC: el motivo del rechazo se explica sin mostrar credenciales", async () => {
  const { motivoIngreso } = await import("../_compartido/etac.ts");
  const assert = (c: boolean, m: string) => { if (!c) throw new Error(m); };
  assert(motivoIngreso({ code: "email_not_confirmed", status: 400 }).includes("confirmación"), "correo sin confirmar");
  assert(motivoIngreso({ code: "invalid_credentials", status: 400 }).includes("ETAC_EMAIL y ETAC_CLAVE"), "credenciales");
  assert(motivoIngreso({ message: "Invalid API key", status: 401 }).includes("ETAC_CLAVE_PUBLICA"), "clave pública");
  assert(motivoIngreso(null).includes("revise"), "sin respuesta");
});
