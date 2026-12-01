// =====================================================================
// J.A.R.V.I.S. · Pruebas de la Fase 4A: WhatsApp (número y enlace)
// Autor: Maldonado Jorge Matias
// Ejecutar: deno test --allow-env --allow-net=127.0.0.1 --allow-read supabase/functions/_pruebas
// =====================================================================

import { assertEquals, assertThrows } from "jsr:@std/assert@1.0.13";
import { enlaceWhatsapp, numeroLegible, numeroWhatsapp } from "../_compartido/whatsapp.ts";
import { Seudonimizador } from "../_compartido/seudonimizar.ts";

Deno.test("WhatsApp: números argentinos en formato internacional (54 9 …)", () => {
  assertEquals(numeroWhatsapp("0351 15-555-1234"), "5493515551234");
  assertEquals(numeroWhatsapp("011 15 5555-1234"), "5491155551234");
  assertEquals(numeroWhatsapp("3541 15 22-3344"), "5493541223344");
  assertEquals(numeroWhatsapp("+54 9 3541 22-3344"), "5493541223344");
  assertEquals(numeroWhatsapp("+54 3541 22-3344"), "5493541223344");
  assertEquals(numeroWhatsapp("3541223344"), "5493541223344");
  assertEquals(numeroWhatsapp("0054 9 351 555 1234"), "5493515551234");
});

Deno.test("WhatsApp: otros países tal cual y números incompletos rechazados", () => {
  assertEquals(numeroWhatsapp("+34 612 345 678"), "34612345678");
  assertEquals(numeroWhatsapp("15-555-1234"), null); // sin característica
  assertEquals(numeroWhatsapp("hola"), null);
  assertEquals(numeroWhatsapp(""), null);
});

Deno.test("WhatsApp: enlace oficial con el texto codificado", () => {
  assertEquals(enlaceWhatsapp("5493515551234", "Llego tarde & 20'"), "https://wa.me/5493515551234?text=Llego%20tarde%20%26%2020'");
  assertThrows(() => enlaceWhatsapp("javascript:alert(1)", "x"));
  assertThrows(() => enlaceWhatsapp("12", "x"));
  assertEquals(numeroLegible("5493515551234"), "+54 9 351 555-1234");
});

Deno.test("WhatsApp: el número de la tarjeta no le llega al modelo", () => {
  const s = new Seudonimizador();
  const oculto = JSON.stringify(s.ocultarObjeto({ detalle: [`Número: ${numeroLegible("5493515551234")}`] }));
  assertEquals(oculto.includes("555"), false);
});
