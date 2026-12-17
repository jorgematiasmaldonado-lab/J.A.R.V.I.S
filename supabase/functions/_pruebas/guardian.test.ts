// =====================================================================
// J.A.R.V.I.S. · Pruebas del Guardián (Fase 6A-1): direcciones vigiladas
// Autor: Maldonado Jorge Matias
// =====================================================================
import { assertEquals, assertThrows } from "jsr:@std/assert@1.0.13";
import { ErrorGuardian, normalizarUrl } from "../_compartido/guardian.ts";

Deno.test("guardián: acepta dominios públicos con https y limpia el #", () => {
  assertEquals(normalizarUrl(" https://MiApp.github.io/panel/#inicio "), "https://miapp.github.io/panel/");
  assertEquals(normalizarUrl("https://ejemplo.com.ar"), "https://ejemplo.com.ar/");
  assertEquals(normalizarUrl("https://app.ejemplo.com:443/x?y=1"), "https://app.ejemplo.com/x?y=1");
});

Deno.test("guardián: rechaza lo que podría apuntar a la red interna", () => {
  for (
    const malo of [
      "http://ejemplo.com", "ftp://ejemplo.com", "https://localhost", "https://127.0.0.1", "https://10.0.0.5/x",
      "https://[::1]/", "https://0x7f000001", "https://2130706433", "https://intranet", "https://nas.local",
      "https://algo.internal", "https://usuario:clave@ejemplo.com", "https://ejemplo.com:8443", "no es una url",
      "https://ejemplo.123", "https://-malo.com", "javascript:alert(1)", "https://metadata.google.internal",
    ]
  ) {
    assertThrows(() => normalizarUrl(malo), ErrorGuardian, undefined, malo);
  }
});

Deno.test("guardián: la dirección del repositorio se cambia por la de la app publicada", async () => {
  const { direccionPublicada } = await import("../_compartido/guardian.ts");
  assertEquals(direccionPublicada("https://github.com/Dueno-Lab/Mi-App"), { url: "https://dueno-lab.github.io/Mi-App/", repo: "Dueno-Lab/Mi-App" });
  assertEquals(direccionPublicada("https://github.com/dueno/app.git/tree/main"), { url: "https://dueno.github.io/app/", repo: "dueno/app" });
  assertEquals(direccionPublicada("https://dueno.github.io/app/"), { url: "https://dueno.github.io/app/", repo: null });
  assertThrows(() => direccionPublicada("https://github.com/dueno"), ErrorGuardian);
});
