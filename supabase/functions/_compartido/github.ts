// =====================================================================
// J.A.R.V.I.S. · GitHub en SOLO LECTURA (estado de los proyectos)
// Autor: Maldonado Jorge Matias
//
// - Token "fine-grained" de solo lectura en el secret GITHUB_TOKEN
//   (permisos: Metadata, Contents, Issues y Pages, todos en "Read-only").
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

async function pedir(ruta: string, aceptar = "application/vnd.github+json"): Promise<Response | null> {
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
  if (r.status === 404) { await r.body?.cancel(); return null; }
  if (r.status === 401) { await r.body?.cancel(); throw new ErrorGitHub("el token de GitHub venció o no es válido; hay que renovarlo"); }
  if (r.status === 403 || r.status === 429) {
    await r.body?.cancel();
    throw new ErrorGitHub(r.headers.get("x-ratelimit-remaining") === "0"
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
