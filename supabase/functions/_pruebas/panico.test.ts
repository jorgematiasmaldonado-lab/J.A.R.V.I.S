// =====================================================================
// J.A.R.V.I.S. · Pruebas: botón de pánico
// Autor: Maldonado Jorge Matias
// =====================================================================
import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { esPalabraPanico, pedidoVigente, textoPanico } from "../_compartido/panico.ts";
import { sesionVigente } from "../_compartido/seguridad.ts";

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
