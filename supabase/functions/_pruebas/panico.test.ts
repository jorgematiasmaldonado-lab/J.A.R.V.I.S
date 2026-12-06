// =====================================================================
// J.A.R.V.I.S. · Pruebas: botón de pánico
// Autor: Maldonado Jorge Matias
// =====================================================================
import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { esPalabraPanico, pedidoVigente, textoPanico } from "../_compartido/panico.ts";
import { SESION_MAX_DIAS, sesionDentroDePlazo, sesionVigente } from "../_compartido/seguridad.ts";

const corte = "2026-12-05T10:00:00.000Z";
const seg = (iso: string) => Math.floor(Date.parse(iso) / 1000);

Deno.test("pánico: sin corte, toda sesión vale", () => {
  assert(sesionVigente({ amr: [] }, null));
});

Deno.test("pánico: una sesión iniciada antes queda afuera (aunque el token se haya renovado después)", () => {
  // La renovación cambia iat pero NO las horas de amr
  const claims = { iat: seg("2026-12-05T10:30:00Z"), amr: [{ method: "otp", timestamp: seg("2026-12-05T09:00:00Z") }, { method: "totp", timestamp: seg("2026-12-05T09:00:05Z") }] };
  assertEquals(sesionVigente(claims, corte), false);
});

Deno.test("pánico: una sesión nueva (TOTP después del corte) vale", () => {
  const claims = { amr: [{ method: "otp", timestamp: seg("2026-12-05T09:59:00Z") }, { method: "totp", timestamp: seg("2026-12-05T10:05:00Z") }] };
  assert(sesionVigente(claims, corte));
});

Deno.test("pánico: un token sin amr no pasa el corte", () => {
  assertEquals(sesionVigente({}, corte), false);
  assertEquals(sesionVigente({ amr: "x" }, corte), false);
});

Deno.test("pánico: la palabra CERRAR, sin importar mayúsculas ni espacios", () => {
  assert(esPalabraPanico(" cerrar "));
  assert(esPalabraPanico("CERRAR"));
  assertEquals(esPalabraPanico("cerrar todo"), false);
  assertEquals(esPalabraPanico(null), false);
});

Deno.test("pánico: en Telegram hay 2 minutos para responder", () => {
  const ahora = new Date("2026-12-05T10:01:59Z");
  assert(pedidoVigente("2026-12-05T10:00:00Z", ahora));
  assertEquals(pedidoVigente("2026-12-05T09:59:59Z", ahora), false);
  assertEquals(pedidoVigente("2026-12-05T10:05:00Z", ahora), false, "un pedido del futuro no vale");
  assertEquals(pedidoVigente(null, ahora), false);
});

Deno.test("pánico: el mensaje explica cómo volver", () => {
  const t = textoPanico({ confirmaciones: 2, sesiones: 3 });
  assert(t.includes("2 confirmación"));
  assert(t.includes("Ajustes → Conexiones"));
});

// ---------------- Fase 5: la sesión vence a los 7 días ----------------
const ahora = Date.parse("2026-12-06T12:00:00Z");
const conVerificacion = (dias: number) => ({ amr: [{ method: "otp", timestamp: Math.floor(ahora / 1000 - dias * 86400) - 30 }, { method: "totp", timestamp: Math.floor(ahora / 1000 - dias * 86400) }] });

Deno.test("sesión: dura 7 días", () => {
  assertEquals(SESION_MAX_DIAS, 7);
});

Deno.test("sesión: verificada hace 6,9 días sigue valiendo; hace 7,1 días ya no", () => {
  assert(sesionDentroDePlazo(conVerificacion(6.9), ahora));
  assertEquals(sesionDentroDePlazo(conVerificacion(7.1), ahora), false);
});

Deno.test("sesión: renovar el token no la estira (cuenta la hora de amr, no iat)", () => {
  assertEquals(sesionDentroDePlazo({ ...conVerificacion(8), iat: Math.floor(ahora / 1000) }, ahora), false);
});

Deno.test("sesión: un token sin amr no vale", () => {
  assertEquals(sesionDentroDePlazo({}, ahora), false);
  assertEquals(sesionDentroDePlazo({ amr: "x" }, ahora), false);
});
