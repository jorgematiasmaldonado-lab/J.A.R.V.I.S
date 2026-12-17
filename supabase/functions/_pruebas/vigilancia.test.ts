// =====================================================================
// J.A.R.V.I.S. · Pruebas: vigilancia diaria
// Autor: Maldonado Jorge Matias
// =====================================================================
import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { armarInforme, type Chequeo, chequeoCopia, chequeoGithub, chequeoIncidentes, chequeoRegistro, chequeosActividad } from "../_compartido/vigilancia.ts";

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

// ---------------- Defensa D1 ----------------
const HUELLA = "a1b2c3d4e5f6".padEnd(64, "0");

Deno.test("vigilancia D1: cadena íntegra deja ancla y código corto", () => {
  const c = chequeoRegistro({ ok: true, filas: 120, ultima_pos: 120, ultima_huella: HUELLA, anclas: 3 });
  assert(c.ok);
  assertEquals(c.ancla, { pos: 120, huella: HUELLA });
  assert(c.detalle.includes("120 fila(s)"));
  assert(c.detalle.includes("fila 120 · a1b2c3d4e5f6"));
  // Una huella con formato raro no se usa como ancla
  assertEquals(chequeoRegistro({ ok: true, filas: 1, ultima_pos: 1, ultima_huella: "<script>" }).ancla, undefined);
  assertEquals(chequeoRegistro({ ok: true, filas: 0, ultima_huella: null }).ancla, undefined);
});

Deno.test("vigilancia D1: cadena rota explica qué pasó y no deja ancla", () => {
  const hueco = chequeoRegistro({ ok: false, filas: 41, roto_pos: 42, motivo: "hueco" });
  assertEquals(hueco.ok, false);
  assert(hueco.detalle.includes("falta la fila 42"));
  assertEquals(hueco.ancla, undefined);
  assert(hueco.arreglo!.includes("botón de pánico"));
  assert(chequeoRegistro({ ok: false, filas: 9, roto_pos: 10, motivo: "huella" }).detalle.includes("fila 10 fue modificada"));
  assert(chequeoRegistro({ ok: false, filas: 50, roto_pos: 30, motivo: "ancla" }).detalle.includes("recalculó"));
});

Deno.test("vigilancia D1: el informe de Telegram lleva el código del registro", () => {
  const registro = chequeoRegistro({ ok: true, filas: 7, ultima_pos: 7, ultima_huella: HUELLA });
  const lunes = armarInforme([{ nombre: "Modelo", ok: true, detalle: "ok" }, registro], { nombre: "señor", esLunes: true })!;
  assert(lunes.includes("🔗 Código del registro: fila 7 · a1b2c3d4e5f6"));
  // Un día común sin problemas no manda nada
  assertEquals(armarInforme([registro], { nombre: "señor", esLunes: false }), null);
  // Con un problema, el aviso lleva el código igual
  const malo = armarInforme([{ nombre: "Telegram", ok: false, detalle: "x" }, registro], { nombre: "señor", esLunes: false })!;
  assert(malo.includes("🔗 Código del registro"));
  // Cadena rota: aviso en rojo y sin código
  const roto = armarInforme([chequeoRegistro({ ok: false, filas: 3, roto_pos: 4, motivo: "hueco" })], { nombre: "señor", esLunes: false })!;
  assert(roto.includes("✗ Registro de actividad: falta la fila 4"));
  assert(!roto.includes("🔗"));
});

Deno.test("Vigilancia: incidentes del Analista (los leves no son problema)", () => {
  assertEquals(chequeoIncidentes([]).ok, true);
  const leve = chequeoIncidentes([{ nombre: "Caja", gravedad: 40 }]);
  assertEquals(leve.ok, true);
  const grave = chequeoIncidentes([{ nombre: "Caja", gravedad: 40 }, { nombre: "Ventas", gravedad: 85 }]);
  assertEquals(grave.ok, false);
  assert(grave.detalle.includes("2 abierto(s)") && grave.detalle.includes("Ventas (85/100)"));
  assert(grave.arreglo?.includes("Guardián"));
});
