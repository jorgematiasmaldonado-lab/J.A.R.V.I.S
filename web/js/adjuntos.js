// =====================================================================
// J.A.R.V.I.S. · Material debajo de la respuesta: fuentes y ficha de proyecto
// Autor: Maldonado Jorge Matias
//
// Lo que llega viene de medios o repositorios: se muestra SOLO con
// textContent y los enlaces se aceptan únicamente si son http(s).
// =====================================================================

import { $, bajarChat, el } from "./ui.js";

const CAJA = "mr-auto max-w-[85%] w-full bg-slate-950/80 border border-cyan-900 rounded-lg px-3 py-2 text-xs text-cyan-300 space-y-1";

/** Devuelve la URL si es http(s); si no, null (nunca javascript:, data:, etc.). */
export function enlaceSeguro(u) {
  try {
    const url = new URL(String(u));
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

function enlace(texto, url, clases = "text-cyan-300 underline decoration-cyan-700 hover:text-cyan-100 break-words") {
  const seguro = enlaceSeguro(url);
  if (!seguro) return el("span", "", texto);
  const a = el("a", clases, texto);
  a.href = seguro;
  a.target = "_blank";
  a.rel = "noopener noreferrer nofollow";
  a.referrerPolicy = "no-referrer";
  return a;
}

const fecha = (iso) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "" : d.toLocaleDateString("es-AR", { day: "numeric", month: "short" });
};

function fuentes(a) {
  const caja = el("div", CAJA);
  caja.append(el("p", "text-[10px] tracking-widest text-cyan-600", "FUENTES"));
  const lista = el("ul", "space-y-1");
  for (const f of (a.items ?? []).slice(0, 8)) {
    const li = el("li", "leading-snug");
    li.append(el("span", "text-amber-300/90", `${String(f.medio ?? "").slice(0, 60)} · `), enlace(String(f.titulo ?? "").slice(0, 220), f.url));
    lista.append(li);
  }
  caja.append(lista);
  return caja;
}

function seccion(titulo, items, max = 5) {
  if (!items?.length) return null;
  const d = el("div");
  d.append(el("p", "text-[10px] tracking-widest text-cyan-600 pt-1", titulo));
  const ul = el("ul", "list-disc pl-4 text-cyan-200/90");
  for (const t of items.slice(0, max)) ul.append(el("li", "", String(t).slice(0, 200)));
  d.append(ul);
  return d;
}

function proyecto(a) {
  const caja = el("div", CAJA);
  const cab = el("div", "flex items-baseline justify-between gap-2");
  cab.append(el("p", "text-sm text-cyan-100 font-bold tracking-wide", String(a.nombre ?? "").slice(0, 80)), enlace(String(a.repo ?? "").slice(0, 120), a.url, "text-[10px] text-cyan-500 underline truncate"));
  caja.append(cab);

  if (a.avance != null || a.fase) {
    const fila = el("div", "flex items-center gap-2");
    const barra = el("div", "h-1.5 flex-1 bg-slate-800 rounded overflow-hidden");
    const lleno = el("div", "h-full bg-gradient-to-r from-cyan-500 to-amber-300");
    lleno.style.width = `${Math.max(0, Math.min(100, Number(a.avance) || 0))}%`;
    barra.append(lleno);
    fila.append(el("span", "text-amber-300 font-bold", a.avance != null ? `${Number(a.avance)} %` : "—"), barra);
    caja.append(fila);
    if (a.fase) caja.append(el("p", "text-cyan-200", String(a.fase).slice(0, 120)));
  }
  const datos = [];
  if (a.actualizado) datos.push(`ESTADO.md: ${String(a.actualizado).slice(0, 40)}`);
  datos.push(`${Number(a.issues_abiertos) || 0} issue(s) abierto(s)`);
  if (a.publicacion) datos.push(`publicado el ${fecha(a.publicacion.fecha)}`);
  caja.append(el("p", "text-[11px] text-cyan-500", datos.join(" · ")));

  for (const s of [seccion("PENDIENTES", a.pendientes), seccion("PROBLEMAS", a.problemas, 4), seccion("PRÓXIMOS PASOS", a.proximos, 4)]) if (s) caja.append(s);
  const commits = (a.commits ?? []).map((c) => `${fecha(c.fecha)} · ${c.mensaje}`);
  const s = seccion("ÚLTIMOS CAMBIOS", commits, 5);
  if (s) caja.append(s);
  if (a.publicacion?.url) caja.append(enlace("Abrir la app publicada", a.publicacion.url, "inline-block pt-1 text-cyan-300 underline"));
  return caja;
}

function citas(a) {
  const caja = el("div", CAJA);
  caja.append(el("p", "text-[10px] tracking-widest text-cyan-600", "CITAS DE SUS DOCUMENTOS"));
  for (const c of (a.items ?? []).slice(0, 6)) {
    const d = el("details", "border-t border-cyan-950 pt-1");
    const s = el("summary", "cursor-pointer text-amber-300/90", `${String(c.documento ?? "").slice(0, 120)} · página ${Number(c.pagina) || "?"}`);
    d.append(s, el("p", "text-cyan-200/90 whitespace-pre-wrap pt-1", String(c.texto ?? "").slice(0, 600)));
    caja.append(d);
  }
  return caja;
}

function archivos(a) {
  const caja = el("div", CAJA);
  caja.append(el("p", "text-[10px] tracking-widest text-cyan-600", "ARCHIVOS DE DRIVE"));
  for (const f of (a.items ?? []).slice(0, 10)) {
    const li = el("p", "leading-snug");
    li.append(enlace(String(f.nombre ?? "").slice(0, 200), f.url), el("span", "text-cyan-600", ` · ${String(f.tipo ?? "")}${f.modificado ? " · " + fecha(f.modificado) : ""}`));
    caja.append(li);
  }
  return caja;
}

/** Contactos: datos reales solo en la pantalla del dueño. El teléfono se puede tocar para llamar. */
function contactos(a) {
  const caja = el("div", CAJA);
  caja.append(el("p", "text-[10px] tracking-widest text-cyan-600", "CONTACTOS"));
  for (const c of (a.items ?? []).slice(0, 5)) {
    const d = el("div", "border-t border-cyan-950 pt-1");
    d.append(el("p", "text-cyan-100 font-bold", String(c.nombre ?? "").slice(0, 120)));
    if (c.origen) d.append(el("p", "text-[10px] text-cyan-600", c.origen === "celular" ? "📱 del celular" : "Google"));
    for (const t of (c.telefonos ?? []).slice(0, 5)) {
      const limpio = String(t).replace(/[^\d+]/g, "");
      if (limpio.length >= 6) { const l = el("a", "block text-cyan-300 underline", `📞 ${String(t).slice(0, 40)}`); l.href = `tel:${limpio}`; d.append(l); }
    }
    for (const m of (c.emails ?? []).slice(0, 5)) d.append(el("p", "text-cyan-300", `✉ ${String(m).slice(0, 120)}`));
    caja.append(d);
  }
  return caja;
}

/** Muestra fuentes y fichas debajo de la última respuesta. */
export function mostrarAdjuntos(adjuntos) {
  if (!Array.isArray(adjuntos)) return;
  for (const a of adjuntos.slice(0, 6)) {
    const nodo = a?.tipo === "fuentes" ? fuentes(a) : a?.tipo === "proyecto" ? proyecto(a) : a?.tipo === "citas" ? citas(a) : a?.tipo === "archivos" ? archivos(a) : a?.tipo === "contactos" ? contactos(a) : null;
    if (nodo) $("msgs").append(nodo);
  }
  bajarChat();
}
