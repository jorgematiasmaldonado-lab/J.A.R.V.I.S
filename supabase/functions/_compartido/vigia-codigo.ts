// =====================================================================
// J.A.R.V.I.S. · Vigía del código (Fase 6B)
// Autor: Maldonado Jorge Matias
//
// Cada hora el reloj lee los avisos de seguridad que GitHub ya calcula en
// cada repositorio y guarda un resumen por repositorio en vigia_codigo:
//   - librerías con fallas conocidas (Dependabot);
//   - claves expuestas (secret scanning; en un repositorio privado, el
//     revisor diario de claves que corre en GitHub Actions);
//   - código riesgoso (CodeQL).
// Lo grave (una clave expuesta, una librería o un código con falla
// CRÍTICA) se avisa por Telegram en el momento, una sola vez por aviso.
// Lo demás va al resumen de las 8.
// Reglas: solo lectura; Gemini no interviene; la clave filtrada nunca se
// guarda, ni se muestra, ni se manda; a la auditoría van solo cantidades.
// =====================================================================

import {
  type AvisoClave, type AvisoCodigo, type AvisoLibreria, ErrorGitHub, type Fuente, githubConfigurado, type Lectura,
  listarRepos, type RevisorClaves, avisosClaves, avisosCodigo, avisosLibrerias, ultimoRevisorClaves,
} from "./github.ts";
import { admin, registrarActividad } from "./seguridad.ts";
import { enviar } from "./telegram.ts";

const EN_PARALELO = 4;
const MAX_LINEAS_AVISO = 5;

export interface Lecturas {
  librerias: Lectura<AvisoLibreria>;
  claves: Lectura<AvisoClave>;
  codigo: Lectura<AvisoCodigo>;
  /** Solo si el repositorio no tiene secret scanning (por ejemplo, el privado). */
  revisor: Lectura<RevisorClaves> | null;
}

export interface Grave { clave: string; texto: string; tipo: "clave" | "libreria" | "codigo" }

export interface ResumenRepo {
  libs_criticas: number;
  libs_altas: number;
  libs_otras: number;
  claves: number;
  codigo_graves: number;
  codigo_otros: number;
  fuentes: { librerias: Fuente; claves: Fuente; codigo: Fuente; revisor?: Fuente };
  estado: "ok" | "aviso" | "alerta" | "sin_datos";
  detalle: string | null;
  graves: Grave[];
}

// ---------------------------------------------------------------------
// Piezas puras (con pruebas)
// ---------------------------------------------------------------------

function plural(n: number, uno: string, varios: string): string {
  return `${n} ${n === 1 ? uno : varios}`;
}

/** Cuenta los avisos de un repositorio y separa los graves (los que se avisan en el momento). */
export function resumirRepo(l: Lecturas): ResumenRepo {
  const libs = l.librerias.avisos, claves = l.claves.avisos, cod = l.codigo.avisos;
  const revisor = l.revisor?.avisos[0] ?? null;
  const graves: Grave[] = [
    ...claves.map((a): Grave => ({ clave: `clave:${a.numero}`, tipo: "clave", texto: `clave expuesta (${a.tipo})` })),
    ...(revisor?.resultado === "encontro"
      ? [{ clave: `accion:${revisor.corrida}`, tipo: "clave" as const, texto: "el revisor diario encontró algo con forma de clave" }]
      : []),
    ...libs.filter((a) => a.gravedad === "critica")
      .map((a): Grave => ({ clave: `lib:${a.numero}`, tipo: "libreria", texto: `librería con falla crítica (${a.paquete})` })),
    ...cod.filter((a) => a.gravedad === "critica")
      .map((a): Grave => ({ clave: `cod:${a.numero}`, tipo: "codigo", texto: `código con falla crítica (${a.regla})` })),
  ];
  const r: ResumenRepo = {
    libs_criticas: libs.filter((a) => a.gravedad === "critica").length,
    libs_altas: libs.filter((a) => a.gravedad === "alta").length,
    libs_otras: libs.filter((a) => a.gravedad === "media" || a.gravedad === "baja").length,
    claves: claves.length + (revisor?.resultado === "encontro" ? 1 : 0),
    codigo_graves: cod.filter((a) => a.gravedad === "critica" || a.gravedad === "alta").length,
    codigo_otros: cod.filter((a) => a.gravedad === "media" || a.gravedad === "baja").length,
    fuentes: {
      librerias: l.librerias.fuente, claves: l.claves.fuente, codigo: l.codigo.fuente,
      ...(l.revisor ? { revisor: l.revisor.fuente } : {}),
    },
    estado: "ok",
    detalle: null,
    graves,
  };
  const partes: string[] = [];
  if (r.claves) partes.push(plural(r.claves, "clave expuesta", "claves expuestas"));
  const libsTotal = r.libs_criticas + r.libs_altas + r.libs_otras;
  if (libsTotal) {
    partes.push(plural(libsTotal, "librería con fallas", "librerías con fallas") +
      (r.libs_criticas ? ` (${r.libs_criticas} crítica${r.libs_criticas === 1 ? "" : "s"})` : ""));
  }
  const codTotal = r.codigo_graves + r.codigo_otros;
  if (codTotal) partes.push(plural(codTotal, "aviso de código", "avisos de código"));
  const sinPermiso = Object.values(r.fuentes).includes("sin_permiso");
  if (sinPermiso) partes.push("al token le faltan permisos");
  const leidas = [l.librerias.fuente, l.claves.fuente, l.codigo.fuente, l.revisor?.fuente].filter((f) => f === "ok").length;

  if (graves.length) r.estado = "alerta";
  else if (libsTotal || codTotal) r.estado = "aviso";
  else if (!leidas || sinPermiso) r.estado = "sin_datos";
  if (!leidas && !sinPermiso) partes.push("sin revisiones activadas en GitHub");
  r.detalle = partes.length ? partes.join(" · ").slice(0, 300) : null;
  return r;
}

/** Graves que todavía no se avisaron. */
export function nuevosGraves(graves: Grave[], avisados: string[]): Grave[] {
  const ya = new Set(avisados);
  return graves.filter((g) => !ya.has(g.clave));
}

/** Mensaje de Telegram para los graves nuevos de un repositorio. Nunca incluye el valor de una clave. */
export function textoAviso(repo: string, nuevos: Grave[]): string {
  const lineas = nuevos.slice(0, MAX_LINEAS_AVISO).map((g) => `• ${g.texto}`);
  if (nuevos.length > MAX_LINEAS_AVISO) lineas.push(`• y ${nuevos.length - MAX_LINEAS_AVISO} más`);
  const que: string[] = [];
  if (nuevos.some((g) => g.tipo === "clave")) {
    que.push("Revoque esa clave YA en el servicio que la emitió y cree una nueva. Borrarla del código no alcanza: queda en el historial.");
  }
  if (nuevos.some((g) => g.tipo === "libreria")) {
    que.push("Pídale a Claude Code que actualice la librería; la versión corregida figura en la pestaña Security del repositorio.");
  }
  if (nuevos.some((g) => g.tipo === "codigo")) {
    que.push("Pídale a Claude Code que revise el aviso de CodeQL en la pestaña Security del repositorio.");
  }
  return `🔴 Vigía del código: ${repo}\n${lineas.join("\n")}\nQué hacer: ${que.join(" ")}`;
}

/** Frase para el resumen de las 8: SOLO cantidades, sin nombres de repositorios (va a Gemini). */
export function fraseResumen(filas: Pick<ResumenRepo, "estado" | "claves" | "libs_criticas" | "libs_altas" | "libs_otras" | "codigo_graves" | "codigo_otros" | "fuentes">[]): string | null {
  const con = filas.filter((f) => f.estado === "alerta" || f.estado === "aviso");
  const sinPermiso = filas.some((f) => Object.values(f.fuentes ?? {}).includes("sin_permiso"));
  const partes: string[] = [];
  if (con.length) {
    const suma = (k: (f: typeof filas[number]) => number) => con.reduce((t, f) => t + k(f), 0);
    const claves = suma((f) => f.claves), libs = suma((f) => f.libs_criticas + f.libs_altas + f.libs_otras), cod = suma((f) => f.codigo_graves + f.codigo_otros);
    const detalle = [
      claves ? plural(claves, "clave expuesta", "claves expuestas") : "",
      libs ? plural(libs, "librería con fallas", "librerías con fallas") : "",
      cod ? plural(cod, "aviso de código", "avisos de código") : "",
    ].filter(Boolean).join(", ");
    partes.push(`Vigía del código: ${plural(con.length, "repositorio con avisos", "repositorios con avisos")} (${detalle}). El detalle está en Guardián.`);
  }
  if (sinPermiso) partes.push("Al token de GitHub le faltan permisos para leer los avisos de seguridad.");
  return partes.length ? partes.join(" ") : null;
}

// ---------------------------------------------------------------------
// La revisión completa
// ---------------------------------------------------------------------

export interface ResumenVigia { repos: number; ok: number; avisos: number; alertas: number; sin_datos: number; enviados: number; errores: number }

interface FilaPrevia { repo: string; avisados: string[] }

/** Lee los cuatro tipos de aviso de un repositorio. */
export async function leerRepo(repo: string, privado: boolean): Promise<Lecturas> {
  const [librerias, claves, codigo] = await Promise.all([avisosLibrerias(repo), avisosClaves(repo), avisosCodigo(repo)]);
  // Sin secret scanning (repositorio privado gratuito): se mira el revisor diario de Actions
  const revisor = privado || claves.fuente !== "ok" ? await ultimoRevisorClaves(repo) : null;
  return { librerias, claves, codigo, revisor };
}

export async function barrerCodigo(userId: string, op: { chatId: number | null; ahora?: Date }): Promise<ResumenVigia | { omitido: string }> {
  if (!githubConfigurado()) return { omitido: "GitHub no está configurado" };
  const db = admin();
  const ahora = op.ahora ?? new Date();
  const repos = await listarRepos();
  const { data: previas, error } = await db.from("vigia_codigo").select("repo, avisados").eq("user_id", userId);
  if (error) throw new Error("leer vigía del código: " + error.message);
  const avisadosDe = new Map(((previas ?? []) as FilaPrevia[]).map((f) => [f.repo, f.avisados ?? []]));
  const resumen: ResumenVigia = { repos: repos.length, ok: 0, avisos: 0, alertas: 0, sin_datos: 0, enviados: 0, errores: 0 };
  let errorGrave: Error | null = null;

  const uno = async (repo: string, privado: boolean) => {
    let r: ResumenRepo;
    try {
      r = resumirRepo(await leerRepo(repo, privado));
    } catch (e) {
      resumen.errores++;
      // Token vencido o sin cupo: no tiene sentido seguir con los demás
      if (e instanceof ErrorGitHub && /token|esperar/.test(e.message)) errorGrave ??= e;
      return;
    }
    const previos = avisadosDe.get(repo) ?? [];
    const nuevos = nuevosGraves(r.graves, previos);
    let enviados = nuevos;
    if (nuevos.length && op.chatId) {
      try { await enviar(op.chatId, textoAviso(repo, nuevos)); resumen.enviados++; } catch (x) {
        console.error("vigía del código: aviso no enviado:", (x as Error).message);
        enviados = []; // se reintenta en la próxima revisión
      }
    } else if (!op.chatId) enviados = [];
    // Se recuerdan solo los graves que siguen abiertos (si uno se cierra y reaparece, se vuelve a avisar)
    const vigentes = new Set(r.graves.map((g) => g.clave));
    const avisados = [...new Set([...previos.filter((k) => vigentes.has(k)), ...enviados.map((g) => g.clave)])].slice(0, 200);
    const { error: e } = await db.from("vigia_codigo").upsert({
      user_id: userId, repo, privado,
      libs_criticas: r.libs_criticas, libs_altas: r.libs_altas, libs_otras: r.libs_otras, claves: r.claves,
      codigo_graves: r.codigo_graves, codigo_otros: r.codigo_otros, fuentes: r.fuentes,
      estado: r.estado, detalle: r.detalle, avisados, revisado: ahora.toISOString(),
    }, { onConflict: "user_id,repo" });
    if (e) throw new Error("guardar vigía del código: " + e.message);
    if (r.estado === "ok") resumen.ok++;
    else if (r.estado === "alerta") resumen.alertas++;
    else if (r.estado === "aviso") resumen.avisos++;
    else resumen.sin_datos++;
  };
  for (let i = 0; i < repos.length && !errorGrave; i += EN_PARALELO) {
    await Promise.all(repos.slice(i, i + EN_PARALELO).map((x) => uno(x.repo, x.privado)));
  }
  if (errorGrave) throw errorGrave;

  // Repositorios que ya no se ven (borrados, archivados o sin acceso): se quitan
  const actuales = new Set(repos.map((x) => x.repo));
  const sobran = [...avisadosDe.keys()].filter((x) => !actuales.has(x));
  if (sobran.length && repos.length) await db.from("vigia_codigo").delete().eq("user_id", userId).in("repo", sobran);

  // Sin nombres de repositorios en la auditoría: solo cantidades
  await registrarActividad(userId, { tipo: "vigia_codigo", herramienta: "revision", canal: "reloj", ok: resumen.alertas === 0 && !resumen.errores, resultado: resumen });
  return resumen;
}
