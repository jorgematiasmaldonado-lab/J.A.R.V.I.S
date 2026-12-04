// =====================================================================
// J.A.R.V.I.S. · Reel "Así piensa Jarvis": capa de textos del video
// Autor: Maldonado Jorge Matias
//
// Se inyecta sobre la web REAL de Jarvis (con datos de demostración) y
// window.__escena(t) muestra los textos del instante t (segundos).
// Todo el texto se arma con textContent.
// =====================================================================
(() => {
  const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const lin = (t, a, b) => cl((t - a) / (b - a));
  const eo = (x) => 1 - Math.pow(1 - x, 3);
  /** 0 → 1 → 0 entre a y b, con entrada y salida suaves de f segundos. */
  const vent = (t, a, b, f = .45) => Math.min(eo(lin(t, a, a + f)), 1 - lin(t, b - f, b));

  const css = document.createElement("style");
  css.textContent = `
  #capa { position: fixed; inset: 0; z-index: 99999; pointer-events: none; font-family: "JetBrains Mono", ui-monospace, "DejaVu Sans Mono", monospace; color: #cffafe; }
  #capa .tapa { position: absolute; inset: 0; background: radial-gradient(ellipse at 50% 42%, #0b2a3f 0%, #030b16 55%, #01040b 100%); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; text-align: center; }
  #capa .titulo { font-size: 40px; letter-spacing: .38em; padding-left: .38em; color: #e0f7ff; text-shadow: 0 0 14px rgba(34,211,238,.9), 0 0 36px rgba(14,165,233,.6); }
  #capa .sub { font-size: 13px; letter-spacing: .32em; color: #67e8f9; }
  #capa .chico { font-size: 11px; letter-spacing: .18em; color: #0e7490; }
  #capa .logo { width: 190px; filter: drop-shadow(0 0 12px rgba(34,211,238,.35)); }
  #capa .linea { height: 1px; width: 0; background: linear-gradient(90deg, transparent, #22d3ee, transparent); }
  #capa .leyenda { position: absolute; left: 0; right: 0; bottom: 0; height: 150px; padding: 44px 20px 0; background: linear-gradient(180deg, rgba(1,4,11,0) 0%, rgba(1,4,11,.95) 30%, #01040b 100%); }
  #capa .leyenda .n { font-size: 11px; letter-spacing: .3em; color: #fbbf24; }
  #capa .leyenda .t { font-size: 17px; line-height: 1.35; color: #e0f7ff; margin-top: 6px; text-shadow: 0 0 10px rgba(34,211,238,.45); }
  #capa .leyenda .d { font-size: 12px; line-height: 1.4; color: #67e8f9; margin-top: 4px; }
  #capa .panel { position: absolute; left: 14px; right: 14px; bottom: 14px; padding: 18px 18px 14px; border: 1px solid rgba(34,211,238,.55); border-radius: 4px;
     background: linear-gradient(180deg, rgba(3,16,30,.94), rgba(1,6,14,.97)); box-shadow: 0 0 28px rgba(34,211,238,.18), inset 0 0 24px rgba(34,211,238,.08);
     clip-path: polygon(0 0, calc(100% - 18px) 0, 100% 18px, 100% 100%, 18px 100%, 0 calc(100% - 18px)); }
  #capa .panel h2 { margin: 0; font-size: 12px; letter-spacing: .34em; color: #fbbf24; font-weight: 400; }
  #capa .panel h3 { margin: 6px 0 12px; font-size: 20px; letter-spacing: .06em; color: #e0f7ff; font-weight: 400; text-shadow: 0 0 10px rgba(34,211,238,.6); }
  #capa .item { display: flex; gap: 10px; margin: 0 0 10px; font-size: 13.5px; line-height: 1.38; color: #cffafe; }
  #capa .item b { color: #22d3ee; font-weight: 400; flex: none; width: 16px; }
  #capa .item span em { color: #67e8f9; font-style: normal; }
  #capa .barra { height: 8px; border: 1px solid rgba(34,211,238,.6); margin: 4px 0 14px; position: relative; }
  #capa .barra i { position: absolute; left: 0; top: 0; bottom: 0; background: linear-gradient(90deg, #0891b2, #67e8f9); box-shadow: 0 0 12px #22d3ee; }
  #capa .dos { display: flex; gap: 14px; }
  #capa .dos > div { flex: 1; }
  #capa .rojo { color: #ff4d5e !important; }
  `;
  document.head.append(css);

  const capa = document.createElement("div");
  capa.id = "capa";
  document.body.append(capa);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };

  // ---------------- Apertura ----------------
  const intro = el("div", "tapa");
  const logoI = el("img", "logo"); logoI.src = "img/jmm.png";
  const linI = el("div", "linea");
  const titI = el("div", "titulo", "J.A.R.V.I.S.");
  const subI = el("div", "sub", "ASÍ PIENSA SU ASISTENTE");
  const chI = el("div", "chico", "INTELIGENCIA ARTIFICIAL PERSONAL");
  intro.append(logoI, linI, titI, subI, chI);
  capa.append(intro);

  // ---------------- Leyendas (parte de abajo) ----------------
  const LEYENDAS = [
    [5.0, 9.6, "01 · ENTRADA", "Una pregunta llega desde el celular", "Solo el dueño entra: verificación en dos pasos."],
    [9.6, 14.0, "02 · ESCUDO DE PRIVACIDAD", "Gemini nunca ve nombres ni datos", "Se cambian por códigos y se revelan solo en su servidor."],
    [14.0, 18.6, "03 · RAZONAMIENTO", "Memoria, herramientas y servicios reales", "Clima, agenda, recordatorios, documentos y noticias."],
    [18.6, 22.6, "04 · SINAPSIS", "Cuanto más piensa, más rayos se encienden", "Cada línea es una consulta real recorriendo el sistema."],
  ];
  const leyendas = LEYENDAS.map(([a, b, n, t, d]) => {
    const c = el("div", "leyenda");
    c.append(el("div", "n", n), el("div", "t", t), el("div", "d", d));
    capa.append(c);
    return { a, b, c };
  });

  // ---------------- Paneles ----------------
  function panel(etiqueta, titulo, items, extra) {
    const p = el("div", "panel");
    p.append(el("h2", null, etiqueta), el("h3", null, titulo));
    if (extra) p.append(extra);
    const filas = items.map(([marca, texto, resalto]) => {
      const f = el("div", "item");
      const s = el("span", null, texto);
      if (resalto) { s.textContent = ""; s.append(el("em", null, resalto), document.createTextNode(" " + texto)); }
      f.append(el("b", null, marca), s);
      p.append(f);
      return f;
    });
    capa.append(p);
    return { p, filas };
  }

  const backend = panel("BACKEND", "El cerebro en la nube", [
    ["▸", "base de datos con seguridad por fila: cada dato es solo del dueño.", "Supabase:"],
    ["▸", "chat, acciones, reloj, Telegram y Google.", "5 funciones en el servidor:"],
    ["▸", "razona con códigos, nunca con datos personales.", "Gemini:"],
    ["▸", "recuerda lo importante y lo busca por significado.", "Memoria vectorial:"],
    ["▸", "recordatorios, resumen matutino y vigilancia diaria.", "Reloj automático:"],
    ["▸", "copia semanal cifrada con una llave que solo tiene el dueño.", "Respaldo:"],
  ]);

  const frontend = panel("FRONTEND", "Lo que usted ve y escucha", [
    ["▸", "web instalable, liviana y sin compilación.", "PWA:"],
    ["▸", "voz nativa, huella digital y avisos.", "App Android:"],
    ["▸", "le habla mientras responde, con su onda de voz.", "Reactor:"],
    ["▸", "WhatsApp, borrar o enviar: siempre con su confirmación.", "Acciones sensibles:"],
    ["▸", "si una prueba automática falla, no se publica nada.", "Calidad:"],
  ]);

  const barra = el("div", "barra"); const relleno = el("i"); barra.append(relleno);
  const avance = panel("EN LO QUE VENIMOS AVANZANDO", "90 % · Fase 4S — Solidez", [
    ["✓", "Botón de pánico: cierra todo en un segundo."],
    ["✓", "Vigilancia diaria y copias cifradas."],
    ["✓", "Nuevo Cerebro con sinapsis y onda de voz."],
    ["◆", "Decir \"Jarvis\" con el celular en el bolsillo."],
    ["◆", "Contactos del teléfono y llamadas por voz."],
    ["◆", "Modo sin conexión."],
  ], barra);
  avance.filas.slice(3).forEach((f) => { f.querySelector("b").classList.add("rojo"); });
  const proximo = el("div", "item"); proximo.style.cssText = "margin:2px 0 8px;font-size:11px;letter-spacing:.3em;color:#ff4d5e";
  proximo.textContent = "PRÓXIMAMENTE";
  avance.p.insertBefore(proximo, avance.filas[3]);

  // ---------------- Cierre ----------------
  const outro = el("div", "tapa");
  const logoO = el("img", "logo"); logoO.src = "img/jmm.png"; logoO.style.width = "230px";
  const linO = el("div", "linea");
  const titO = el("div", "titulo", "J.A.R.V.I.S.");
  const subO = el("div", "sub", "SU ASISTENTE PERSONAL");
  const autor = el("div", "chico", "DESARROLLADO POR MALDONADO JORGE MATIAS");
  autor.style.color = "#67e8f9";
  const emp = el("div", "chico", "JMM GESTIONES & TECNOLOGÍA");
  outro.append(logoO, linO, titO, subO, autor, emp);
  capa.append(outro);

  /** Muestra un panel: entra deslizando y sus filas aparecen una por una. */
  function mostrarPanel(x, t, a, b) {
    const v = vent(t, a, b, .5);
    x.p.style.opacity = v.toFixed(3);
    x.p.style.transform = `translateY(${((1 - eo(lin(t, a, a + .6))) * 40).toFixed(1)}px)`;
    x.filas.forEach((f, i) => {
      const k = eo(lin(t, a + .5 + i * .45, a + .9 + i * .45));
      f.style.opacity = k.toFixed(3);
      f.style.transform = `translateX(${((1 - k) * -16).toFixed(1)}px)`;
    });
  }

  window.__escena = (t) => {
    // En pantalla completa solo se dibuja ese panel: la capa va adentro
    const host = document.fullscreenElement || document.body;
    if (capa.parentNode !== host) host.append(capa);
    // Apertura (0 – 4.6 s)
    const vi = 1 - lin(t, 4.0, 4.7);
    intro.style.opacity = vi.toFixed(3);
    intro.style.display = vi <= 0 ? "none" : "flex";
    logoI.style.opacity = eo(lin(t, .2, 1.1)).toFixed(3);
    logoI.style.transform = `scale(${(.9 + .1 * eo(lin(t, .2, 1.4))).toFixed(3)})`;
    linI.style.width = `${(eo(lin(t, .9, 1.8)) * 320).toFixed(0)}px`;
    titI.style.opacity = eo(lin(t, 1.2, 2.0)).toFixed(3);
    titI.style.letterSpacing = `${(.7 - .32 * eo(lin(t, 1.2, 2.6))).toFixed(3)}em`;
    subI.style.opacity = eo(lin(t, 2.0, 2.7)).toFixed(3);
    chI.style.opacity = eo(lin(t, 2.5, 3.2)).toFixed(3);

    for (const { a, b, c } of leyendas) {
      const v = vent(t, a, b);
      c.style.opacity = v.toFixed(3);
      c.style.transform = `translateY(${((1 - eo(lin(t, a, a + .5))) * 18).toFixed(1)}px)`;
    }
    mostrarPanel(backend, t, 22.6, 34.4);
    mostrarPanel(frontend, t, 35.4, 46.6);
    mostrarPanel(avance, t, 47.6, 58.0);
    relleno.style.width = `${(eo(lin(t, 48.2, 50.2)) * 90).toFixed(1)}%`;

    // Cierre (58 – 64 s)
    const vo = eo(lin(t, 58.0, 58.7));
    outro.style.opacity = vo.toFixed(3);
    outro.style.display = vo <= 0 ? "none" : "flex";
    logoO.style.opacity = eo(lin(t, 58.4, 59.3)).toFixed(3);
    linO.style.width = `${(eo(lin(t, 59.0, 59.9)) * 340).toFixed(0)}px`;
    titO.style.opacity = eo(lin(t, 59.2, 60.0)).toFixed(3);
    subO.style.opacity = eo(lin(t, 59.8, 60.5)).toFixed(3);
    autor.style.opacity = eo(lin(t, 60.4, 61.1)).toFixed(3);
    emp.style.opacity = eo(lin(t, 60.8, 61.5)).toFixed(3);
  };
  window.__escena(0);
})();
