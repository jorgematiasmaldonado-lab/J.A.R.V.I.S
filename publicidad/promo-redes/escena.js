// =====================================================================
// J.A.R.V.I.S. · Video promocional para redes (Instagram, WhatsApp, Facebook)
// Autor: Maldonado Jorge Matias
//
// Capa de textos que se dibuja encima de la web REAL de Jarvis (con datos
// de demostración). window.__escena(t) muestra el instante t (segundos).
// window.__CONTACTO = { email, whatsapp } se define antes de cargarla.
// Todo el texto se arma con textContent.
// =====================================================================
(() => {
  const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const lin = (t, a, b) => cl((t - a) / (b - a));
  const eo = (x) => 1 - Math.pow(1 - x, 3);
  const eb = (x) => { const c = 1.7; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); }; // con rebote
  const vent = (t, a, b, f = .35) => Math.min(eo(lin(t, a, a + f)), 1 - lin(t, b - f, b));
  const CONTACTO = window.__CONTACTO || {};

  const css = document.createElement("style");
  css.textContent = `
  #capa { position: fixed; inset: 0; z-index: 99999; pointer-events: none; color: #e0f7ff; font-family: "Inter", "DejaVu Sans", sans-serif; }
  #capa .mono { font-family: "JetBrains Mono", "DejaVu Sans Mono", monospace; }
  #capa .velo { position: absolute; inset: 0; background: radial-gradient(ellipse at 50% 45%, rgba(3,12,24,.55), rgba(1,4,11,.94) 70%); }
  #capa .tapa { position: absolute; inset: 0; background: radial-gradient(ellipse at 50% 40%, #0b2a3f 0%, #030b16 55%, #01040b 100%); }
  #capa .centro { position: absolute; left: 0; right: 0; top: 50%; transform: translateY(-50%); display: flex; flex-direction: column; align-items: center; gap: 12px; text-align: center; padding: 0 26px; }
  #capa .gancho { font-weight: 800; font-size: 44px; line-height: 1.08; letter-spacing: -.01em; }
  #capa .gancho span { display: inline-block; }
  #capa .brilla { color: #67e8f9; text-shadow: 0 0 18px rgba(34,211,238,.9), 0 0 42px rgba(14,165,233,.55); }
  #capa .rojo { color: #ff4d5e; text-shadow: 0 0 16px rgba(255,77,94,.7); }
  #capa .titulo { font-family: "JetBrains Mono", monospace; font-size: 42px; letter-spacing: .34em; padding-left: .34em; color: #e0f7ff; text-shadow: 0 0 14px rgba(34,211,238,.95), 0 0 40px rgba(14,165,233,.6); }
  #capa .kicker { font-family: "JetBrains Mono", monospace; font-size: 12px; letter-spacing: .34em; color: #fbbf24; }
  #capa .sub { font-size: 17px; color: #a5f3fc; font-weight: 500; }
  #capa .banda { position: absolute; left: 0; right: 0; bottom: 0; padding: 70px 26px 30px; background: linear-gradient(180deg, rgba(1,4,11,0), rgba(1,4,11,.93) 34%, #01040b); }
  #capa .banda .frase { font-weight: 800; font-size: 31px; line-height: 1.12; margin-top: 8px; text-shadow: 0 0 14px rgba(34,211,238,.35); }
  #capa .banda .detalle { font-size: 15px; line-height: 1.35; color: #a5f3fc; margin-top: 8px; font-weight: 500; }
  #capa .logo { width: 200px; filter: drop-shadow(0 0 12px rgba(34,211,238,.35)); }
  #capa .linea { height: 2px; width: 0; background: linear-gradient(90deg, transparent, #22d3ee, transparent); }
  #capa .contacto { display: flex; flex-direction: column; gap: 10px; margin-top: 10px; }
  #capa .contacto div { font-family: "JetBrains Mono", monospace; font-size: 15px; color: #e0f7ff; padding: 10px 16px; border: 1px solid rgba(34,211,238,.55); background: rgba(3,16,30,.8); box-shadow: 0 0 16px rgba(34,211,238,.2); }
  #capa .contacto b { color: #fbbf24; font-weight: 400; margin-right: 8px; }
  #capa .barra { width: 260px; height: 8px; border: 1px solid rgba(34,211,238,.6); position: relative; margin-top: 10px; }
  #capa .barra i { position: absolute; left: 0; top: 0; bottom: 0; background: linear-gradient(90deg, #0891b2, #67e8f9); box-shadow: 0 0 12px #22d3ee; }
  /* Feed 4:5 (más ancho): textos más grandes */
  @media (min-width: 600px) {
    #capa .banda { padding: 80px 34px 40px; }
    #capa .banda .frase { font-size: 40px; }
    #capa .banda .detalle { font-size: 19px; }
    #capa .kicker { font-size: 14px; }
    #capa .gancho { font-size: 58px; }
    #capa .titulo { font-size: 52px; }
    #capa .sub { font-size: 20px; }
    #capa .contacto div { font-size: 18px; }
  }
  #capa .destello { position: absolute; inset: 0; background: radial-gradient(circle at 50% 38%, rgba(207,250,254,.9), rgba(34,211,238,.25) 35%, transparent 65%); opacity: 0; }
  `;
  document.head.append(css);
  const capa = document.createElement("div");
  capa.id = "capa";
  document.body.append(capa);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };

  // ---------------- 0 – 3.4 s · Gancho ----------------
  const velo = el("div", "velo"); capa.append(velo);
  const gancho = el("div", "centro");
  const g1 = el("div", "gancho"); const g2 = el("div", "gancho");
  const palabras1 = ["¿Y", "si", "tu", "celular"].map((p) => el("span", null, p + " "));
  const palabras2 = ["pensara", "con", "vos?"].map((p, i) => el("span", i === 0 ? "brilla" : null, p + (i < 2 ? " " : "")));
  g1.append(...palabras1); g2.append(...palabras2);
  gancho.append(g1, g2);
  capa.append(gancho);
  const destello = el("div", "destello"); capa.append(destello);

  // ---------------- 3.4 – 7.6 s · Presentación ----------------
  const pres = el("div", "centro");
  pres.style.top = "auto"; pres.style.bottom = "54px"; pres.style.transform = "none";
  const presK = el("div", "kicker", "TE PRESENTO A");
  const presT = el("div", "titulo", "J.A.R.V.I.S.");
  const presS = el("div", "sub", "Tu asistente personal con inteligencia artificial");
  const fondoPres = el("div", "banda"); fondoPres.style.height = "260px";
  capa.append(fondoPres);
  pres.append(presK, presT, presS);
  capa.append(pres);

  // ---------------- Frases (banda de abajo) ----------------
  const FRASES = [
    [7.6, 10.6, "VOZ Y TEXTO", "Le hablás. Te entiende.", "Desde el celu, la compu o Telegram."],
    [10.6, 13.8, "ORGANIZACIÓN", "Ordena tu agenda, tus tareas y recordatorios.", "Y te avisa a tiempo."],
    [13.8, 16.9, "MEMORIA", "Recuerda lo que le contás.", "Personas, proyectos, preferencias."],
    [16.9, 20.0, "DOCUMENTOS", "Lee tus reglamentos y te cita la página.", "Sin inventar: si no está, te lo dice."],
    [20.4, 25.6, "VOZ PROPIA", "Te responde hablando.", "Con su reactor y su onda de voz."],
    [25.6, 31.0, "SIEMPRE CON VOS", "App en el celu, web y Telegram.", "Con huella digital para lo importante."],
    [31.4, 35.2, "PRIVACIDAD", "Tu información, blindada.", "Antes de llegar a la IA, tus datos se cambian por códigos."],
    [35.2, 39.2, "CONTROL", "Nada se borra ni se envía sin tu OK.", "Ni un WhatsApp: vos confirmás cada acción."],
    [39.2, 43.2, "SEGURIDAD", "Botón de pánico y copias cifradas.", "Un toque y se cierran todas las sesiones."],
  ];
  const frases = FRASES.map(([a, b, k, f, d]) => {
    const c = el("div", "banda");
    const fr = el("div", "frase", f);
    c.append(el("div", "kicker", k), fr, el("div", "detalle", d));
    capa.append(c);
    return { a, b, c, fr };
  });

  // ---------------- 43.6 – 51 s · Lo que viene ----------------
  const viene = el("div", "banda");
  viene.style.paddingBottom = "38px";
  const vk = el("div", "kicker", "Y ESTO RECIÉN EMPIEZA");
  const vf = el("div", "frase", "Pronto le decís “Jarvis” y te escucha.");
  const vd = el("div", "detalle", "Aunque el celu esté en el bolsillo. Y después: llamadas por voz y modo sin conexión.");
  const vb = el("div", "barra"); const vbi = el("i"); vb.append(vbi);
  const vbt = el("div", "kicker mono", "PROYECTO AL 90 %"); vbt.style.cssText = "margin-top:8px;color:#67e8f9";
  viene.append(vk, vf, vd, vb, vbt);
  capa.append(viene);

  // ---------------- 51 – 60 s · Cierre ----------------
  const tapa = el("div", "tapa"); capa.append(tapa);
  const cierre = el("div", "centro");
  const logo = el("img", "logo"); logo.src = "img/jmm.png";
  const linea = el("div", "linea");
  const cT = el("div", "titulo", "J.A.R.V.I.S.");
  const cA = el("div", "sub", "Diseñado y programado por Maldonado Jorge Matias");
  const cE = el("div", "kicker", "JMM GESTIONES & TECNOLOGÍA");
  const cQ = el("div", "frase"); cQ.style.cssText = "font-weight:800;font-size:26px;margin-top:14px";
  cQ.textContent = "¿Querés saber más? Escribime.";
  const cont = el("div", "contacto");
  const filas = [];
  if (CONTACTO.whatsapp) { const d = el("div"); d.append(el("b", null, "WHATSAPP"), document.createTextNode(CONTACTO.whatsapp)); cont.append(d); filas.push(d); }
  if (CONTACTO.email) { const d = el("div"); d.append(el("b", null, "EMAIL"), document.createTextNode(CONTACTO.email)); cont.append(d); filas.push(d); }
  cierre.append(logo, linea, cT, cA, cE, cQ, cont);
  capa.append(cierre);

  const entrar = (e, t, a, dist = 24) => {
    const k = eo(lin(t, a, a + .45));
    e.style.opacity = k.toFixed(3);
    e.style.transform = `translateY(${((1 - k) * dist).toFixed(1)}px)`;
  };

  window.__escena = (t) => {
    const host = document.fullscreenElement || document.body;
    if (capa.parentNode !== host) host.append(capa);

    // Gancho: velo oscuro y palabras que saltan
    velo.style.opacity = (1 - lin(t, 3.0, 3.8)).toFixed(3);
    gancho.style.opacity = (1 - lin(t, 3.0, 3.4)).toFixed(3);
    [...palabras1, ...palabras2].forEach((p, i) => {
      const k = lin(t, .15 + i * .2, .5 + i * .2);
      p.style.opacity = eo(k).toFixed(3);
      p.style.transform = `scale(${(.6 + .4 * eb(k)).toFixed(3)})`;
    });
    destello.style.opacity = (Math.max(0, 1 - Math.abs(t - 3.35) / .35) * .85).toFixed(3);

    // Presentación
    const vp = vent(t, 3.4, 7.6, .4);
    fondoPres.style.opacity = vp.toFixed(3);
    pres.style.opacity = vp.toFixed(3);
    entrar(presK, t, 3.5); entrar(presS, t, 4.6);
    presT.style.opacity = eo(lin(t, 3.8, 4.5)).toFixed(3);
    presT.style.letterSpacing = `${(.7 - .36 * eo(lin(t, 3.8, 5.0))).toFixed(3)}em`;

    for (const { a, b, c, fr } of frases) {
      c.style.opacity = vent(t, a, b).toFixed(3);
      const k = lin(t, a, a + .5);
      fr.style.transform = `translateY(${((1 - eb(k)) * 26).toFixed(1)}px)`;
      c.style.transform = `translateY(${((1 - eo(k)) * 10).toFixed(1)}px)`;
    }

    viene.style.opacity = vent(t, 43.6, 51.0).toFixed(3);
    entrar(vf, t, 43.8); entrar(vd, t, 44.6); entrar(vb, t, 45.4, 0); entrar(vbt, t, 45.4, 0);
    vbi.style.width = `${(eo(lin(t, 45.6, 47.6)) * 90).toFixed(1)}%`;

    // Cierre
    const vc = eo(lin(t, 51.0, 51.7));
    tapa.style.opacity = vc.toFixed(3);
    cierre.style.opacity = vc.toFixed(3);
    cierre.style.display = vc <= 0 ? "none" : "flex";
    logo.style.opacity = eo(lin(t, 51.4, 52.2)).toFixed(3);
    logo.style.transform = `scale(${(.9 + .1 * eo(lin(t, 51.4, 52.6))).toFixed(3)})`;
    linea.style.width = `${(eo(lin(t, 52.0, 52.9)) * 320).toFixed(0)}px`;
    cT.style.opacity = eo(lin(t, 52.2, 53.0)).toFixed(3);
    entrar(cA, t, 52.9); entrar(cE, t, 53.3);
    entrar(cQ, t, 54.2);
    filas.forEach((f, i) => entrar(f, t, 55.0 + i * .5));
  };
  window.__escena(0);
})();
