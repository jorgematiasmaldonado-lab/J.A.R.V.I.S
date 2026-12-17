// =====================================================================
// J.A.R.V.I.S. · Aplicación principal (orquesta interfaz, voz y servidor)
// Autor: Maldonado Jorge Matias
// =====================================================================

import { mostrarAdjuntos } from "./adjuntos.js";
import { cargarDocumentos } from "./documentos.js";
import { CONFIGURADO, VERSION } from "./config.js";
import { sb } from "./supa.js";
import * as auth from "./auth.js";
import * as api from "./api.js";
import * as voz from "./voz.js";
import { cargarActividad, cargarMemoria } from "./paneles.js";
import { cargarConexiones, cargarHoy, conectarVoz, retornoDeGoogle, revisarAvisos } from "./organizacion.js";
import * as cerebro from "./cerebro.js";
import * as guardian from "./guardian.js";
import * as planeta from "./planeta.js";
import * as palabra from "./palabra.js";
import * as escucha from "./escucha.js";
import * as llamadas from "./llamadas.js";
import * as contactos from "./contactos.js";
import { golpeOnda, iniciarOndas } from "./ondas.js";
import { abrirExterno, esApp, verificarIdentidad } from "./nativo.js";
import { programarAvisos } from "./notificaciones.js";
import * as offline from "./sinconexion.js";
import {
  $, abrirModal, agregarMsg, bajarChat, cerrarModal, limpiarChat, llenarVoces, mensajeLogin, mostrarPasoLogin,
  mostrarVista, saludo, setEstado, tarjetaConfirmacion,
} from "./ui.js";

// ---------------------------------------------------------------------
// Anti-clickjacking: GitHub Pages no permite enviar el encabezado
// frame-ancestors, así que si alguien mete la app en un iframe, no se
// muestra nada.
// ---------------------------------------------------------------------
if (window.top !== window.self) {
  document.body.replaceChildren();
  throw new Error("J.A.R.V.I.S. no puede abrirse dentro de otra página.");
}

// ---------------------------------------------------------------------
// Limpieza de la versión anterior: la clave de Gemini y el historial
// en texto plano NO deben quedar en el teléfono.
// ---------------------------------------------------------------------
for (const k of ["jarvis_key", "jarvis_historial", "jarvis_ubic", "jarvis_modelo", "jarvis_nombre"]) {
  try { localStorage.removeItem(k); } catch { /* modo privado */ }
}

// ---------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------
let ocupado = false;
let ajustes = { nombre_trato: "señor", ciudad_base: null };
let ubicacion = null; // { lat, lon } redondeada a ~1 km
const usarUbicacion = {
  get() { try { return localStorage.getItem("jarvis_usar_ubicacion") !== "no"; } catch { return true; } },
  set(v) { try { localStorage.setItem("jarvis_usar_ubicacion", v ? "si" : "no"); } catch { /* */ } },
};

const ESTADO_REPOSO = () => (offline.sinRed() ? "SIN CONEXIÓN" : voz.manosLibres ? 'ESPERANDO "JARVIS"' : "EN LÍNEA");

// =====================================================================
// INICIO
// =====================================================================
async function iniciar() {
  $("version").textContent = VERSION.startsWith("__") ? "desarrollo" : VERSION;
  if (!CONFIGURADO) {
    mostrarVista("vistaLogin");
    mostrarPasoLogin("");
    mensajeLogin("Falta configurar la conexión con Supabase (README, paso 6).", true);
    return;
  }
  await enrutar();
}

/** Decide qué pantalla mostrar según el estado de la sesión. */
// Mensaje para mostrar en la pantalla de inicio (p. ej. después del pánico)
let avisoLogin = "";

async function enrutar() {
  // Fase 4D: sin red y con una sesión guardada, se entra a lo guardado (la sesión se valida al volver la señal)
  if (offline.sinRed() && haySesionGuardada()) return entrarSinConexion();
  planeta.detener();
  const estado = await auth.estadoSesion();
  if (estado === "lista") return entrarApp();
  // Sin sesión válida no queda nada guardado en el equipo
  if (!offline.sinRed()) offline.borrarTodo();
  if (estado === "sesion_vencida") avisoLogin = `Por seguridad, cada ${auth.SESION_MAX_DIAS} días hay que volver a iniciar sesión.`;
  if (api.motivoSalida()) avisoLogin = api.motivoSalida();
  mostrarVista("vistaLogin");
  mensajeLogin(avisoLogin);
  if (estado === "sin_sesion" || estado === "sesion_vencida") mostrarPasoLogin("formEmail");
  else if (estado === "mfa_verificar") mostrarPasoLogin("formMfa");
  else if (estado === "mfa_alta") await prepararAltaMfa();
}

/** Hay una sesión guardada en este equipo (no se valida: sin red no se puede). */
function haySesionGuardada() {
  try { return !!localStorage.getItem("jarvis_sesion"); } catch { return false; }
}

/** Vista de la app sin internet: lo guardado, la hora y la cola de mensajes. */
let modoSinConexion = false;
function entrarSinConexion() {
  modoSinConexion = true;
  mostrarVista("vistaApp");
  setEstado("", "SIN CONEXIÓN");
  limpiarChat();
  agregarMsg("jarvis", `Sin conexión, ${ajustes.nombre_trato}. Puedo decirle la hora, la fecha y lo que guardé de su agenda. ` +
    "Lo demás lo anoto y se lo mando cuando vuelva la señal, preguntándole antes.");
  mostrarPanel("panelChat");
}

// =====================================================================
// LOGIN
// =====================================================================
let emailIngresado = "";
let factorAlta = null;

$("formEmail").onsubmit = async (e) => {
  e.preventDefault();
  emailIngresado = $("loginEmail").value.trim().toLowerCase();
  avisoLogin = "";
  api.olvidarMotivoSalida();
  if (!emailIngresado) return;
  bloquearForm(e.target, true);
  try {
    await auth.enviarCodigo(emailIngresado);
    mostrarPasoLogin("formCodigo");
    mensajeLogin("Si el email está autorizado, le llegó un código. Revise también el spam.");
  } catch (err) {
    mensajeLogin(err.message, true);
  } finally { bloquearForm(e.target, false); }
};

$("formCodigo").onsubmit = async (e) => {
  e.preventDefault();
  bloquearForm(e.target, true);
  try {
    await auth.verificarCodigo(emailIngresado, $("loginCodigo").value.trim());
    $("loginCodigo").value = "";
    await enrutar();
  } catch (err) {
    mensajeLogin(err.message, true);
  } finally { bloquearForm(e.target, false); }
};

$("btnOtroEmail").onclick = () => { mostrarPasoLogin("formEmail"); mensajeLogin(""); };

async function prepararAltaMfa() {
  mostrarPasoLogin("pasoMfaAlta");
  mensajeLogin("Configurando la verificación en dos pasos…");
  try {
    factorAlta = await auth.iniciarAltaMfa();
    $("mfaQr").src = factorAlta.qr;
    $("mfaSecreto").textContent = factorAlta.secreto;
    mensajeLogin("");
  } catch (err) {
    mensajeLogin(err.message, true);
  }
}

$("formMfaAlta").onsubmit = async (e) => {
  e.preventDefault();
  if (!factorAlta) return;
  bloquearForm(e.target, true);
  try {
    await auth.confirmarAltaMfa(factorAlta.factorId, $("mfaAltaCodigo").value.trim());
    factorAlta = null;
    $("mfaQr").removeAttribute("src");
    $("mfaSecreto").textContent = "";
    await enrutar();
  } catch (err) {
    mensajeLogin(err.message, true);
  } finally { bloquearForm(e.target, false); }
};

$("formMfa").onsubmit = async (e) => {
  e.preventDefault();
  bloquearForm(e.target, true);
  try {
    await auth.verificarMfa($("mfaCodigo").value.trim());
    $("mfaCodigo").value = "";
    await enrutar();
  } catch (err) {
    mensajeLogin(err.message, true);
  } finally { bloquearForm(e.target, false); }
};

$("btnSalirLogin").onclick = async () => { await auth.cerrarSesion(false); await enrutar(); };

function bloquearForm(form, si) {
  for (const el of form.querySelectorAll("button, input")) el.disabled = si;
}

// =====================================================================
// APP
// =====================================================================
async function entrarApp() {
  modoSinConexion = false;
  mostrarVista("vistaApp");
  setEstado("", "EN LÍNEA");
  limpiarChat();
  // Primero la pestaña Chat: si el dueño toca otra mientras carga el historial, no se la cambia después
  mostrarPanel("panelChat");
  try { ajustes = await api.leerAjustes(); } catch { /* se usan los valores por defecto */ }
  try {
    const historial = await api.cargarHistorial(30);
    for (const m of historial) agregarMsg(m.rol === "user" ? "user" : "jarvis", m.contenido);
  } catch (err) {
    agregarMsg("sistema", "No pude cargar la conversación anterior: " + err.message);
  }
  agregarMsg("jarvis", `${saludo()}, ${ajustes.nombre_trato}. Toque el reactor y hábleme.`);
  // Acciones sensibles que quedaron esperando confirmación (p. ej. desde otro dispositivo)
  try {
    for (const a of await api.accionesPendientes()) mostrarTarjeta(a);
  } catch { /* no es grave: se pueden volver a pedir */ }
  // Vuelta desde la autorización de Google
  const google = retornoDeGoogle();
  if (google) agregarMsg("jarvis", google);
  // Avisos de recordatorios dentro de la app (además de Telegram)
  revisarAvisos();
  actualizarUbicacion();
  // App de Android: alarmas del celular para recordatorios y reuniones
  programarAvisos({ forzar: true });
  // Fase 4D: guarda Hoy para tenerlo sin señal, y ofrece mandar lo que quedó en cola
  cargarHoy().catch(() => {});
  ofrecerCola();
  // Fase 9A: planeta holográfico de fondo (three.js se carga recién ahora, ya con la sesión adentro)
  planeta.iniciar().then(actualizarPlaneta);
}

/** Estado del Guardián para el planeta del Chat (la misma cuenta que el chip «ALERTAS»). */
function actualizarPlaneta() {
  if (!planeta.activo() || modoSinConexion || offline.sinRed() || $("panelChat").hidden) return;
  guardian.resumenVigia().then(planeta.actualizar).catch(() => { /* sin datos: queda como estaba */ });
}

// ---------------- Sin conexión (Fase 4D) ----------------
window.addEventListener("offline", () => {
  if ($("vistaApp").hidden) return;
  if (!ocupado && !voz.hablando) setEstado("", "SIN CONEXIÓN");
  agregarMsg("sistema", "Sin conexión. Le respondo lo básico y anoto lo demás para cuando vuelva la señal.");
});
window.addEventListener("online", async () => {
  if (modoSinConexion) return enrutar(); // entró sin red: ahora sí se valida la sesión
  if ($("vistaApp").hidden) return;
  if (!ocupado && !voz.hablando) setEstado("", ESTADO_REPOSO());
  ofrecerCola();
});

let ofreciendo = false;
/** Al volver la señal: pregunta antes de mandar lo que quedó en cola (decisión del dueño). */
function ofrecerCola() {
  const c = offline.cola();
  if (!c.length || ofreciendo || offline.sinRed()) return;
  ofreciendo = true;
  const caja = agregarMsg("sistema", `Volvió la conexión. Tengo ${c.length === 1 ? "1 mensaje pendiente" : `${c.length} mensajes pendientes`}: ` +
    c.map((x) => `«${x.texto.slice(0, 60)}${x.texto.length > 60 ? "…" : ""}»`).join(", ") + ". ¿Los envío?");
  const botones = document.createElement("div");
  botones.className = "flex gap-2 mt-2";
  const si = document.createElement("button");
  si.className = "bg-cyan-600 text-slate-950 font-bold rounded px-3 py-1 text-xs";
  si.textContent = "Enviar";
  const no = document.createElement("button");
  no.className = "border border-cyan-800 rounded px-3 py-1 text-xs text-cyan-300";
  no.textContent = "Descartar";
  si.onclick = async () => {
    botones.remove();
    const lista = offline.cola();
    offline.vaciarCola();
    ofreciendo = false;
    for (const m of lista) await procesar(m.texto);
  };
  no.onclick = () => { botones.remove(); offline.vaciarCola(); ofreciendo = false; agregarMsg("sistema", "Listo, descartados."); };
  botones.append(si, no);
  caja.append(botones);
}

/** Sin red: responde lo que puede o lo anota en la cola. */
function responderSinConexion(texto) {
  agregarMsg("user", texto);
  const r = offline.respuestaLocal(texto, offline.leerHoy(), ajustes.nombre_trato);
  if (r) { agregarMsg("jarvis", r); voz.hablar(r); return; }
  anotarEnCola(texto);
}

function anotarEnCola(texto) {
  const n = offline.encolar(texto);
  const r = n
    ? `Sin conexión, ${ajustes.nombre_trato}. Lo anoté y se lo mando cuando vuelva la señal, preguntándole antes.`
    : `Sin conexión, ${ajustes.nombre_trato}, y ya no puedo anotar más mensajes. Inténtelo cuando vuelva la señal.`;
  agregarMsg("jarvis", r);
  voz.hablar(r);
}

// Revisa los avisos cada minuto mientras la app está a la vista
conectarVoz((texto) => { if (!ocupado && !voz.hablando) voz.hablar(texto); });
setInterval(() => { if (!document.hidden && !$("vistaApp").hidden) { revisarAvisos(); actualizarPlaneta(); } }, 60_000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !$("vistaApp").hidden) { revisarAvisos(); programarAvisos(); actualizarPlaneta(); }
});

// ---------------- Pestañas ----------------
function mostrarPanel(id) {
  for (const b of document.querySelectorAll(".pestana")) {
    const activa = b.dataset.panel === id;
    b.classList.toggle("activa", activa);
    b.setAttribute("aria-selected", String(activa));
  }
  for (const p of ["panelChat", "panelHoy", "panelMemoria", "panelDocumentos", "panelActividad", "panelCerebro", "panelGuardian"]) $(p).hidden = p !== id;
  if (id === "panelCerebro") cerebro.abrir(); else cerebro.cerrar();
  if (id === "panelGuardian") guardian.abrir(); else guardian.cerrar();
  planeta.mostrar(id === "panelChat");
  if (id === "panelChat") actualizarPlaneta();
  if (id === "panelHoy") cargarHoy();
  if (id === "panelMemoria") cargarMemoria();
  if (id === "panelActividad") cargarActividad();
  if (id === "panelDocumentos") cargarDocumentos();
}
for (const b of document.querySelectorAll(".pestana")) b.onclick = () => mostrarPanel(b.dataset.panel);

// ---------------- Confirmaciones ----------------
function mostrarTarjeta(accion) {
  tarjetaConfirmacion(accion, async (confirmar) => {
    // En la app de Android, confirmar pide la huella (o el PIN) del celular
    let aviso = "";
    if (confirmar) {
      const v = await verificarIdentidad(accion.resumen);
      if (!v.ok) throw new Error("no se verificó su identidad. No se hizo nada");
      if (v.sinBloqueo) aviso = " (Su celular no tiene bloqueo de pantalla: configúrelo para que Jarvis pida la huella.)";
    }
    const r = await api.resolverAccion(accion.id, confirmar);
    if (r.estado === "cancelada") return "Cancelado. No se hizo nada.";
    if (typeof r.resultado?.abrir === "string") {
      const url = r.resultado.abrir;
      const abierto = await abrirExterno(url).catch(() => false);
      voz.hablar(`Listo, ${ajustes.nombre_trato}. Le abrí WhatsApp con el mensaje: envíelo usted.`);
      return abierto
        ? { texto: "Se abrió WhatsApp con el mensaje escrito. Envíelo usted desde ahí." + aviso }
        : { texto: "Toque el enlace para abrir WhatsApp con el mensaje escrito." + aviso, enlace: url };
    }
    // Fase 7B: medidas de un incidente
    if (r.resultado?.sesion_cerrada) {
      offline.borrarTodo();
      voz.activarManosLibres(false);
      voz.callar();
      avisoLogin = "Listo: se cerraron todas las sesiones de Jarvis y Telegram quedó en pausa. Vuelva a entrar con su código.";
      await auth.cerrarSesion(false).catch(() => {});
      await enrutar();
      return "Sesiones cerradas.";
    }
    if (r.resultado?.silenciada_hasta) {
      const hasta = new Date(r.resultado.silenciada_hasta).toLocaleString("es-AR", { weekday: "long", hour: "2-digit", minute: "2-digit" });
      return `Hecho: no le llegan avisos de esa app hasta el ${hasta}. El Guardián la sigue revisando.`;
    }
    if (r.resultado?.aprobada != null) {
      return r.resultado.aprobada ? "Hecho: la versión actual quedó como la buena." : "Todavía no hay una visita sana para aprobar: pruebe después del próximo barrido.";
    }
    if (r.resultado?.borrados != null) {
      const n = r.resultado.borrados;
      voz.hablar(n ? `Listo, ${ajustes.nombre_trato}. Ya lo olvidé.` : "No quedaba nada para borrar.");
      return n ? `Hecho: ${n} ${n === 1 ? "recuerdo olvidado" : "recuerdos olvidados"}.` : "No quedaba nada para borrar.";
    }
    return "Hecho." + aviso;
  });
}

// Fase 7B: el Guardián pide mostrar la tarjeta de una medida → se ve en el Chat
window.addEventListener("jarvis:tarjeta", (e) => {
  if (!e.detail?.id) return;
  mostrarPanel("panelChat");
  mostrarTarjeta(e.detail);
  bajarChat();
});

// ---------------- Ubicación del dispositivo (opcional) ----------------
function actualizarUbicacion() {
  if (!usarUbicacion.get() || !navigator.geolocation) { ubicacion = null; return; }
  navigator.geolocation.getCurrentPosition(
    (p) => {
      // Redondeo a 2 decimales (~1 km): no hace falta más precisión para el clima
      ubicacion = { lat: Math.round(p.coords.latitude * 100) / 100, lon: Math.round(p.coords.longitude * 100) / 100 };
    },
    () => { ubicacion = null; },
    { timeout: 10000, maximumAge: 10 * 60 * 1000, enableHighAccuracy: false },
  );
}
setInterval(() => { if (!document.hidden && sb) actualizarUbicacion(); }, 30 * 60 * 1000);

// ---------------- Flujo principal ----------------
async function procesar(texto) {
  texto = (texto ?? "").trim();
  if (!texto || ocupado) return;
  if (offline.sinRed() || modoSinConexion) { responderSinConexion(texto); return; }
  ocupado = true;
  voz.pararEscucha();
  voz.empezarRespuesta();
  agregarMsg("user", texto);
  setEstado("pensando", "PROCESANDO");
  escucha.reflejar(texto, "");
  // Fase 4B-2: con el celular bloqueado, el servidor solo responde lo general
  const bloqueado = await escucha.estaBloqueado();
  // Fase 4E: solo los contactos del celular que coinciden con lo que dijo (y la charla reciente)
  const recientes = [...$("msgs").children].slice(-8).map((d) => d.textContent ?? "");
  const contactosCelular = bloqueado ? [] : await contactos.paraEnviar(texto, recientes);
  const inicioConsulta = Date.now();
  cerebro.mensajeEnviado(esApp() ? "ANDROID" : "WEB");

  const burbuja = agregarMsg("jarvis", "");
  burbuja.classList.add("escribiendo");
  let recibido = "";
  let codigoError = null;
  const tarjetas = [];

  try {
    const res = await api.consultar(texto, {
      ubicacion: ubicacion ?? undefined,
      bloqueado,
      contactosCelular,
      onEstado: (t) => { if (!voz.hablando) setEstado("pensando", t); },
      onConfirmacion: (a) => tarjetas.push(a),
      onTraza: (d) => cerebro.traza(d),
      onTexto: (d) => {
        recibido += d;
        burbuja.textContent = recibido;
        escucha.reflejar(null, recibido);
        bajarChat();
        voz.agregarTexto(d);
      },
    });
    if (!recibido.trim()) voz.agregarTexto(res.texto + " ");
    burbuja.textContent = res.texto;
    escucha.reflejar(null, res.texto);
    mostrarAdjuntos(res.adjuntos);
    if (res.aviso) agregarMsg("sistema", res.aviso);
    cerebro.respuestaLista(Date.now() - inicioConsulta);
  } catch (err) {
    codigoError = err.codigo;
    cerebro.fallo();
    // Se cortó la red en el medio: se anota para mandarlo después
    if (err.codigo === "red" && !recibido) {
      burbuja.remove();
      ocupado = false;
      anotarEnCola(texto);
      setEstado("", "SIN CONEXIÓN");
      return;
    }
    const msg = `Disculpe, ${ajustes.nombre_trato}, ${err.message}.`;
    voz.empezarRespuesta();
    voz.agregarTexto(msg + " ");
    burbuja.textContent = msg;
    escucha.reflejar(null, msg);
  } finally {
    burbuja.classList.remove("escribiendo");
    // Las tarjetas van debajo de la respuesta que las explica
    for (const a of tarjetas) mostrarTarjeta(a);
    bajarChat();
    ocupado = false;
  }

  programarAvisos({ forzar: true }); // por si se creó o canceló un recordatorio
  await voz.terminarRespuesta();
  if (!voz.hablando) setEstado("", ESTADO_REPOSO());
  if (["sin_sesion", "sesion_invalida", "mfa_requerido", "sesion_cerrada", "sesion_vencida"].includes(codigoError)) await enrutar();
}

// ---------------- Conexión con la voz ----------------
voz.alBloquear(() => ocupado);
iniciarOndas($("ondas"));
voz.conectar({
  onPalabra: (fuerza) => golpeOnda(fuerza),
  onHablando: () => setEstado("hablando", "RESPONDIENDO"),
  onFinHablar: () => {
    if (!ocupado) setEstado("", ESTADO_REPOSO());
    if (voz.manosLibres && !ocupado) setTimeout(voz.escuchar, 400);
  },
  onEscuchando: (manos) => { setEstado("escuchando", manos ? 'ESPERANDO "JARVIS"' : "ESCUCHANDO"); cerebro.escuchar(true); },
  onFinEscucha: () => { cerebro.escuchar(false); if (!ocupado && !voz.hablando) setEstado("", ESTADO_REPOSO()); },
  onInterino: (t) => { $("interim").textContent = t; },
  onOido: (t) => {
    if (t === null) { // dijo solo "Jarvis"
      const r = `¿Sí, ${ajustes.nombre_trato}?`;
      agregarMsg("jarvis", r);
      voz.hablar(r);
      return;
    }
    procesar(t);
  },
  onError: (tipo) => {
    if (tipo === "sin_soporte") agregarMsg("jarvis", `Me temo que este navegador no me permite escucharlo, ${ajustes.nombre_trato}. Pruebe con Chrome.`);
    if (tipo === "sin_permiso") {
      $("chkManos").checked = false;
      agregarMsg("jarvis", `Necesito permiso para usar el micrófono, ${ajustes.nombre_trato}.`);
    }
  },
});

// Mantener apretado el reactor (o clic derecho) abre el cerebro en pantalla completa
let pulsacionLarga = false, temporizadorLargo = 0;
$("reactor").addEventListener("pointerdown", () => {
  pulsacionLarga = false;
  temporizadorLargo = setTimeout(() => {
    pulsacionLarga = true;
    navigator.vibrate?.(30);
    mostrarPanel("panelCerebro");
    cerebro.pantallaCompleta();
  }, 650);
});
for (const ev of ["pointerup", "pointerleave", "pointercancel"]) $("reactor").addEventListener(ev, () => clearTimeout(temporizadorLargo));
$("reactor").addEventListener("contextmenu", (e) => { e.preventDefault(); });

$("reactor").onclick = () => {
  if (pulsacionLarga) { pulsacionLarga = false; return; } // fue una pulsación larga: no escuchar
  voz.callar();
  if (voz.escuchandoAhora() && !voz.manosLibres) { voz.pararEscucha(); setEstado("", ESTADO_REPOSO()); return; }
  voz.escuchar();
};

$("chkManos").onchange = (e) => {
  voz.activarManosLibres(e.target.checked);
  if (!e.target.checked) setEstado("", "EN LÍNEA");
};

$("form").onsubmit = (e) => {
  e.preventDefault();
  const t = $("txt").value;
  $("txt").value = "";
  procesar(t);
};

// Desde la pantalla Cerebro también se puede hablar o escribir, para verlo pensar
$("formCerebro").onsubmit = (e) => {
  e.preventDefault();
  const t = $("txtCerebro").value;
  $("txtCerebro").value = "";
  procesar(t);
};
$("micCerebro").onclick = () => {
  voz.callar();
  if (voz.escuchandoAhora() && !voz.manosLibres) { voz.pararEscucha(); return; }
  voz.escuchar();
};

// =====================================================================
// AJUSTES
// =====================================================================
function cargarVoces() { llenarVoces(voz.vocesEspanol(), voz.prefs.voz); }
if ("speechSynthesis" in window) speechSynthesis.addEventListener("voiceschanged", cargarVoces);
voz.alCambiarVoces(cargarVoces); // voces del celular (app de Android)

$("btnConfig").onclick = () => {
  $("cfgNombre").value = ajustes.nombre_trato ?? "señor";
  $("cfgCiudad").value = ajustes.ciudad_base ?? "";
  $("cfgUbicacion").checked = usarUbicacion.get();
  $("cfgRate").value = voz.prefs.rate;
  $("cfgPitch").value = voz.prefs.pitch;
  $("cfgMsg").textContent = "";
  $("cfgResumenActivo").checked = ajustes.resumen_activo !== false;
  $("cfgResumenHora").value = (ajustes.resumen_hora ?? "07:30").slice(0, 5);
  $("cfgNmDesde").value = (ajustes.no_molestar_desde ?? "23:00").slice(0, 5);
  $("cfgNmHasta").value = (ajustes.no_molestar_hasta ?? "07:00").slice(0, 5);
  $("cfgAvisarEventos").checked = ajustes.avisar_eventos !== false;
  const temas = new Set(ajustes.temas_noticias ?? []);
  for (const c of $("cfgTemas").querySelectorAll("input")) c.checked = temas.has(c.value);
  $("cfgMinimo").value = String(ajustes.licencias_minimo ?? 0);
  $("cfgEtacSalud").checked = !!ajustes.etac_salud;
  cargarVoces();
  palabra.preparar();
  escucha.preparar();
  llamadas.preparar();
  contactos.preparar();
  abrirModal();
  cargarConexiones();
};

function leerPrefsVoz() {
  voz.prefs.voz = $("cfgVoz").value;
  voz.prefs.rate = parseFloat($("cfgRate").value);
  voz.prefs.pitch = parseFloat($("cfgPitch").value);
}

$("btnProbar").onclick = () => {
  leerPrefsVoz();
  const nombre = $("cfgNombre").value.trim() || "señor";
  voz.hablar(`Todos los sistemas en línea, ${nombre}. A su disposición.`);
};

$("btnGuardar").onclick = async () => {
  leerPrefsVoz();
  voz.prefs.guardar();
  usarUbicacion.set($("cfgUbicacion").checked);
  const hora = (id, porDefecto) => (/^\d{2}:\d{2}$/.test($(id).value) ? $(id).value : porDefecto);
  const nuevo = {
    nombre_trato: $("cfgNombre").value.trim().slice(0, 40) || "señor",
    ciudad_base: $("cfgCiudad").value.trim().slice(0, 80) || null,
    resumen_activo: $("cfgResumenActivo").checked,
    resumen_hora: hora("cfgResumenHora", "07:30"),
    no_molestar_desde: hora("cfgNmDesde", "23:00"),
    no_molestar_hasta: hora("cfgNmHasta", "07:00"),
    avisar_eventos: $("cfgAvisarEventos").checked,
    temas_noticias: [...$("cfgTemas").querySelectorAll("input:checked")].map((c) => c.value),
    licencias_minimo: Math.max(0, Math.min(99, parseInt($("cfgMinimo").value, 10) || 0)),
    etac_salud: $("cfgEtacSalud").checked,
  };
  const ciudadCambio = nuevo.ciudad_base !== (ajustes.ciudad_base ?? null);
  try {
    await api.guardarAjustes({ ...nuevo, ciudadCambio });
    ajustes = { ...ajustes, ...nuevo };
    actualizarUbicacion();
    cerrarModal();
  } catch (err) {
    $("cfgMsg").textContent = "No pude guardar: " + err.message;
  }
};

$("btnBorrar").onclick = async () => {
  if (!confirm("¿Borrar toda la conversación guardada? No se puede deshacer.")) return;
  try {
    await api.borrarHistorial();
    limpiarChat();
    cerrarModal();
    agregarMsg("jarvis", `Conversación borrada, ${ajustes.nombre_trato}. Hacemos de cuenta que nunca pasó.`);
  } catch (err) {
    $("cfgMsg").textContent = err.message;
  }
};

$("btnSalir").onclick = async () => {
  offline.borrarTodo();
  voz.activarManosLibres(false);
  voz.callar();
  await auth.cerrarSesion(false);
  cerrarModal();
  await enrutar();
};

$("btnSalirTodo").onclick = async () => {
  if (!confirm("¿Cerrar la sesión en TODOS sus dispositivos?")) return;
  offline.borrarTodo();
  voz.activarManosLibres(false);
  voz.callar();
  await auth.cerrarSesion(true);
  cerrarModal();
  await enrutar();
};

// ---------------------------------------------------------------------
// Botón de pánico: escribir CERRAR (+ huella o PIN en el celular)
// ---------------------------------------------------------------------
$("panicoPalabra").oninput = () => {
  $("btnPanico").disabled = $("panicoPalabra").value.trim().toUpperCase() !== "CERRAR";
};
$("btnPanico").onclick = async () => {
  const b = $("btnPanico");
  b.disabled = true;
  $("panicoMsg").textContent = "";
  try {
    if (esApp()) {
      const v = await verificarIdentidad("Cerrar todas las sesiones de Jarvis");
      if (!v.ok && !v.sinBloqueo) throw new Error("no se verificó su identidad. No se hizo nada");
    }
    const r = await api.panico($("panicoPalabra").value.trim().toUpperCase());
    offline.borrarTodo();
    voz.activarManosLibres(false);
    voz.callar();
    avisoLogin = r.mensaje ?? "Listo: se cerraron todas las sesiones.";
    await auth.cerrarSesion(false).catch(() => {});
    cerrarModal();
    await enrutar();
  } catch (e) {
    $("panicoMsg").textContent = "No se pudo: " + e.message;
    b.disabled = false;
  } finally {
    $("panicoPalabra").value = "";
  }
};

$("btnCerrarModal").onclick = cerrarModal;
$("modal").onclick = (e) => { if (e.target.id === "modal") cerrarModal(); };
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("modal").hidden) cerrarModal(); });

// Si la sesión se cierra desde otro lado (p. ej. "cerrar en todos"), volver al login
sb?.auth.onAuthStateChange((evento) => {
  if (evento === "SIGNED_OUT") { voz.activarManosLibres(false); voz.callar(); enrutar(); }
});

// =====================================================================
// PWA
// =====================================================================
// (dentro de la app de Android no hace falta: los archivos ya vienen en la app)
if ("serviceWorker" in navigator && location.protocol === "https:" && !esApp()) {
  navigator.serviceWorker.register("sw.js").catch(() => { /* sin modo instalable, la app funciona igual */ });
}

iniciar();

// Fase 4B-2: la escucha permanente de "Jarvis" despierta a la app
escucha.iniciar();
