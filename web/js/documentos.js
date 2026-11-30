// =====================================================================
// J.A.R.V.I.S. · Pantalla DOCS: cronograma de licencias
// Autor: Maldonado Jorge Matias
//
// 1. El PDF se lee en el navegador (lector-cronograma.js).
// 2. "Esto es lo que entendí": tabla editable. Lo dudoso se marca en
//    amarillo; el dueño corrige, elige la guardia y descarta filas.
// 3. Recién al tocar "Confirmar" las filas van al servidor, que guarda
//    los nombres cifrados y avisa qué cambió respecto de la versión anterior.
// Todo lo que viene del PDF se muestra con textContent / value.
// =====================================================================

import * as api from "./api.js";
import { chequeos, leerCronograma } from "./lector-cronograma.js";
import { leerDocumento } from "./lector-documentos.js";
import { $, el } from "./ui.js";

const GUARDIAS = ["A", "B", "C", "D", "E"];
const INPUT = "bg-slate-950 border border-cyan-800 rounded px-2 py-1 text-xs text-cyan-100 outline-none focus:border-cyan-400";
const BOTON = "border border-cyan-800 rounded px-2 py-1 text-xs text-cyan-300 disabled:opacity-50";
const BOTON_ROJO = "border border-red-900 rounded px-2 py-1 text-xs text-red-300 disabled:opacity-50";

let previa = null; // { archivo, filas: [{ nombre, guardia, disp, usados, rest, franjas, incluir }] }

function aviso(texto, error = false) {
  const m = $("docMsg");
  m.textContent = texto;
  m.className = "text-xs min-h-4 " + (error ? "text-red-300" : "text-cyan-400");
}

const fecha = (iso) => {
  if (!iso) return "";
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
};

// ---------------------------------------------------------------------
// Carga del PDF
// ---------------------------------------------------------------------
$("docArchivo").onchange = async (e) => {
  const archivo = e.target.files?.[0];
  e.target.value = "";
  if (!archivo) return;
  $("docResultado").hidden = true;
  aviso("Leyendo el PDF en este dispositivo…");
  try {
    const { filas, paginas } = await leerCronograma(archivo);
    previa = {
      archivo: archivo.name.slice(0, 120),
      filas: filas.map((f) => ({ ...f, guardia: "", incluir: true, franjas: f.franjas.slice(0, 6) })),
    };
    aviso(`Leí ${filas.length} persona(s) en ${paginas} página(s). Revise y elija la guardia de cada una.`);
    dibujarPrevia();
  } catch (err) {
    previa = null;
    $("docPrevia").hidden = true;
    aviso(`No pude leerlo: ${err.message}.`, true);
  }
};

// ---------------------------------------------------------------------
// Vista previa editable
// ---------------------------------------------------------------------
function numero(valor, onCambio, etiqueta) {
  const i = el("input", INPUT + " w-14 text-center");
  i.type = "number"; i.min = "0"; i.max = "400"; i.inputMode = "numeric";
  i.value = valor == null ? "" : String(valor);
  i.setAttribute("aria-label", etiqueta);
  i.oninput = () => onCambio(i.value === "" ? null : Math.max(0, Math.min(400, parseInt(i.value, 10) || 0)));
  return i;
}

function campoFecha(valor, onCambio, etiqueta) {
  const i = el("input", INPUT);
  i.type = "date"; i.value = valor ?? "";
  i.setAttribute("aria-label", etiqueta);
  i.onchange = () => onCambio(i.value || null);
  return i;
}

function dibujarPrevia() {
  const cont = $("docFilas");
  cont.replaceChildren();
  $("docPrevia").hidden = !previa;
  if (!previa) return;
  const sel = $("docGuardiaTodos");
  if (!sel.options.length) for (const g of GUARDIAS) sel.append(new Option(`Guardia ${g}`, g));

  let dudosas = 0, sinGuardia = 0;
  previa.filas.forEach((f, i) => {
    const problemas = f.incluir ? chequeos(f) : [];
    if (problemas.length) dudosas++;
    if (f.incluir && !f.guardia) sinGuardia++;
    const color = !f.incluir ? "border-slate-800 opacity-50" : problemas.length ? "border-amber-500/70" : "border-cyan-900";
    const tarjeta = el("div", `bg-slate-900/80 border ${color} rounded-lg px-3 py-2 space-y-2`);

    // Fila 1: incluir, nombre, guardia
    const f1 = el("div", "flex flex-wrap items-center gap-2");
    const incl = el("input", "accent-cyan-400");
    incl.type = "checkbox"; incl.checked = f.incluir; incl.setAttribute("aria-label", "Incluir");
    incl.onchange = () => { f.incluir = incl.checked; dibujarPrevia(); };
    const nombre = el("input", INPUT + " flex-1 min-w-[10rem] text-sm");
    nombre.value = f.nombre; nombre.maxLength = 80; nombre.setAttribute("aria-label", "Apellido y nombre");
    nombre.oninput = () => { f.nombre = nombre.value; };
    const guardia = el("select", INPUT + (f.incluir && !f.guardia ? " border-amber-500" : ""));
    guardia.setAttribute("aria-label", "Guardia");
    guardia.append(new Option("Guardia…", ""));
    for (const g of GUARDIAS) guardia.append(new Option(`Guardia ${g}`, g));
    guardia.value = f.guardia;
    guardia.onchange = () => { f.guardia = guardia.value; dibujarPrevia(); };
    f1.append(incl, nombre, guardia);

    // Fila 2: días
    const f2 = el("div", "flex flex-wrap items-center gap-2 text-[11px] text-cyan-500");
    f2.append(
      el("span", "", "Disponibles"), numero(f.disp, (v) => { f.disp = v; }, "Días disponibles"),
      el("span", "", "Usados"), numero(f.usados, (v) => { f.usados = v; }, "Días usados"),
      el("span", "", "Restantes"), numero(f.rest, (v) => { f.rest = v; }, "Días restantes"),
    );
    const revisar = el("button", BOTON, "Revisar");
    revisar.type = "button";
    revisar.onclick = () => dibujarPrevia();
    f2.append(revisar);

    // Fila 3: franjas
    const f3 = el("div", "flex flex-wrap items-center gap-2");
    f.franjas.forEach((fr, j) => {
      const caja = el("div", "flex items-center gap-1 text-[11px] text-cyan-500");
      caja.append(
        el("span", "", `${j + 1}ª`),
        campoFecha(fr.desde, (v) => { fr.desde = v; }, `Franja ${j + 1}: desde`),
        el("span", "", "al"),
        campoFecha(fr.hasta, (v) => { fr.hasta = v; }, `Franja ${j + 1}: hasta`),
      );
      const quitar = el("button", BOTON_ROJO, "✕");
      quitar.type = "button"; quitar.setAttribute("aria-label", `Quitar la franja ${j + 1}`);
      quitar.onclick = () => { f.franjas.splice(j, 1); dibujarPrevia(); };
      caja.append(quitar);
      f3.append(caja);
    });
    if (f.franjas.length < 6) {
      const mas = el("button", BOTON, "+ franja");
      mas.type = "button";
      mas.onclick = () => { f.franjas.push({ desde: null, hasta: null }); dibujarPrevia(); };
      f3.append(mas);
    }
    tarjeta.append(f1, f2, f3);
    for (const p of problemas) tarjeta.append(el("p", "text-[11px] text-amber-300", "⚠ " + p));
    cont.append(tarjeta);
    tarjeta.dataset.fila = String(i);
  });

  const incluidas = previa.filas.filter((f) => f.incluir).length;
  $("docResumen").textContent =
    `${incluidas} de ${previa.filas.length} persona(s) para guardar` +
    (dudosas ? ` · ${dudosas} con algo para revisar (en amarillo)` : " · todo coincide") +
    (sinGuardia ? ` · ${sinGuardia} sin guardia` : "");
  $("docConfirmar").disabled = !incluidas || sinGuardia > 0;
}

$("docAplicarGuardia").onclick = () => {
  if (!previa) return;
  for (const f of previa.filas) if (f.incluir) f.guardia = $("docGuardiaTodos").value;
  dibujarPrevia();
};

$("docCancelar").onclick = () => {
  previa = null;
  dibujarPrevia();
  aviso("Cancelado. No se guardó nada.");
};

$("docConfirmar").onclick = async () => {
  if (!previa) return;
  const filas = previa.filas.filter((f) => f.incluir).map((f) => ({
    nombre: f.nombre.trim().replace(/\s+/g, " "),
    guardia: f.guardia,
    ...(f.disp != null ? { disp: f.disp } : {}),
    ...(f.usados != null ? { usados: f.usados } : {}),
    ...(f.rest != null ? { rest: f.rest } : {}),
    franjas: f.franjas.filter((fr) => fr.desde && fr.hasta),
  }));
  const b = $("docConfirmar");
  b.disabled = true;
  aviso("Guardando (los nombres se cifran en el servidor)…");
  try {
    const r = await api.cargarLicencias(previa.archivo, filas);
    previa = null;
    dibujarPrevia();
    aviso(`Guardado: versión ${r.version}, ${r.personas} persona(s), ${r.franjas} franja(s). ${r.nombres_nuevos} nombre(s) nuevo(s) en "Nombres protegidos".`);
    mostrarCambios(r.cambios);
    await cargarDocumentos();
  } catch (err) {
    aviso(`No se guardó: ${err.message}.`, true);
    b.disabled = false;
  }
};

function mostrarCambios(cambios) {
  const c = $("docResultado");
  c.replaceChildren();
  c.hidden = false;
  if (cambios === null) {
    c.append(el("p", "text-xs text-cyan-400", "Es el primer cronograma cargado."));
    return;
  }
  c.append(el("h2", "text-sm tracking-[.3em] text-cyan-300", cambios.length ? `QUÉ CAMBIÓ (${cambios.length})` : "SIN CAMBIOS"));
  if (!cambios.length) c.append(el("p", "text-xs text-cyan-400", "Es igual a la versión anterior."));
  const ul = el("ul", "list-disc pl-5 text-xs text-cyan-200 space-y-1");
  for (const t of cambios.slice(0, 100)) ul.append(el("li", "", t));
  c.append(ul);
}

// ---------------------------------------------------------------------
// Versiones guardadas
// ---------------------------------------------------------------------
export async function cargarDocumentos() {
  cargarManuales();
  const cont = $("docVersiones");
  try {
    const docs = await api.documentosLicencias();
    cont.replaceChildren();
    if (!docs.length) {
      cont.append(el("p", "text-xs text-cyan-700", "Todavía no hay cronogramas cargados."));
      return;
    }
    for (const d of docs) {
      const fila = el("div", `flex flex-wrap items-center justify-between gap-2 bg-slate-900/80 border ${d.activo ? "border-cyan-500/60" : "border-cyan-900"} rounded-lg px-3 py-2`);
      const info = el("div", "min-w-0");
      info.append(
        el("p", "text-sm text-cyan-100 break-words", `${d.activo ? "● " : ""}Versión ${d.version} · ${d.nombre}`),
        el("p", "text-[11px] text-cyan-600", `${d.periodo ? `Período ${d.periodo} · ` : ""}${d.personas} persona(s) · ${d.franjas} franja(s) · ${new Date(d.creado).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}${d.activo ? " · VIGENTE" : ""}`),
      );
      const ver = el("button", BOTON, "Ver");
      ver.type = "button";
      ver.onclick = () => verVersion(d);
      const borrar = el("button", BOTON_ROJO, "Borrar");
      borrar.type = "button";
      borrar.onclick = async () => {
        const extra = d.activo ? " Si es la vigente, vuelve a quedar vigente la anterior." : "";
        if (!confirm(`¿Borrar la versión ${d.version} y todo lo que se extrajo de ella?${extra}`)) return;
        borrar.disabled = true;
        try { await api.borrarLicencias(d.id); $("docVer").hidden = true; await cargarDocumentos(); } catch (e) { alert(e.message); borrar.disabled = false; }
      };
      const botones = el("div", "flex gap-2");
      botones.append(ver, borrar);
      fila.append(info, botones);
      cont.append(fila);
    }
  } catch (e) {
    cont.replaceChildren(el("p", "text-xs text-red-300", `No pude leer los cronogramas: ${e.message}`));
  }
}

async function verVersion(d) {
  const c = $("docVer");
  c.hidden = false;
  c.replaceChildren(el("p", "text-xs text-cyan-500", "Cargando…"));
  try {
    const personas = await api.verLicencias(d.id);
    c.replaceChildren();
    const cab = el("div", "flex items-center justify-between");
    cab.append(el("h2", "text-sm tracking-[.3em] text-cyan-300", `VERSIÓN ${d.version}`));
    const cerrar = el("button", BOTON, "Cerrar");
    cerrar.type = "button";
    cerrar.onclick = () => { c.hidden = true; };
    cab.append(cerrar);
    c.append(cab);
    const tabla = el("div", "overflow-x-auto");
    const t = el("table", "w-full text-xs text-cyan-200");
    const th = el("tr", "text-cyan-500 text-left");
    for (const h of ["Guardia", "Apellido y nombre", "Disp.", "Usados", "Rest.", "Franjas"]) th.append(el("th", "py-1 pr-3 font-normal", h));
    t.append(th);
    for (const p of personas) {
      const tr = el("tr", "border-t border-cyan-950");
      for (const v of [p.guardia, p.nombre, p.disponibles ?? "–", p.usados ?? "–", p.restantes ?? "–",
        p.franjas.map((f) => `${fecha(f.desde)} al ${fecha(f.hasta)}`).join(" · ") || "—"]) tr.append(el("td", "py-1 pr-3 align-top", String(v)));
      t.append(tr);
    }
    tabla.append(t);
    c.append(tabla);
  } catch (e) {
    c.replaceChildren(el("p", "text-xs text-red-300", e.message));
  }
}

// =====================================================================
// Reglamentos y manuales (Fase 3B-2)
// El PDF se lee acá; al servidor van los fragmentos de texto por tandas.
// Si se corta el cupo de vectores, la carga se retoma donde quedó.
// =====================================================================
const TANDA = 30;
const TIPO = { reglamento: "Reglamento", manual: "Manual", protocolo: "Protocolo", otro: "Documento" };
let pausado = null;      // { id, fragmentos } de una carga cortada por cupo (en esta sesión)
let continuarId = null;  // documento a completar con el PDF que se elija

function avisoManual(texto, error = false) {
  const m = $("manMsg");
  m.textContent = texto;
  m.className = "text-xs min-h-4 " + (error ? "text-red-300" : "text-cyan-400");
}

function progreso(listos, total) {
  $("manProgreso").hidden = false;
  $("manBarra").style.width = `${Math.round((listos / Math.max(1, total)) * 100)}%`;
}

async function subir(id, fragmentos, titulo) {
  for (let i = 0; i < fragmentos.length; i += TANDA) {
    let r;
    try {
      r = await api.enviarFragmentos(id, fragmentos.slice(i, i + TANDA));
    } catch (e) {
      if (e.codigo === "cupo") {
        pausado = { id, fragmentos, titulo };
        avisoManual(`Pausado: ${e.message}. Toque "Continuar" más tarde (si cierra la app, vuelva a elegir el mismo PDF).`, true);
        await cargarManuales();
        return;
      }
      throw e;
    }
    progreso(r.listos, r.total);
    avisoManual(`Cargando "${titulo}"… ${r.listos} de ${r.total} fragmentos`);
    if (r.estado === "listo") {
      pausado = null;
      avisoManual(`Listo: "${titulo}" (${r.total} fragmentos).${r.reemplazado ? ` Reemplazó a la versión anterior de "${r.reemplazado}".` : ""} Ya puede preguntarle a Jarvis qué dice.`);
      $("manProgreso").hidden = true;
      await cargarManuales();
      return;
    }
  }
  await cargarManuales();
}

$("manArchivo").onchange = async (e) => {
  const archivo = e.target.files?.[0];
  e.target.value = "";
  if (!archivo) return;
  const seguir = continuarId;
  continuarId = null;
  try {
    avisoManual("Leyendo el PDF en este dispositivo…");
    const { paginas, fragmentos } = await leerDocumento(archivo, (n, t) => { progreso(n, t); avisoManual(`Leyendo página ${n} de ${t}…`); });
    if (seguir) {
      const doc = (await api.listarDocumentos()).find((d) => d.id === seguir);
      if (!doc) throw new Error("ese documento ya no existe");
      if (doc.fragmentos_total !== fragmentos.length) throw new Error("no es el mismo PDF que se estaba cargando");
      await subir(seguir, fragmentos, doc.titulo);
      return;
    }
    const titulo = ($("manTitulo").value.trim() || archivo.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ")).slice(0, 120);
    const r = await api.crearDocumento({ titulo, tipo: $("manTipo").value, archivo: archivo.name.slice(0, 120), paginas, total: fragmentos.length });
    if (r.reemplaza) avisoManual(`Hay un documento con ese título: se reemplaza al terminar la carga.`);
    $("manTitulo").value = "";
    await subir(r.id, fragmentos, titulo);
  } catch (err) {
    $("manProgreso").hidden = true;
    avisoManual(`No pude cargarlo: ${err.message}.`, true);
    await cargarManuales();
  }
};

async function cargarManuales() {
  const cont = $("manLista");
  try {
    const docs = await api.listarDocumentos();
    cont.replaceChildren();
    if (!docs.length) {
      cont.append(el("p", "text-xs text-cyan-700", "Todavía no hay reglamentos ni manuales cargados."));
      return;
    }
    for (const d of docs) {
      const cargando = d.estado === "cargando";
      const fila = el("div", `flex flex-wrap items-center justify-between gap-2 bg-slate-900/80 border ${cargando ? "border-amber-500/60" : "border-cyan-900"} rounded-lg px-3 py-2`);
      const info = el("div", "min-w-0");
      info.append(
        el("p", "text-sm text-cyan-100 break-words", `${TIPO[d.tipo] ?? "Documento"} · ${d.titulo}`),
        el("p", "text-[11px] " + (cargando ? "text-amber-300" : "text-cyan-600"),
          cargando ? `Carga incompleta: ${d.fragmentos_listos} de ${d.fragmentos_total} fragmentos` : `${d.paginas} página(s) · ${d.fragmentos_total} fragmentos · ${new Date(d.creado).toLocaleDateString("es-AR")}`),
      );
      const botones = el("div", "flex gap-2");
      if (cargando) {
        const seguir = el("button", BOTON, "Continuar");
        seguir.type = "button";
        seguir.onclick = async () => {
          if (pausado?.id === d.id) {
            seguir.disabled = true;
            try { await subir(d.id, pausado.fragmentos, d.titulo); } catch (e) { avisoManual(`No pude seguir: ${e.message}.`, true); seguir.disabled = false; }
          } else {
            continuarId = d.id;
            avisoManual(`Elija el mismo PDF de "${d.titulo}" para terminar la carga.`);
            $("manArchivo").click();
          }
        };
        botones.append(seguir);
      }
      const borrar = el("button", BOTON_ROJO, "Borrar");
      borrar.type = "button";
      borrar.onclick = async () => {
        if (!confirm(`¿Borrar "${d.titulo}"? Jarvis ya no podrá citarlo.`)) return;
        borrar.disabled = true;
        try { await api.borrarDocumento(d.id); if (pausado?.id === d.id) pausado = null; await cargarManuales(); } catch (e) { alert(e.message); borrar.disabled = false; }
      };
      botones.append(borrar);
      fila.append(info, botones);
      cont.append(fila);
    }
  } catch (e) {
    cont.replaceChildren(el("p", "text-xs text-red-300", `No pude leer los documentos: ${e.message}`));
  }
}
