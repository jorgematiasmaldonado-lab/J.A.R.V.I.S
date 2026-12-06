// =====================================================================
// J.A.R.V.I.S. · Pruebas: Fase 5 (copia en Drive y su vigilancia)
// Autor: Maldonado Jorge Matias
// =====================================================================
import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { cuerpoMultipart, nombreCopiaValido, pareceCifrado } from "../_compartido/copia-drive.ts";
import { chequeoCopiaDrive } from "../_compartido/vigilancia.ts";

Deno.test("copia en Drive: solo acepta el nombre de una copia de Jarvis", () => {
  assert(nombreCopiaValido("copia-jarvis-2026-12-06.cms"));
  assertEquals(nombreCopiaValido("copia-jarvis-2026-12-06.tar.gz"), false);
  assertEquals(nombreCopiaValido("../copia-jarvis-2026-12-06.cms"), false);
  assertEquals(nombreCopiaValido("cualquier-cosa.cms"), false);
  assertEquals(nombreCopiaValido(null), false);
});

Deno.test("copia en Drive: nunca sube algo que no parezca cifrado", () => {
  const cifrado = new Uint8Array(200); cifrado[0] = 0x30;
  assert(pareceCifrado(cifrado));
  assertEquals(pareceCifrado(new TextEncoder().encode("-- SQL sin cifrar ".repeat(10))), false, "un .sql en texto no pasa");
  assertEquals(pareceCifrado(new Uint8Array([0x30, 1, 2])), false, "demasiado corto");
});

Deno.test("copia en Drive: el cuerpo multipart lleva los metadatos y el archivo intactos", () => {
  const bytes = new Uint8Array([0x30, 0xff, 0x00, 0x7f]);
  const cuerpo = cuerpoMultipart({ name: "copia-jarvis-2026-12-06.cms", parents: ["c1"] }, bytes, "LIM");
  const texto = new TextDecoder("latin1").decode(cuerpo);
  assert(texto.startsWith("--LIM\r\nContent-Type: application/json"));
  assert(texto.includes('"parents":["c1"]'));
  assert(texto.endsWith("\r\n--LIM--\r\n"));
  const inicio = texto.indexOf("application/octet-stream\r\n\r\n") + "application/octet-stream\r\n\r\n".length;
  assertEquals([...cuerpo.slice(inicio, inicio + 4)], [...bytes]);
});

Deno.test("vigilancia: copia en Drive", () => {
  const base = { googleConectado: true, permisoCopias: true, copiaUltima: "2026-12-06T06:30:00Z", driveUltima: "2026-12-06T06:31:00Z" };
  assert(chequeoCopiaDrive(base).ok);
  assert(chequeoCopiaDrive({ ...base, googleConectado: false }).ok, "sin Google no se exige");
  const sinPermiso = chequeoCopiaDrive({ ...base, permisoCopias: false });
  assertEquals(sinPermiso.ok, false);
  assert(sinPermiso.arreglo?.includes("Dar permisos"));
  assertEquals(chequeoCopiaDrive({ ...base, driveUltima: null }).ok, false, "nunca llegó");
  assertEquals(chequeoCopiaDrive({ ...base, driveUltima: "2026-11-29T06:31:00Z" }).ok, false, "la de Drive es de la semana anterior");
  assert(chequeoCopiaDrive({ ...base, copiaUltima: null, driveUltima: null }).ok, "sin copias todavía");
});
