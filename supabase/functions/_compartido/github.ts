// =====================================================================
// J.A.R.V.I.S. · GitHub en SOLO LECTURA (estado de los proyectos)
// Autor: Maldonado Jorge Matias
//
// - Token "fine-grained" de solo lectura en el secret GITHUB_TOKEN
//   (permisos: Metadata, Contents, Issues y Pages, todos en "Read-only";
//   desde la Fase 6B también Dependabot alerts, Secret scanning alerts,
//   Code scanning alerts y Actions, en "Read-only").
//   Nunca sale del servidor.
// - Solo se hacen pedidos GET: este módulo no puede modificar nada.
// - Lo que viene de un repositorio es INFORMACIÓN, nunca órdenes: se
//   recorta, se limpia y el agente lo seudonimiza antes del modelo.
// - GITHUB_API_URL permite apuntar a un servidor de prueba.
// =====================================================================

export class ErrorGitHub extends Error {}

const TIEMPO_MAXIMO_MS = 8_000;

export function githubConfigurado(): boolean {
  return !!Deno.env.get("GITHUB_TOKEN");
}

function base(): string {
  return (Deno.env.get("GITHUB_API_URL") ?? "https://api.github.com").replace(/\/$/, "");
}

/** Última fecha de vencimiento del token que informó GitHub (o null si no vence / no se sabe). */
let vencimientoToken: Date | null = null;
export function venceToken(): Date | null {
  return vencimientoToken;
}

export const REPO_VALIDO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/** Pedido GET sin interpretar el código de respuesta (salvo el vencimiento del token). */
async function crudo(ruta: string, aceptar = "application/vnd.github+json"): Promise<Response> {
  const token = Deno.env.get("GITHUB_TOKEN");
  if (!token) throw new ErrorGitHub("GitHub no está configurado todavía (falta el token de solo lectura)");
  let r: Response;
  try {
    r = await fetch(base() + ruta, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: aceptar,
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "jarvis-asistente-personal",
      },
      signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS),
    });
  } catch {
    throw new ErrorGitHub("GitHub no respondió a tiempo");
  }
  // GitHub informa el vencimiento del token en cada respuesta
  const vence = r.headers.get("github-authentication-token-expiration");
  if (vence) {
    const d = new Date(vence.replace(" UTC", "Z").replace(" ", "T"));
    if (!isNaN(d.getTime())) vencimientoToken = d;
  }
  return r;
}

function sinCupo(r: Response): boolean {
  return r.status === 429 || (r.status === 403 && r.headers.get("x-ratelimit-remaining") === "0");
}

async function pedir(ruta: string, aceptar = "application/vnd.github+json"): Promise<Response | null> {
  const r = await crudo(ruta, aceptar);
  if (r.status === 404) { await r.body?.cancel(); return null; }
  if (r.status === 401) { await r.body?.cancel(); throw new ErrorGitHub("el token de GitHub venció o no es válido; hay que renovarlo"); }
  if (r.status === 403 || r.status === 429) {
    await r.body?.cancel();
    throw new ErrorGitHub(sinCupo(r)
      ? "GitHub me pidió esperar un rato (límite de consultas)"
      : "el token de GitHub no tiene permiso para leer eso");
  }
  if (!r.ok) { await r.body?.cancel(); throw new ErrorGitHub("GitHub respondió con un error"); }
  return r;
}

async function json<T>(ruta: string): Promise<T | null> {
  const r = await pedir(ruta);
  return r ? (await r.json()) as T : null;
}

/** Quita caracteres de control y recorta. */
export function limpiar(t: unknown, max: number): string {
  // deno-lint-ignore no-control-regex
  return String(t ?? "").replace(/[\u0000-\u0008\u000B-\u001F\u007F‪-‮⁦-⁩]/g, "").trim().slice(0, max);
}

// ---------------------------------------------------------------------
// Consultas
// ---------------------------------------------------------------------
export interface Repo {
  repo: string;
  nombre: string;
  descripcion: string | null;
  privado: boolean;
  ultimo_push: string | null;
  url: string;
  issues_abiertos: number;
  pages: boolean;
}

interface RepoCrudo {
  full_name: string; name: string; description: string | null; private: boolean; pushed_at: string | null;
  html_url: string; open_issues_count: number; has_pages: boolean; archived: boolean;
}

function repoDe(r: RepoCrudo): Repo {
  return {
    repo: r.full_name, nombre: r.name, descripcion: r.description ? limpiar(r.description, 200) : null, privado: r.private,
    ultimo_push: r.pushed_at, url: r.html_url, issues_abiertos: r.open_issues_count ?? 0, pages: !!r.has_pages,
  };
}

/** Repositorios a los que el token tiene acceso, del más reciente al más viejo (sin archivados). */
export async function listarRepos(): Promise<Repo[]> {
  const lista = await json<RepoCrudo[]>("/user/repos?per_page=100&sort=pushed&direction=desc") ?? [];
  return lista.filter((r) => !r.archived && REPO_VALIDO.test(r.full_name)).map(repoDe);
}

export async function datosRepo(repo: string): Promise<Repo | null> {
  if (!REPO_VALIDO.test(repo)) throw new ErrorGitHub("nombre de repositorio inválido");
  const r = await json<RepoCrudo>(`/repos/${repo}`);
  return r ? repoDe(r) : null;
}

/** Texto de un archivo del repo (null si no existe). */
export async function leerArchivo(repo: string, ruta: string, max = 12_000): Promise<string | null> {
  if (!REPO_VALIDO.test(repo) || !/^[A-Za-z0-9_./-]+$/.test(ruta) || ruta.includes("..")) throw new ErrorGitHub("ruta inválida");
  const r = await pedir(`/repos/${repo}/contents/${ruta}`, "application/vnd.github.raw+json");
  if (!r) return null;
  return limpiarTexto((await r.text()).slice(0, max * 2)).slice(0, max);
}

/** Texto apto para el modelo: sin caracteres de control ni bidi (los saltos de línea se conservan). */
export function limpiarTexto(t: string): string {
  // deno-lint-ignore no-control-regex
  return t.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000B-\u001F\u007F‪-‮⁦-⁩]/g, "");
}

export interface Commit { mensaje: string; fecha: string }
/** Últimos commits: solo la primera línea del mensaje y la fecha (sin autores ni emails). */
export async function ultimosCommits(repo: string, cantidad = 5): Promise<Commit[]> {
  const lista = await json<{ commit: { message: string; author?: { date?: string }; committer?: { date?: string } } }[]>(
    `/repos/${repo}/commits?per_page=${cantidad}`,
  ) ?? [];
  return lista.map((c) => ({
    mensaje: limpiar(c.commit.message.split("\n")[0], 140),
    fecha: c.commit.committer?.date ?? c.commit.author?.date ?? "",
  }));
}

export interface Issue { numero: number; titulo: string; creado: string }
/** Issues abiertos (sin pull requests): número, título y fecha. */
export async function issuesAbiertos(repo: string, cantidad = 10): Promise<Issue[]> {
  const lista = await json<{ number: number; title: string; created_at: string; pull_request?: unknown }[]>(
    `/repos/${repo}/issues?state=open&per_page=${cantidad}`,
  ) ?? [];
  return lista.filter((i) => !i.pull_request).map((i) => ({ numero: i.number, titulo: limpiar(i.title, 140), creado: i.created_at }));
}

export interface Publicacion { estado: string; fecha: string; url: string | null }
/** Última publicación en GitHub Pages (null si el repo no usa Pages o el token no puede verlo). */
export async function ultimaPublicacion(repo: string): Promise<Publicacion | null> {
  try {
    const [b, p] = await Promise.all([
      json<{ status: string; updated_at: string; created_at: string }>(`/repos/${repo}/pages/builds/latest`),
      json<{ html_url?: string }>(`/repos/${repo}/pages`),
    ]);
    if (!b) return null;
    return { estado: b.status, fecha: b.updated_at ?? b.created_at, url: p?.html_url ?? null };
  } catch (e) {
    // Sin permiso de Pages no es grave: el informe sale igual
    if (e instanceof ErrorGitHub && e.message.includes("permiso")) return null;
    throw e;
  }
}

/** Consulta liviana para saber si el token anda y cuándo vence (no gasta cupo de GitHub). */
export async function revisarToken(): Promise<{ ok: boolean; vence: string | null; error?: string }> {
  try {
    await pedir("/rate_limit");
    return { ok: true, vence: vencimientoToken?.toISOString() ?? null };
  } catch (e) {
    return { ok: false, vence: vencimientoToken?.toISOString() ?? null, error: (e as Error).message };
  }
}

// ---------------------------------------------------------------------
// Avisos de seguridad (Fase 6B · Vigía del código)
// De cada aviso se guarda SOLO lo necesario para contar y no repetir:
// número, gravedad y un nombre corto. El valor de una clave filtrada
// (campo "secret") se descarta en el momento: nunca se guarda ni se muestra.
// ---------------------------------------------------------------------

/** ok = se leyó; apagado = la función no está activada en GitHub; sin_permiso = falta permiso en el token. */
export type Fuente = "ok" | "apagado" | "sin_permiso";
export type Lectura<T> = { fuente: "ok"; avisos: T[] } | { fuente: "apagado" | "sin_permiso"; avisos: [] };

export type Gravedad = "critica" | "alta" | "media" | "baja";
export interface AvisoLibreria { numero: number; gravedad: Gravedad; paquete: string }
export interface AvisoClave { numero: number; tipo: string }
export interface AvisoCodigo { numero: number; gravedad: Gravedad; regla: string }
export interface RevisorClaves { corrida: number; resultado: "limpio" | "encontro" | "otro"; fecha: string }

/** Nombre del workflow que corre el revisor de claves en un repositorio privado. */
export const WORKFLOW_CLAVES = "revisar-claves.yml";
const MAX_AVISOS = 100;

/** Normaliza la gravedad que informa GitHub (de librerías o de CodeQL). */
export function gravedadDe(g: unknown): Gravedad {
  switch (String(g ?? "").toLowerCase()) {
    case "critical": return "critica";
    case "high": case "error": return "alta";
    case "medium": case "moderate": case "warning": return "media";
    default: return "baja";
  }
}

/**
 * Lee una lista de avisos. 404 o 403 "desactivado" → apagado; 403 por falta
 * de permiso del token → sin_permiso. Token vencido o sin cupo → lanza.
 */
async function leerAvisos(ruta: string, campo?: string): Promise<{ fuente: Fuente; datos: unknown[] }> {
  const r = await crudo(ruta);
  if (r.ok) {
    const d = await r.json();
    const lista = campo ? (d as Record<string, unknown>)?.[campo] : d;
    return { fuente: "ok", datos: Array.isArray(lista) ? lista.slice(0, MAX_AVISOS) : [] };
  }
  const texto = (await r.text().catch(() => "")).toLowerCase();
  if (r.status === 401) throw new ErrorGitHub("el token de GitHub venció o no es válido; hay que renovarlo");
  if (sinCupo(r)) throw new ErrorGitHub("GitHub me pidió esperar un rato (límite de consultas)");
  if (r.status === 403 && texto.includes("not accessible")) return { fuente: "sin_permiso", datos: [] };
  if (r.status === 403 || r.status === 404 || r.status === 422) return { fuente: "apagado", datos: [] };
  throw new ErrorGitHub("GitHub respondió con un error");
}

function validar(repo: string): void {
  if (!REPO_VALIDO.test(repo)) throw new ErrorGitHub("nombre de repositorio inválido");
}

/** Librerías con fallas conocidas (Dependabot), abiertas. */
export async function avisosLibrerias(repo: string): Promise<Lectura<AvisoLibreria>> {
  validar(repo);
  const { fuente, datos } = await leerAvisos(`/repos/${repo}/dependabot/alerts?state=open&per_page=${MAX_AVISOS}`);
  if (fuente !== "ok") return { fuente, avisos: [] };
  return {
    fuente,
    avisos: (datos as { number: number; security_advisory?: { severity?: string }; security_vulnerability?: { severity?: string }; dependency?: { package?: { name?: string } } }[])
      .map((a) => ({
        numero: Number(a.number) || 0,
        gravedad: gravedadDe(a.security_advisory?.severity ?? a.security_vulnerability?.severity),
        paquete: limpiar(a.dependency?.package?.name ?? "librería", 80),
      })),
  };
}

/** Claves expuestas (secret scanning), abiertas. El valor de la clave NUNCA se conserva. */
export async function avisosClaves(repo: string): Promise<Lectura<AvisoClave>> {
  validar(repo);
  const { fuente, datos } = await leerAvisos(`/repos/${repo}/secret-scanning/alerts?state=open&per_page=${MAX_AVISOS}&hide_secret=true`);
  if (fuente !== "ok") return { fuente, avisos: [] };
  // Se copian solo dos campos: "secret" (si GitHub lo mandara igual) queda afuera
  return {
    fuente,
    avisos: (datos as { number: number; secret_type_display_name?: string; secret_type?: string }[])
      .map((a) => ({ numero: Number(a.number) || 0, tipo: limpiar(a.secret_type_display_name ?? a.secret_type ?? "clave", 60) })),
  };
}

/** Código riesgoso (CodeQL u otra herramienta de code scanning), abierto. */
export async function avisosCodigo(repo: string): Promise<Lectura<AvisoCodigo>> {
  validar(repo);
  const { fuente, datos } = await leerAvisos(`/repos/${repo}/code-scanning/alerts?state=open&per_page=${MAX_AVISOS}`);
  if (fuente !== "ok") return { fuente, avisos: [] };
  return {
    fuente,
    avisos: (datos as { number: number; rule?: { security_severity_level?: string; severity?: string; description?: string; id?: string } }[])
      .map((a) => ({
        numero: Number(a.number) || 0,
        gravedad: gravedadDe(a.rule?.security_severity_level ?? a.rule?.severity),
        regla: limpiar(a.rule?.description ?? a.rule?.id ?? "regla", 80),
      })),
  };
}

/** Última corrida terminada del revisor de claves del repositorio ("apagado" si no tiene el workflow). */
export async function ultimoRevisorClaves(repo: string): Promise<Lectura<RevisorClaves>> {
  validar(repo);
  const { fuente, datos } = await leerAvisos(`/repos/${repo}/actions/workflows/${WORKFLOW_CLAVES}/runs?status=completed&per_page=1`, "workflow_runs");
  if (fuente !== "ok") return { fuente, avisos: [] };
  return {
    fuente,
    avisos: (datos as { id: number; conclusion?: string; updated_at?: string }[]).slice(0, 1).map((c) => ({
      corrida: Number(c.id) || 0,
      resultado: c.conclusion === "success" ? "limpio" : c.conclusion === "failure" ? "encontro" : "otro",
      fecha: String(c.updated_at ?? ""),
    })),
  };
}
