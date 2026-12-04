// =====================================================================
// J.A.R.V.I.S. · Video promocional para redes (Instagram, WhatsApp, Facebook)
// Autor: Maldonado Jorge Matias
//
// Capa de ciencia ficción que se dibuja encima de la web REAL de Jarvis
// (con datos de demostración): arranque tipo terminal, frases, y el acto
// "MODO DEFENSA" (la visión de ciberseguridad, dibujada en canvas).
// window.__escena(t, T): t es el segundo del guion (qué se muestra) y T el
// segundo real del video (rotaciones, parpadeos); ver tiempos.json.
// window.__CONTACTO = { email, whatsapp } se define antes de cargarla.
// Todo el texto se arma con textContent.
// =====================================================================
(() => {
  const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const lin = (t, a, b) => cl((t - a) / (b - a));
  const eo = (x) => 1 - Math.pow(1 - x, 3);
  const eio = (x) => (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const eb = (x) => { const c = 1.7; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
  const vent = (t, a, b, f = .3) => Math.min(eo(lin(t, a, a + f)), 1 - lin(t, b - f, b));
  const ruido = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const CONTACTO = window.__CONTACTO || {};

  // ------------------------------------------------------------------
  // Estilos
  // ------------------------------------------------------------------
  const css = document.createElement("style");
  css.textContent = `
  #capa { position: fixed; inset: 0; z-index: 99999; pointer-events: none; color: #e0f7ff; font-family: "Inter", "DejaVu Sans", sans-serif; overflow: hidden; }
  #capa .mono, #capa .kicker, #capa .titulo, #capa .terminal { font-family: "JetBrains Mono", "DejaVu Sans Mono", monospace; }
  #capa .lleno { position: absolute; inset: 0; }
  #capa .velo { background: radial-gradient(ellipse at 50% 45%, rgba(3,12,24,.5), rgba(1,4,11,.95) 70%); }
  #capa .tapa { background: radial-gradient(ellipse at 50% 40%, #0b2a3f 0%, #030b16 55%, #01040b 100%); }
  #capa .negro { background: #01040b; }
  #capa .centro { position: absolute; left: 0; right: 0; top: 50%; transform: translateY(-50%); display: flex; flex-direction: column; align-items: center; gap: 12px; text-align: center; padding: 0 26px; }
  #capa .gancho { font-weight: 800; font-size: 44px; line-height: 1.08; }
  #capa .gancho span { display: inline-block; }
  #capa .brilla { color: #67e8f9; text-shadow: 0 0 18px rgba(34,211,238,.9), 0 0 42px rgba(14,165,233,.55); }
  #capa .titulo { font-size: 42px; letter-spacing: .34em; padding-left: .34em; color: #e0f7ff;
     text-shadow: -2px 0 rgba(255,77,94,.7), 2px 0 rgba(34,211,238,.9), 0 0 16px rgba(34,211,238,.9), 0 0 42px rgba(14,165,233,.6); }
  #capa .kicker { font-size: 12px; letter-spacing: .34em; color: #fbbf24; }
  #capa .kicker.rojo { color: #ff4d5e; text-shadow: 0 0 10px rgba(255,77,94,.7); }
  #capa .sub { font-size: 17px; color: #a5f3fc; font-weight: 500; }
  #capa .banda { position: absolute; left: 0; right: 0; bottom: 0; padding: 70px 26px 34px; background: linear-gradient(180deg, rgba(1,4,11,0), rgba(1,4,11,.93) 34%, #01040b); }
  #capa .banda .frase { font-weight: 800; font-size: 31px; line-height: 1.12; margin-top: 8px; text-shadow: 0 0 14px rgba(34,211,238,.35); }
  #capa .banda .frase em { font-style: normal; color: #67e8f9; text-shadow: 0 0 16px rgba(34,211,238,.8); }
  #capa .banda .detalle { font-size: 15px; line-height: 1.35; color: #a5f3fc; margin-top: 8px; font-weight: 500; }
  #capa .terminal { position: absolute; left: 26px; right: 26px; top: 34%; font-size: 14px; line-height: 1.9; color: #67e8f9; text-shadow: 0 0 8px rgba(34,211,238,.7); white-space: pre; }
  #capa .terminal .ok { color: #fbbf24; }
  #capa .logo { width: 200px; filter: drop-shadow(0 0 12px rgba(34,211,238,.35)); }
  #capa .linea { height: 2px; width: 0; background: linear-gradient(90deg, transparent, #22d3ee, transparent); }
  #capa .contacto { display: flex; flex-direction: column; gap: 10px; margin-top: 10px; }
  #capa .contacto div { font-family: "JetBrains Mono", monospace; font-size: 15px; color: #e0f7ff; padding: 10px 16px; border: 1px solid rgba(34,211,238,.55); background: rgba(3,16,30,.8); box-shadow: 0 0 16px rgba(34,211,238,.2);
     clip-path: polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 10px 100%, 0 calc(100% - 10px)); }
  #capa .contacto b { color: #fbbf24; font-weight: 400; margin-right: 8px; }
  #capa .barra { width: 280px; height: 10px; border: 1px solid rgba(34,211,238,.6); position: relative; margin-top: 6px; }
  #capa .barra i { position: absolute; left: 0; top: 0; bottom: 0; background: linear-gradient(90deg, #0891b2, #67e8f9); box-shadow: 0 0 14px #22d3ee; }
  #capa .barra s { position: absolute; top: -1px; bottom: -1px; border: 1px dashed rgba(255,77,94,.8); text-decoration: none; }
  #capa .grande { font-weight: 800; font-size: 64px; letter-spacing: .02em; color: #e0f7ff;
     text-shadow: -3px 0 rgba(255,77,94,.8), 3px 0 rgba(34,211,238,.9), 0 0 24px rgba(34,211,238,.6); }
  #capa .destello { background: radial-gradient(circle at 50% 38%, rgba(207,250,254,.95), rgba(34,211,238,.25) 35%, transparent 65%); opacity: 0; }
  #capa .alerta { background: radial-gradient(ellipse at 50% 50%, transparent 45%, rgba(255,40,60,.55) 100%); opacity: 0; }
  /* Efectos de holograma en todo el video */
  #capa .rayas { background: repeating-linear-gradient(0deg, rgba(0,0,0,.22) 0 1px, transparent 1px 3px); mix-blend-mode: multiply; opacity: .55; }
  #capa .barrido { background: linear-gradient(180deg, transparent, rgba(103,232,249,.10), transparent); height: 120px; left: 0; right: 0; position: absolute; }
  #capa .vineta { background: radial-gradient(ellipse at 50% 50%, transparent 55%, rgba(0,0,0,.55) 100%); }
  #capa .esquina { position: absolute; width: 26px; height: 26px; border: 2px solid rgba(34,211,238,.75); filter: drop-shadow(0 0 6px rgba(34,211,238,.8)); }
  #capa .hud { position: absolute; font-family: "JetBrains Mono", monospace; font-size: 10px; letter-spacing: .22em; color: rgba(103,232,249,.85); }
  @media (min-width: 600px) {
    #capa .banda { padding: 80px 34px 42px; }
    #capa .banda .frase { font-size: 40px; }
    #capa .banda .detalle { font-size: 19px; }
    #capa .kicker { font-size: 14px; }
    #capa .gancho { font-size: 58px; }
    #capa .titulo { font-size: 52px; }
    #capa .sub { font-size: 20px; }
    #capa .terminal { font-size: 17px; left: 60px; }
    #capa .contacto div { font-size: 18px; }
    #capa .grande { font-size: 84px; }
    #capa .hud { font-size: 12px; }
  }
  `;
  document.head.append(css);
  const capa = document.createElement("div");
  capa.id = "capa";
  document.body.append(capa);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const entrar = (e, t, a, dist = 24) => {
    const k = eo(lin(t, a, a + .4));
    e.style.opacity = k.toFixed(3);
    e.style.transform = `translateY(${((1 - k) * dist).toFixed(1)}px)`;
  };

  // ------------------------------------------------------------------
  // 0 – 2.4 s · Arranque tipo terminal
  // ------------------------------------------------------------------
  const negro = el("div", "lleno negro"); capa.append(negro);
  const terminal = el("div", "terminal"); capa.append(terminal);
  const LINEAS = [
    ["> INICIANDO PROTOCOLO J.A.R.V.I.S.", ""],
    ["> NÚCLEO COGNITIVO ........ ", "OK"],
    ["> ESCUDO DE PRIVACIDAD .... ", "OK"],
    ["> RED NEURONAL ............ ", "EN LÍNEA"],
  ];
  const filasTerm = LINEAS.map(([a, b]) => {
    const f = el("div"); const s1 = el("span"); const s2 = el("span", "ok");
    f.append(s1, s2); terminal.append(f);
    return { a, b, s1, s2 };
  });

  // ------------------------------------------------------------------
  // 2.4 – 4.7 s · Gancho
  // ------------------------------------------------------------------
  const velo = el("div", "lleno velo"); capa.append(velo);
  const gancho = el("div", "centro");
  const g1 = el("div", "gancho"); const g2 = el("div", "gancho");
  const palabras = [
    ...["¿Y", "si", "tu", "celular"].map((p) => { const s = el("span", null, p + " "); g1.append(s); return s; }),
    ...["pensara", "con", "vos?"].map((p, i) => { const s = el("span", i === 0 ? "brilla" : null, p + (i < 2 ? " " : "")); g2.append(s); return s; }),
  ];
  gancho.append(g1, g2);
  capa.append(gancho);
  const destello = el("div", "lleno destello"); capa.append(destello);

  // ------------------------------------------------------------------
  // 4.7 – 7.6 s · Presentación
  // ------------------------------------------------------------------
  const fondoPres = el("div", "banda"); fondoPres.style.height = "270px"; capa.append(fondoPres);
  const pres = el("div", "centro");
  pres.style.top = "auto"; pres.style.bottom = "56px"; pres.style.transform = "none";
  const presK = el("div", "kicker", "TE PRESENTO A");
  const presT = el("div", "titulo", "J.A.R.V.I.S.");
  const presS = el("div", "sub", "Tu asistente personal con inteligencia artificial");
  pres.append(presK, presT, presS);
  capa.append(pres);

  // ------------------------------------------------------------------
  // Frases sobre la web real
  // ------------------------------------------------------------------
  const FRASES = [
    [7.6, 10.0, "VOZ Y TEXTO", ["Le hablás. ", ["Te entiende."]], "Desde el celu, la compu o Telegram."],
    [10.0, 12.4, "ORGANIZACIÓN", ["Ordena tu ", ["agenda"], ", tus tareas y recordatorios."], "Y te avisa a tiempo."],
    [12.4, 14.8, "MEMORIA", ["Recuerda ", ["lo que le contás."]], "Personas, proyectos, preferencias."],
    [14.8, 17.2, "DOCUMENTOS", ["Lee tus reglamentos y ", ["te cita la página."]], "Sin inventar: si no está, te lo dice."],
    [17.6, 21.0, "VOZ PROPIA", ["Te responde ", ["hablando."]], "Con su reactor y su onda de voz."],
    [21.0, 24.4, "SIEMPRE CON VOS", ["App, web y ", ["Telegram."]], "Con huella digital para lo importante."],
    [24.8, 27.0, "PRIVACIDAD", ["Tu información, ", ["blindada."]], "Antes de llegar a la IA, tus datos se cambian por códigos."],
    [27.0, 29.2, "CONTROL", ["Nada se borra ni se envía ", ["sin tu OK."]], "Ni un WhatsApp: vos confirmás cada acción."],
    [29.2, 31.0, "SEGURIDAD", ["Botón de pánico y ", ["copias cifradas."]], "Un toque y se cierran todas las sesiones."],
  ];
  function armarFrase(partes) {
    const d = el("div", "frase");
    for (const p of partes) d.append(Array.isArray(p) ? el("em", null, p[0]) : document.createTextNode(p));
    return d;
  }
  const frases = FRASES.map(([a, b, k, partes, det]) => {
    const c = el("div", "banda"); const fr = armarFrase(partes);
    c.append(el("div", "kicker", k), fr, el("div", "detalle", det));
    capa.append(c);
    return { a, b, c, fr };
  });

  // ------------------------------------------------------------------
  // 31 – 53 s · MODO DEFENSA (la visión de ciberseguridad), en canvas
  // ------------------------------------------------------------------
  const lienzo = el("canvas", "lleno"); lienzo.style.width = "100%"; lienzo.style.height = "100%";
  capa.append(lienzo);
  const g = lienzo.getContext("2d");
  const alerta = el("div", "lleno alerta"); capa.append(alerta);

  const cartel = el("div", "centro");
  const cK = el("div", "kicker rojo", "PRÓXIMAMENTE · LA VISIÓN");
  const cG = el("div", "grande", "MODO DEFENSA");
  const cS = el("div", "sub", "J.A.R.V.I.S. va a custodiar todos los proyectos de JMM.");
  cartel.append(cK, cG, cS);
  capa.append(cartel);

  const FRASES_DEF = [
    [34.6, 39.2, "VIGILANCIA 24/7", ["Va a vigilar ", ["cada sistema y app"], " que JMM desarrolla o respalda."], "Sitios, apps, bases de datos y servidores."],
    [39.2, 44.0, "DETECCIÓN DE AMENAZAS", ["Si alguien intenta vulnerarlos, ", ["lo va a detectar al instante."]], "Y a frenarlo antes de que haga daño."],
    [44.0, 49.8, "AL 100 % OPERATIVO", ["Va a orquestar ", ["agentes y subagentes"], " de ciberseguridad."], "Un equipo de IA que vigila, analiza y responde."],
  ];
  const frasesDef = FRASES_DEF.map(([a, b, k, partes, det]) => {
    const c = el("div", "banda"); const fr = armarFrase(partes);
    const kk = el("div", "kicker", k); if (a > 39 && a < 44) kk.classList.add("rojo");
    c.append(kk, fr, el("div", "detalle", det));
    capa.append(c);
    return { a, b, c, fr };
  });

  // 49.8 – 53 s · Camino al 100 %
  const camino = el("div", "centro");
  const caK = el("div", "kicker", "CAMINO AL 100 %");
  const caG = el("div", "grande"); caG.style.fontSize = "56px";
  const caB = el("div", "barra"); const caI = el("i"); const caS = el("s"); caB.append(caI, caS);
  const caD = el("div", "sub", "Hoy: Fase 4S — Solidez. Lo mejor está por venir.");
  camino.append(caK, caG, caB, caD);
  capa.append(camino);

  // ------------------------------------------------------------------
  // 53 – 60 s · Cierre
  // ------------------------------------------------------------------
  const tapa = el("div", "lleno tapa"); capa.append(tapa);
  const cierre = el("div", "centro");
  const logo = el("img", "logo"); logo.src = "img/jmm.png";
  const linea = el("div", "linea");
  const cT = el("div", "titulo", "J.A.R.V.I.S.");
  const cA = el("div", "sub", "Diseñado y programado por Maldonado Jorge Matias");
  const cE = el("div", "kicker", "JMM GESTIONES & TECNOLOGÍA");
  const cQ = el("div"); cQ.style.cssText = "font-weight:800;font-size:26px;margin-top:14px";
  cQ.textContent = "¿Querés saber más? Escribime.";
  const cont = el("div", "contacto");
  const filasCont = [];
  if (CONTACTO.whatsapp) { const d = el("div"); d.append(el("b", null, "WHATSAPP"), document.createTextNode(CONTACTO.whatsapp)); cont.append(d); filasCont.push(d); }
  if (CONTACTO.email) { const d = el("div"); d.append(el("b", null, "EMAIL"), document.createTextNode(CONTACTO.email)); cont.append(d); filasCont.push(d); }
  cierre.append(logo, linea, cT, cA, cE, cQ, cont);
  capa.append(cierre);

  // Holograma: rayas, barrido, viñeta, esquinas y HUD (encima de todo)
  const rayas = el("div", "lleno rayas"); const vineta = el("div", "lleno vineta"); const barrido = el("div", "barrido");
  capa.append(rayas, vineta, barrido);
  const esquinas = [["top", "left"], ["top", "right"], ["bottom", "left"], ["bottom", "right"]].map(([v, h]) => {
    const e = el("div", "esquina");
    e.style[v] = "10px"; e.style[h] = "10px";
    e.style[`border-${v === "top" ? "bottom" : "top"}-width`] = "0"; e.style[`border-${h === "left" ? "right" : "left"}-width`] = "0";
    capa.append(e); return e;
  });
  const hudI = el("div", "hud"); hudI.style.cssText += "left:44px;top:14px";
  const hudD = el("div", "hud"); hudD.style.cssText += "right:44px;top:14px;text-align:right";
  capa.append(hudI, hudD);

  // ------------------------------------------------------------------
  // Dibujo del MODO DEFENSA
  // ------------------------------------------------------------------
  const rgba = (c, a) => `rgba(${c},${a})`;
  const CIAN = "34,211,238", CIAN2 = "103,232,249", BLANCO = "224,247,255", ORO = "251,191,36", ROJO = "255,77,94";
  const SISTEMAS = ["GESTIÓN", "VENTAS", "STOCK", "TESORERÍA", "FLOTA", "PERSONAL", "APP", "WEB"];
  const ATACADO = 1;
  const AGENTES = [["VIGÍA", -90], ["ANALISTA", 30], ["RESPUESTA", 150]];

  function brillo(x, y, r, c, a) {
    if (a <= 0 || r <= 0) return;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, rgba(c, a)); gr.addColorStop(1, rgba(c, 0));
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  function hexagono(x, y, r, rot = 0) {
    g.beginPath();
    for (let i = 0; i < 6; i++) { const a = rot + i * Math.PI / 3; g[i ? "lineTo" : "moveTo"](x + r * Math.cos(a), y + r * Math.sin(a)); }
    g.closePath();
  }
  function textoC(s, x, y, size, c, a = 1, peso = 400) {
    g.save(); g.globalAlpha = a; g.fillStyle = rgba(c, 1); g.textAlign = "center"; g.textBaseline = "middle";
    g.font = `${peso} ${size}px "JetBrains Mono", monospace`; g.letterSpacing = "2px";
    g.shadowColor = rgba(c, .8); g.shadowBlur = 8; g.fillText(s, x, y); g.restore();
  }
  function rayo(x1, y1, x2, y2, c, a, semilla, ancho = 2) {
    const n = 9, pts = [[x1, y1]];
    const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L;
    for (let i = 1; i < n; i++) { const k = i / n, d = (ruido(semilla + i) - .5) * L * .12; pts.push([x1 + dx * k + nx * d, y1 + dy * k + ny * d]); }
    pts.push([x2, y2]);
    for (const [w, al] of [[ancho * 4, a * .25], [ancho, a]]) {
      g.strokeStyle = rgba(c, al); g.lineWidth = w; g.lineCap = "round"; g.lineJoin = "round";
      g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
    }
  }

  function dibujarDefensa(t, T) {
    const dpr = devicePixelRatio || 1;
    const W = innerWidth, H = innerHeight;
    if (lienzo.width !== Math.round(W * dpr)) { lienzo.width = Math.round(W * dpr); lienzo.height = Math.round(H * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const fondo = g.createRadialGradient(W / 2, H * .42, 0, W / 2, H * .42, Math.max(W, H) * .8);
    fondo.addColorStop(0, "#082033"); fondo.addColorStop(.5, "#030b16"); fondo.addColorStop(1, "#01040b");
    g.fillStyle = fondo; g.fillRect(0, 0, W, H);

    const CX = W / 2, CY = H * (W > 600 ? .43 : .40), R = Math.min(W, H * .62) * .36;
    const ataque = lin(t, 39.2, 40.4), detectado = lin(t, 40.4, 40.7), escudo = lin(t, 41.4, 42.2), bloqueado = lin(t, 42.6, 43.0);
    const despliegue = lin(t, 44.2, 46.2), sub = lin(t, 45.4, 48.2);
    const enAlerta = t > 40.4 && t < 42.6;

    // Grilla hexagonal tenue
    g.strokeStyle = rgba(CIAN, .06); g.lineWidth = 1;
    const paso = 34;
    for (let y = -paso, f = 0; y < H + paso; y += paso * .87, f++) {
      for (let x = (f % 2) * paso / 2 - paso; x < W + paso; x += paso) { hexagono(x, y, paso / 2 - 2, Math.PI / 6); g.stroke(); }
    }

    // Radar
    const ang = T * 1.6;
    const gr = g.createConicGradient ? g.createConicGradient(ang, CX, CY) : null;
    if (gr) {
      gr.addColorStop(0, rgba(enAlerta ? ROJO : CIAN, .22)); gr.addColorStop(.12, rgba(CIAN, 0)); gr.addColorStop(1, rgba(CIAN, 0));
      g.fillStyle = gr; g.beginPath(); g.arc(CX, CY, R * 1.25, 0, Math.PI * 2); g.fill();
    }
    for (const [rr, a, dash] of [[R * 1.25, .25, [2, 6]], [R, .18, []], [R * .55, .22, [8, 6]]]) {
      g.strokeStyle = rgba(CIAN, a); g.lineWidth = 1; g.setLineDash(dash); g.beginPath(); g.arc(CX, CY, rr, 0, Math.PI * 2); g.stroke();
    }
    g.setLineDash([]);

    // Sistemas en órbita
    const nodos = SISTEMAS.map((nombre, i) => {
      const a = -Math.PI / 2 + i * Math.PI * 2 / SISTEMAS.length + T * .05;
      return { nombre, x: CX + R * Math.cos(a), y: CY + R * Math.sin(a), a, k: eo(lin(t, 34.4 + i * .18, 34.9 + i * .18)) };
    });
    // Enlaces núcleo → sistemas, con pulsos de vigilancia
    nodos.forEach((n, i) => {
      if (n.k <= 0) return;
      const rojo = i === ATACADO && enAlerta;
      g.strokeStyle = rgba(rojo ? ROJO : CIAN, .28 * n.k); g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(CX, CY); g.lineTo(n.x, n.y); g.stroke();
      const p = ((T * .7 + i * .37) % 1);
      brillo(CX + (n.x - CX) * p, CY + (n.y - CY) * p, 7, rojo ? ROJO : CIAN2, .9 * n.k);
    });

    // Ataque: rayos rojos desde afuera hacia VENTAS
    const blanco = nodos[ATACADO];
    if (t > 39.2 && t < 43.2) {
      const origenes = [[W + 20, -20], [W + 30, H * .12], [W * .8, -30]];
      origenes.forEach(([ox, oy], j) => {
        const llegada = Math.min(1, ataque * 1.4 - j * .15);
        if (llegada <= 0) return;
        const frena = escudo > 0 ? 1 - escudo * .55 : 1; // el escudo los frena antes del nodo
        const px = ox + (blanco.x - ox) * llegada * frena, py = oy + (blanco.y - oy) * llegada * frena;
        const a = (1 - bloqueado) * (.6 + .4 * ruido(Math.floor(T * 30) + j));
        rayo(ox, oy, px, py, ROJO, a, Math.floor(T * 20) * 7 + j * 31, 2.2);
        brillo(px, py, 20, ROJO, a * .8);
      });
      textoC("ORIGEN 185.***.**.12", W * .72, H * .08 + 8, 10, ROJO, (1 - bloqueado) * eo(ataque));
    }
    // Escudo hexagonal alrededor del sistema atacado
    if (escudo > 0) {
      const a = escudo * (1 - lin(t, 44.0, 44.6));
      for (let k = 0; k < 3; k++) {
        g.strokeStyle = rgba(CIAN2, a * (.9 - k * .25)); g.lineWidth = 2.2 - k * .6;
        hexagono(blanco.x, blanco.y, 34 + k * 8 + Math.sin(T * 9 + k) * 1.5, T * .8 + k * .3); g.stroke();
      }
      brillo(blanco.x, blanco.y, 70, CIAN, .25 * a);
    }

    // Núcleo de J.A.R.V.I.S.
    const pulso = 1 + .06 * Math.sin(T * 5);
    const cNucleo = enAlerta ? ROJO : CIAN;
    brillo(CX, CY, R * .55 * pulso, cNucleo, .35);
    brillo(CX, CY, R * .28 * pulso, BLANCO, .8);
    for (let k = 0; k < 3; k++) {
      g.strokeStyle = rgba(k === 1 ? ORO : CIAN2, .7); g.lineWidth = 1.6;
      g.beginPath(); g.arc(CX, CY, R * (.2 + k * .07), T * (k % 2 ? -1.2 : 1.6) + k, T * (k % 2 ? -1.2 : 1.6) + k + Math.PI * 1.3); g.stroke();
    }
    textoC("J.A.R.V.I.S.", CX, CY + R * .42, 11, BLANCO, .9);

    // Agentes y subagentes
    if (despliegue > 0) {
      AGENTES.forEach(([nombre, grados], i) => {
        const k = eo(lin(despliegue, i * .2, .6 + i * .2));
        if (k <= 0) return;
        const a = grados * Math.PI / 180 + T * .12;
        const ax = CX + R * .62 * Math.cos(a) * k, ay = CY + R * .62 * Math.sin(a) * k;
        g.strokeStyle = rgba(ORO, .8 * k); g.lineWidth = 1.6; g.beginPath(); g.moveTo(CX, CY); g.lineTo(ax, ay); g.stroke();
        brillo(ax, ay, 26, ORO, .45 * k);
        g.fillStyle = rgba("8,20,34", .95); hexagono(ax, ay, 15, Math.PI / 6); g.fill();
        g.strokeStyle = rgba(ORO, k); g.lineWidth = 2; hexagono(ax, ay, 15, Math.PI / 6); g.stroke();
        textoC("AGENTE", ax, ay - 26, 8, ORO, k);
        textoC(nombre, ax, ay + 26, 9, ORO, k, 700);
        // Subagentes: viajan a los sistemas más cercanos
        for (let j = 0; j < 4; j++) {
          const kk = eo(lin(sub, i * .15 + j * .08, i * .15 + j * .08 + .45));
          if (kk <= 0) continue;
          const destino = nodos[(i * 3 + j * 2 + 1) % nodos.length];
          const sx = ax + (destino.x - ax) * kk * .78, sy = ay + (destino.y - ay) * kk * .78;
          g.strokeStyle = rgba(ORO, .35 * kk); g.lineWidth = 1; g.setLineDash([3, 4]);
          g.beginPath(); g.moveTo(ax, ay); g.lineTo(sx, sy); g.stroke(); g.setLineDash([]);
          g.save(); g.translate(sx, sy); g.rotate(Math.PI / 4 + T * 2);
          g.fillStyle = rgba(ORO, .95 * kk); g.fillRect(-4, -4, 8, 8); g.restore();
          brillo(sx, sy, 12, ORO, .5 * kk);
        }
      });
    }

    // Nodos de sistemas (encima de las líneas)
    nodos.forEach((n, i) => {
      if (n.k <= 0) return;
      const rojo = i === ATACADO && enAlerta;
      const protegido = sub > 0 ? lin(sub, .3, 1) : 0;
      const c = rojo ? ROJO : CIAN2;
      brillo(n.x, n.y, 30, c, (rojo ? .5 : .22) * n.k);
      g.fillStyle = rgba("4,14,26", .95 * n.k); hexagono(n.x, n.y, 19 * n.k, 0); g.fill();
      g.strokeStyle = rgba(c, .95 * n.k); g.lineWidth = rojo ? 2.6 : 1.8; hexagono(n.x, n.y, 19 * n.k, 0); g.stroke();
      if (protegido > 0) { g.strokeStyle = rgba(ORO, .8 * protegido); g.lineWidth = 1.2; hexagono(n.x, n.y, 25, T * .6); g.stroke(); }
      const fuera = n.y > CY ? 1 : -1;
      textoC(n.nombre, n.x, n.y + fuera * 34, 10, c, n.k, 700);
      textoC(rojo ? "BAJO ATAQUE" : protegido > .5 ? "PROTEGIDO" : "VIGILADO", n.x, n.y + fuera * 47, 8, rojo ? ROJO : protegido > .5 ? ORO : CIAN, .8 * n.k);
    });

    // Avisos sobre el sistema atacado
    if (detectado > 0 && t < 44.2) {
      const parpadeo = t < 42.6 ? (Math.floor(T * 6) % 2 ? 1 : .45) : 1;
      const texto = t < 41.4 ? "⚠ INTENTO DE INTRUSIÓN" : t < 42.6 ? "ESCUDO ACTIVADO" : "✓ AMENAZA BLOQUEADA";
      const c = t < 41.4 ? ROJO : t < 42.6 ? CIAN2 : ORO;
      const bx = Math.min(W - 110, Math.max(110, blanco.x)), by = blanco.y + (blanco.y > CY ? 78 : -70);
      g.save(); g.globalAlpha = eo(detectado) * parpadeo * (1 - lin(t, 43.8, 44.2));
      g.fillStyle = "rgba(4,10,20,.92)"; g.fillRect(bx - 104, by - 15, 208, 30);
      g.strokeStyle = rgba(c, 1); g.lineWidth = 1.5; g.strokeRect(bx - 104, by - 15, 208, 30);
      g.restore();
      textoC(texto, bx, by, 12, c, eo(detectado) * parpadeo * (1 - lin(t, 43.8, 44.2)), 700);
    }

    // Contadores del HUD
    const contadores = t < 44 ? `SISTEMAS VIGILADOS ${Math.round(8 * lin(t, 34.4, 36))}` : `AGENTES ${Math.round(3 * despliegue)} · SUBAGENTES ${Math.round(12 * sub)} · SISTEMAS 8`;
    textoC(contadores, W / 2, CY + R * 1.25 + 28, 10, t > 44 ? ORO : CIAN2, eo(lin(t, 34.4, 35)));
  }

  // ------------------------------------------------------------------
  // Línea de tiempo
  // ------------------------------------------------------------------
  window.__escena = (t, T = t) => {
    // t: segundo del guion (qué se muestra) · T: segundo real del video (movimiento continuo)
    const host = document.fullscreenElement || document.body;
    if (capa.parentNode !== host) host.append(capa);

    // Arranque
    negro.style.opacity = (1 - lin(t, 2.2, 2.7)).toFixed(3);
    terminal.style.opacity = (1 - lin(t, 2.1, 2.4)).toFixed(3);
    filasTerm.forEach((f, i) => {
      const a = .1 + i * .45;
      const n = Math.floor(lin(t, a, a + .32) * f.a.length);
      f.s1.textContent = f.a.slice(0, n);
      f.s2.textContent = t > a + .4 ? f.b : "";
    });

    // Gancho
    velo.style.opacity = (lin(t, 2.2, 2.4) * (1 - lin(t, 4.4, 5.0))).toFixed(3);
    gancho.style.opacity = (1 - lin(t, 4.4, 4.7)).toFixed(3);
    palabras.forEach((p, i) => {
      const k = lin(t, 2.35 + i * .17, 2.65 + i * .17);
      p.style.opacity = eo(k).toFixed(3);
      p.style.transform = `scale(${(.6 + .4 * eb(k)).toFixed(3)})`;
    });
    destello.style.opacity = (Math.max(0, 1 - Math.abs(t - 4.65) / .32) * .9).toFixed(3);

    // Presentación
    const vp = vent(t, 4.7, 7.6, .35);
    fondoPres.style.opacity = vp.toFixed(3); pres.style.opacity = vp.toFixed(3);
    entrar(presK, t, 4.75); entrar(presS, t, 5.6);
    presT.style.opacity = eo(lin(t, 4.9, 5.5)).toFixed(3);
    presT.style.letterSpacing = `${(.7 - .36 * eo(lin(t, 4.9, 6.0))).toFixed(3)}em`;

    for (const lista of [frases, frasesDef]) {
      for (const { a, b, c, fr } of lista) {
        c.style.opacity = vent(t, a, b).toFixed(3);
        const k = lin(t, a, a + .45);
        fr.style.transform = `translateY(${((1 - eb(k)) * 26).toFixed(1)}px)`;
      }
    }

    // MODO DEFENSA
    const vd = eo(lin(t, 31.0, 31.5)) * (1 - lin(t, 52.8, 53.3));
    const vc = vent(t, 31.2, 34.4, .3);
    const vca = vent(t, 49.8, 53.0, .35);
    // Detrás de los carteles grandes, la red queda en segundo plano
    lienzo.style.opacity = (vd * (1 - .72 * Math.max(vc, vca))).toFixed(3);
    if (vd > 0) dibujarDefensa(t, T);
    cartel.style.opacity = vc.toFixed(3);
    const temblor = t > 31.2 && t < 31.9 ? (ruido(Math.floor(T * 30)) - .5) * 14 : 0;
    cG.style.transform = `translateX(${temblor.toFixed(1)}px) scale(${(.85 + .15 * eb(lin(t, 31.3, 31.8))).toFixed(3)})`;
    entrar(cS, t, 32.0);
    alerta.style.opacity = (t > 40.4 && t < 42.6 ? .45 + .4 * (Math.floor(T * 6) % 2) : 0).toFixed(3);

    // Camino al 100 %
    camino.style.opacity = vca.toFixed(3);
    const pct = Math.round(90 * eo(lin(t, 50.2, 51.6)));
    caG.textContent = `${pct} %`;
    caI.style.width = `${pct}%`;
    caS.style.left = `${pct}%`; caS.style.width = `${100 - pct}%`;
    caS.style.opacity = (lin(t, 51.6, 51.9) * (Math.floor(T * 4) % 2 ? 1 : .4)).toFixed(3);
    entrar(caD, t, 51.8);

    // Cierre
    const vcie = eo(lin(t, 53.0, 53.6));
    tapa.style.opacity = vcie.toFixed(3);
    cierre.style.opacity = vcie.toFixed(3);
    cierre.style.display = vcie <= 0 ? "none" : "flex";
    logo.style.opacity = eo(lin(t, 53.3, 54.0)).toFixed(3);
    logo.style.transform = `scale(${(.9 + .1 * eo(lin(t, 53.3, 54.4))).toFixed(3)})`;
    linea.style.width = `${(eo(lin(t, 53.8, 54.6)) * 320).toFixed(0)}px`;
    cT.style.opacity = eo(lin(t, 54.0, 54.7)).toFixed(3);
    entrar(cA, t, 54.5); entrar(cE, t, 54.8);
    entrar(cQ, t, 55.4);
    filasCont.forEach((f, i) => entrar(f, t, 56.0 + i * .4));

    // Holograma
    barrido.style.top = `${((T * .35) % 1.2 * 100 - 10).toFixed(1)}%`;
    const conHud = t > 4.7 && t < 53;
    esquinas.forEach((e) => { e.style.opacity = conHud ? "1" : "0"; });
    hudI.style.opacity = hudD.style.opacity = conHud ? "1" : "0";
    const enDefensa = t > 31 && t < 53;
    const rojo = t > 40.4 && t < 42.6;
    hudI.textContent = enDefensa ? (rojo ? "JARVIS // ALERTA" : "JARVIS // MODO DEFENSA") : "JARVIS // EN LÍNEA";
    hudI.style.color = rojo ? "#ff4d5e" : "";
    const m = Math.floor(T / 60), s = Math.floor(T % 60), cs = Math.floor((T % 1) * 100);
    hudD.textContent = `${enDefensa ? "VISIÓN · AL 100 %" : "SISTEMA REAL"}  T+0${m}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
    esquinas.forEach((e) => { e.style.borderColor = rojo ? "rgba(255,77,94,.9)" : ""; });
  };
  window.__escena(0);
})();
