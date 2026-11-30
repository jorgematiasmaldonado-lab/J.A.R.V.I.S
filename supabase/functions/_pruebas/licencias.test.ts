// =====================================================================
// J.A.R.V.I.S. · Pruebas de la Fase 3B: cifrado de nombres y licencias
// Autor: Maldonado Jorge Matias
// Ejecutar: deno test --allow-env --allow-net=127.0.0.1 --allow-read supabase/functions/_pruebas
// =====================================================================

import { assert, assertEquals, assertNotEquals, assertRejects } from "jsr:@std/assert@1.0.13";
import { cifrar, derivarClaves, descifrar, ErrorCifrado, estaCifrado, huella } from "../_compartido/cifrado.ts";
import {
  apodos, diferencias, enFecha, enRango, nombrePropio, novedadesDelDia, type PersonaCronograma, rangoEnPalabras,
} from "../_compartido/licencias.ts";
import { Seudonimizador } from "../_compartido/seudonimizar.ts";

const CLAVE = btoa(String.fromCharCode(...new Uint8Array(32).map((_, i) => i * 7 + 3)));

// ---------------------------------------------------------------------
// Cifrado
// ---------------------------------------------------------------------
Deno.test("cifrado: ida y vuelta, IV distinto cada vez y formato v1", async () => {
  const c = await derivarClaves(CLAVE);
  const a = await cifrar(c, "Gómez Juan Carlos"), b = await cifrar(c, "Gómez Juan Carlos");
  assertNotEquals(a, b, "el mismo nombre no debe dar el mismo texto cifrado");
  assert(estaCifrado(a) && !a.includes("mez"), "no debe verse el nombre");
  assertEquals(await descifrar(c, a), "Gómez Juan Carlos");
});

Deno.test("cifrado: un dato alterado o con otra clave no se descifra", async () => {
  const c = await derivarClaves(CLAVE);
  const a = await cifrar(c, "Pérez Ana");
  const alterado = a.slice(0, -2) + (a.endsWith("A") ? "BB" : "AA");
  await assertRejects(() => descifrar(c, alterado), ErrorCifrado);
  const otra = await derivarClaves(btoa(String.fromCharCode(...new Uint8Array(32).fill(9))));
  await assertRejects(() => descifrar(otra, a), ErrorCifrado);
  await assertRejects(() => derivarClaves(btoa("corta")), ErrorCifrado);
});

Deno.test("huella: igual sin importar acentos, mayúsculas ni el orden; distinta por tipo y clave", async () => {
  const c = await derivarClaves(CLAVE);
  const h = await huella(c, "PERSONA", "Pérez Juan");
  assertEquals(await huella(c, "PERSONA", "JUAN  PEREZ"), h);
  assertEquals(h.length, 64);
  assertNotEquals(await huella(c, "ORG", "Pérez Juan"), h);
  assertNotEquals(await huella(c, "PERSONA", "Pérez Juana"), h);
  const otra = await derivarClaves(btoa(String.fromCharCode(...new Uint8Array(32).fill(1))));
  assertNotEquals(await huella(otra, "PERSONA", "Pérez Juan"), h, "sin la clave no se puede adivinar la huella");
});

// ---------------------------------------------------------------------
// Nombres y apodos
// ---------------------------------------------------------------------
Deno.test("nombre propio y apodos (apellido solo si no se repite)", () => {
  assertEquals(nombrePropio("GOMEZ  JUAN CARLOS"), "Gomez Juan Carlos");
  const todos = ["Gomez Juan Carlos", "Perez Ana", "Perez Luis", "Ruiz Eva"];
  assertEquals(apodos("Gomez Juan Carlos", todos), ["Juan Carlos Gomez", "Gomez"]);
  assertEquals(apodos("Perez Ana", todos), ["Ana Perez"], "dos Pérez: el apellido solo sería ambiguo");
  assertEquals(apodos("Ruiz Eva", todos), ["Eva Ruiz", "Ruiz"], "apellidos cortos comunes (Ruiz, Sosa) también");
  assertEquals(apodos("Paz Eva", ["Paz Eva"]), ["Eva Paz"], "con menos de 4 letras el apellido solo no va");
});

Deno.test("los nombres del cronograma (con apodos) quedan ocultos para el modelo", () => {
  const todos = ["Gomez Juan Carlos", "Perez Ana", "Perez Luis"];
  const s = new Seudonimizador(todos.map((v, i) => ({ id: i + 1, tipo: "PERSONA" as const, valor: v, alias: apodos(v, todos) })));
  const t = s.ocultar("¿Cuándo vuelve Gómez? ¿Y Juan Carlos Gómez? Ana Pérez está de licencia.");
  assertEquals(t, "¿Cuándo vuelve [PERSONA_1]? ¿Y [PERSONA_1]? [PERSONA_2] está de licencia.");
});

// ---------------------------------------------------------------------
// Fechas, versiones y consultas
// ---------------------------------------------------------------------
Deno.test("rangos en palabras", () => {
  assertEquals(rangoEnPalabras("2027-02-03", "2027-02-12"), "del 3 al 12 de febrero");
  assertEquals(rangoEnPalabras("2027-01-28", "2027-02-05"), "del 28 de enero al 5 de febrero");
  assertEquals(rangoEnPalabras("2026-12-28", "2027-01-05"), "del 28 de diciembre de 2026 al 5 de enero de 2027");
  assertEquals(rangoEnPalabras("2027-03-01", "2027-03-01"), "el 1 de marzo");
});

Deno.test("diferencias entre versiones: cambios de fecha, guardia, altas y bajas", () => {
  const antes = new Map([
    [1, { guardia: "A", franjas: [{ desde: "2027-02-03", hasta: "2027-02-12" }] }],
    [2, { guardia: "B", franjas: [{ desde: "2027-01-10", hasta: "2027-01-20" }] }],
    [3, { guardia: "C", franjas: [] }],
  ]);
  const ahora = new Map([
    [1, { guardia: "A", franjas: [{ desde: "2027-02-10", hasta: "2027-02-19" }] }],
    [2, { guardia: "C", franjas: [{ desde: "2027-01-10", hasta: "2027-01-20" }] }],
    [4, { guardia: "A", franjas: [{ desde: "2027-03-01", hasta: "2027-03-10" }] }],
  ]);
  const nombres: Record<number, string> = { 1: "Gómez", 2: "Díaz", 3: "Ruiz", 4: "Sosa" };
  assertEquals(diferencias(antes, ahora, (id) => nombres[id]), [
    "Gómez pasó del 3 al 12 de febrero a del 10 al 19 de febrero.",
    "Díaz pasó de la guardia B a la C.",
    "Sosa se agregó al cronograma (del 1 al 10 de marzo).",
    "Ruiz ya no figura en el cronograma.",
  ]);
  assertEquals(diferencias(antes, antes, (id) => nombres[id]), [], "sin cambios no hay avisos");
});

const C: PersonaCronograma[] = [
  { persona_id: 1, nombre: "Gomez Juan", guardia: "A", disponibles: 20, usados: 10, restantes: 10, franjas: [{ desde: "2027-01-10", hasta: "2027-01-19" }] },
  { persona_id: 2, nombre: "Perez Ana", guardia: "A", disponibles: 20, usados: 20, restantes: 0, franjas: [{ desde: "2027-01-15", hasta: "2027-01-24" }, { desde: "2027-07-01", hasta: "2027-07-10" }] },
  { persona_id: 3, nombre: "Diaz Luis", guardia: "A", disponibles: 20, usados: 0, restantes: 20, franjas: [] },
  { persona_id: 4, nombre: "Ruiz Eva", guardia: "B", disponibles: 20, usados: 10, restantes: 10, franjas: [{ desde: "2027-01-09", hasta: "2027-01-15" }] },
];

Deno.test("quién está de licencia en una fecha, cuándo vuelve y guardias cortas", () => {
  const r = enFecha(C, "2027-01-15", 2);
  assertEquals(r.de_licencia.map((x) => x.persona), ["Gomez Juan", "Perez Ana", "Ruiz Eva"]);
  assertEquals(r.de_licencia[0].vuelve, "2027-01-20");
  const a = r.por_guardia.find((g) => g.guardia === "A")!;
  assertEquals([a.total, a.de_licencia, a.presentes, a.corta], [3, 2, 1, true]);
  assertEquals(enFecha(C, "2027-01-15", 0).por_guardia.some((g) => g.corta), false, "sin mínimo no hay alerta");
  assertEquals(enFecha(C, "2027-03-01", 2).de_licencia.length, 0);
});

Deno.test("licencias en un período y novedades del día", () => {
  assertEquals(enRango(C, "2027-07-01", "2027-07-31").map((x) => x.persona), ["Perez Ana"]);
  assertEquals(enRango(C, "2027-01-01", "2027-01-31").length, 3);
  const n = novedadesDelDia(C, "2027-01-15", 2);
  assertEquals(n.inician_licencia.map((x) => x.persona), ["Perez Ana"]);
  assertEquals(novedadesDelDia(C, "2027-01-16", 0).vuelven_de_licencia.map((x) => x.persona), ["Ruiz Eva"]);
  assertEquals(n.guardias_cortas.map((g) => g.guardia), ["A", "B"]);
});
