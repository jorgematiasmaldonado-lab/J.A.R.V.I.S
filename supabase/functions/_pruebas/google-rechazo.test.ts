// =====================================================================
// J.A.R.V.I.S. · Pruebas: explicación de los rechazos de Google
// Autor: Maldonado Jorge Matias
// =====================================================================
import { assertStringIncludes } from "jsr:@std/assert@1.0.13";
import { motivoRechazo } from "../_compartido/google-datos.ts";

const PEOPLE = "https://people.googleapis.com/v1/people/me/connections?pageSize=1000";
const DRIVE = "https://www.googleapis.com/drive/v3/files?q=x";

Deno.test("People API sin habilitar: pide habilitarla, no reconectar", () => {
  const cuerpo = JSON.stringify({ error: { code: 403, status: "PERMISSION_DENIED",
    message: "People API has not been used in project 123 before or it is disabled.",
    details: [{ reason: "SERVICE_DISABLED" }] } });
  const m = motivoRechazo(PEOPLE, 403, cuerpo);
  assertStringIncludes(m, "People API no está habilitada");
  assertStringIncludes(m, "No hace falta reconectar");
});

Deno.test("Drive API sin habilitar (accessNotConfigured)", () => {
  assertStringIncludes(motivoRechazo(DRIVE, 403, '{"error":{"errors":[{"reason":"accessNotConfigured"}]}}'), "Google Drive API no está habilitada");
});

Deno.test("Falta el permiso o el token no sirve: pide reconectar", () => {
  assertStringIncludes(motivoRechazo(PEOPLE, 403, '{"error":{"details":[{"reason":"ACCESS_TOKEN_SCOPE_INSUFFICIENT"}]}}'), "vuelva a conectar");
  assertStringIncludes(motivoRechazo(PEOPLE, 401, "SERVICE_DISABLED"), "vuelva a conectar");
});
