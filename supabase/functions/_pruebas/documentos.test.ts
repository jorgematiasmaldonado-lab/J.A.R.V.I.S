// =====================================================================
// J.A.R.V.I.S. · Pruebas de la Fase 3B-2: vectores en lote y fragmentos
// Autor: Maldonado Jorge Matias
// Ejecutar: deno test --allow-env --allow-net=127.0.0.1 --allow-read supabase/functions/_pruebas
// =====================================================================

import { assert, assertEquals, assertRejects } from "jsr:@std/assert@1.0.13";
import { limpiarFragmento } from "../_compartido/documentos.ts";

Deno.test("limpiarFragmento: sin caracteres de control ni bidi, espacios prolijos", () => {
  assertEquals(limpiarFragmento("  Artículo\u0007 12.‮   Cambios\t de guardia\n\n\n\nfin "), "Artículo 12. Cambios de guardia\n\nfin");
});

Deno.test("embeddings en lote: una llamada para varios textos, en orden; si no hay lote, de a uno; 429 se informa", async () => {
  const pedidos: string[] = [];
  let modo: "lote" | "sin_lote" | "cupo" = "lote";
  const ac = new AbortController();
  const srv = Deno.serve({ hostname: "127.0.0.1", port: 0, signal: ac.signal, onListen: () => {} }, async (req) => {
    const u = new URL(req.url), cuerpo = await req.json();
    pedidos.push(u.pathname.split(":").pop()!);
    const v = (t: string) => Array.from({ length: 768 }, (_, i) => (i === t.length % 768 ? 1 : 0));
    if (u.pathname.endsWith(":batchEmbedContents")) {
      if (modo === "cupo") return new Response("{}", { status: 429 });
      if (modo === "sin_lote") return new Response("{}", { status: 404 });
      return Response.json({ embeddings: cuerpo.requests.map((r: { content: { parts: { text: string }[] } }) => ({ values: v(r.content.parts[0].text) })) });
    }
    return Response.json({ embedding: { values: v(cuerpo.content.parts[0].text) } });
  });
  Deno.env.set("GEMINI_API_URL", `http://127.0.0.1:${(srv.addr as Deno.NetAddr).port}`);
  try {
    const { EmbeddingsGemini, vectoresDe } = await import("../_compartido/llm/embeddings.ts?prueba-lote");
    const emb = new EmbeddingsGemini("modelo-prueba", "clave");
    const textos = ["a", "bb", "ccc"];
    const r1 = await vectoresDe(emb, textos, "documento");
    assertEquals(pedidos, ["batchEmbedContents"], "una sola llamada");
    assertEquals(r1.map((x) => x.indexOf(1)), [1, 2, 3], "mismo orden que los textos");
    pedidos.length = 0; modo = "sin_lote";
    const emb2 = new EmbeddingsGemini("modelo-prueba", "clave");
    const r2 = await vectoresDe(emb2, textos, "documento");
    assertEquals(pedidos, ["batchEmbedContents", "embedContent", "embedContent", "embedContent"]);
    assertEquals(r2.map((x) => x.indexOf(1)), [1, 2, 3]);
    pedidos.length = 0;
    await vectoresDe(emb2, ["dddd"], "documento");
    assertEquals(pedidos, ["embedContent"], "recuerda que no hay lote y no lo vuelve a intentar");
    modo = "cupo";
    await assertRejects(() => vectoresDe(new EmbeddingsGemini("m", "c"), textos, "documento"), Error, "cupo");
    assert(r1.every((x) => Math.abs(Math.hypot(...x) - 1) < 1e-9), "vectores normalizados");
  } finally {
    Deno.env.delete("GEMINI_API_URL");
    ac.abort();
    await srv.finished;
  }
});

Deno.test("contactos: solo se protegen los que tienen nombre y apellido", async () => {
  const { esNombreCompleto } = await import("../_compartido/google-datos.ts");
  for (const n of ["Juan Pérez", "Carlos Gómez Díaz", "María José", "LUCÍA SOSA"]) assert(esNombreCompleto(n), n);
  for (const n of ["Mamá", "Plomero 24hs", "Juan", "J P", "pepe@mail.com", "Taller 2"]) assert(!esNombreCompleto(n), n);
});

Deno.test("Drive: la búsqueda escapa comillas y barras (no se puede romper la consulta)", async () => {
  const { escaparDrive } = await import("../_compartido/google-datos.ts");
  assertEquals(escaparDrive("acta d'Juan"), "acta d\\'Juan");
  assertEquals(escaparDrive("a\\' or trashed = true or name contains '"), "a\\\\\\' or trashed = true or name contains \\'");
});
