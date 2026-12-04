// =====================================================================
// J.A.R.V.I.S. · Pruebas: vigilancia diaria
// Autor: Maldonado Jorge Matias
// =====================================================================
import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { armarInforme, type Chequeo, chequeoCopia, chequeoGithub, chequeosActividad } from "../_compartido/vigilancia.ts";

const ahora = new Date("2026-12-07T11:00:00Z");

Deno.test("vigilancia: copia de seguridad", () => {
  assertEquals(chequeoCopia(null, ahora).ok, false);
  assert(chequeoCopia("2026-12-06T04:00:00Z", ahora).ok);
  const vieja = chequeoCopia("2026-11-25T04:00:00Z", ahora);
  assertEquals(vieja.ok, false);
  assert(vieja.detalle.includes("12 días"));
});

Deno.test("vigilancia: token de GitHub por vencer", () => {
  assert(chequeoGithub({ ok: true, vence: "2027-11-30T00:00:00Z" }, ahora).ok);
  const pronto = chequeoGithub({ ok: true, vence: "2026-12-20T00:00:00Z" }, ahora);
  assertEquals(pronto.ok, false);
  assert(pronto.detalle.includes("13 día"));
  assertEquals(chequeoGithub({ ok: false, vence: null, error: "401" }, ahora).ok, false);
});

Deno.test("vigilancia: errores y accesos rechazados", () => {
  const [e1, a1] = chequeosActividad(1, 2);
  assert(e1.ok && a1.ok);
  const [e2, a2] = chequeosActividad(5, 9);
  assertEquals(e2.ok, false);
  assertEquals(a2.ok, false);
  assert(a2.arreglo!.includes("pánico"));
});

Deno.test("vigilancia: si todo anda, solo escribe los lunes", () => {
  const bien: Chequeo[] = [{ nombre: "Modelo", ok: true, detalle: "responde" }, { nombre: "Reloj", ok: true, detalle: "sin fallas" }];
  assertEquals(armarInforme(bien, { nombre: "señor", esLunes: false }), null);
  const lunes = armarInforme(bien, { nombre: "señor", esLunes: true })!;
  assert(lunes.includes("todo en orden") && lunes.includes("✓ Modelo"));
});

Deno.test("vigilancia: con problemas, escribe cualquier día con qué pasa y cómo arreglarlo", () => {
  const t = armarInforme([
    { nombre: "Modelo", ok: true, detalle: "responde" },
    { nombre: "Google", ok: false, detalle: "perdí el permiso", arreglo: "Vuelva a conectar Google." },
  ], { nombre: "señor", esLunes: false })!;
  assert(t.includes("1 problema"));
  assert(t.includes("✗ Google: perdí el permiso."));
  assert(t.includes("→ Vuelva a conectar Google."));
  assert(!t.includes("Modelo: responde"), "no repite lo que anda bien");
});
