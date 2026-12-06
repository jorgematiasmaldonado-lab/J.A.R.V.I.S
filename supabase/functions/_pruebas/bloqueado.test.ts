// =====================================================================
// J.A.R.V.I.S. · Pruebas: celular bloqueado (Fase 4B-2)
// Autor: Maldonado Jorge Matias
// Con el celular bloqueado, el modelo solo recibe herramientas generales
// y, aunque pida otra, el servidor no la ejecuta.
// =====================================================================

import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import { declaraciones, ejecutarHerramienta, HERRAMIENTAS_BLOQUEADO } from "../_compartido/herramientas/index.ts";
import { AJUSTES_POR_DEFECTO, type Contexto } from "../_compartido/herramientas/tipos.ts";
import { promptSistema } from "../_compartido/prompt.ts";
import { Seudonimizador } from "../_compartido/seudonimizar.ts";

Deno.test("bloqueado: el modelo solo ve clima, noticias y crear recordatorio", () => {
  const nombres = declaraciones(true).map((d) => d.name).sort();
  assertEquals(nombres, ["crear_recordatorio", "noticias", "obtener_clima"]);
  assertEquals(nombres.length, HERRAMIENTAS_BLOQUEADO.size, "todas las permitidas existen en el registro");
  assert(declaraciones().length > 20, "desbloqueado: todas");
});

Deno.test("bloqueado: una herramienta personal pedida igual no se ejecuta", async () => {
  const ctx: Contexto = { userId: "u", canal: "android", ajustes: AJUSTES_POR_DEFECTO, seud: new Seudonimizador(), emb: null, bloqueado: true };
  for (const nombre of ["buscar_memorias", "listar_eventos", "consultar_licencias", "preparar_whatsapp", "buscar_contacto", "listar_tareas"]) {
    const r = await ejecutarHerramienta(nombre, {}, ctx);
    assertStringIncludes(String(r.error), "bloqueado", nombre);
  }
});

Deno.test("bloqueado: el prompt avisa el modo y pide desbloquear", () => {
  const base = { nombreTrato: "señor", zonaHoraria: "America/Argentina/Cordoba", canal: "android" };
  const p = promptSistema({ ...base, bloqueado: true });
  assertStringIncludes(p, "MODO CELULAR BLOQUEADO");
  assertStringIncludes(p, "Desbloquee el celular, señor");
  assert(!promptSistema(base).includes("MODO CELULAR BLOQUEADO"));
});
