// =====================================================================
// J.A.R.V.I.S. · Planeta holográfico (Fase 9A)
// Autor: Maldonado Jorge Matias
//
// Una Tierra en puntos de luz, estilo holograma, hecha con three.js.
// Aparece en dos lugares:
//   · Chat: de fondo, detrás del contenido, con un texto del estado.
//   · Guardián: en el núcleo del radar (guardian.js la dibuja en su canvas).
// Se pone ROJA cuando el Guardián tiene una alerta (la misma cuenta que el
// chip «ALERTAS»), con arcos que llegan hacia Córdoba. Los arcos son
// decorativos; el nombre de la app con problemas es real.
//
// Cuidados:
//   · three.js se carga recién después de entrar (nunca en el login ni en
//     la vista con el celular bloqueado) y desde la propia app.
//   · Sin WebGL no hay planeta y la app queda igual que antes.
//   · Batería: se pausa con la app en segundo plano o en otra pestaña,
//     a lo sumo 30 cuadros por segundo, la mitad de puntos en celulares y
//     una imagen fija con «reducir movimiento».
//   · Los nombres se muestran con textContent, nunca como HTML.
// =====================================================================

const RUTA_THREE = "../vendor/three-0.187.0/three.module.js";
const RUTA_MAPA = "img/planeta-mapa.png";
const CBA = [-31.4, -64.2]; // Córdoba
const CUADRO_MIN = 1000 / 30; // tope de 30 cuadros por segundo

const reducido = matchMedia("(prefers-reduced-motion: reduce)").matches;
const celular = () => matchMedia("(max-width: 767px)").matches;
const reloj = () => performance.now() / 1000;

let THREE = null, mapa = null, cargando = null;
let chat = null;                 // planeta de fondo del Chat
let nucleoG = null;              // planeta del núcleo del Guardián
let chatVisible = false;         // la pestaña Chat está a la vista
let objetivo = 0, valor = 0;     // alerta: hacia dónde va y dónde está (0 a 1)
let rafId = 0, ultimoCuadro = 0, ultimoT = reloj();
const nubes = new Map();         // puntos de los continentes, por cantidad

/** El equipo puede dibujar en 3D. Sin esto no hay planeta. */
function hayWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/** Carga three.js y el mapa una sola vez. Falla en silencio: sin planeta, la app sigue igual. */
function cargarMotor() {
  cargando ??= (async () => {
    if (!hayWebGL()) throw new Error("sin WebGL");
    THREE = await import(RUTA_THREE);
    const img = new Image();
    img.src = RUTA_MAPA;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width; c.height = img.height;
    const x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(img, 0, 0);
    mapa = { d: x.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
  })();
  return cargando;
}

/** Canal del mapa en una latitud/longitud: 0 = tierra firme, 1 = luces de ciudades. */
function delMapa(canal, lat, lon) {
  const x = Math.floor((lon + 180) / 360 * (mapa.w - 1)), y = Math.floor((90 - lat) / 180 * (mapa.h - 1));
  return mapa.d[(y * mapa.w + x) * 4 + canal] / 255;
}

/** Puntos repartidos parejo sobre la esfera (espiral de Fibonacci), solo sobre tierra firme. */
function nubeDePuntos(n) {
  if (nubes.has(n)) return nubes.get(n);
  const pos = [], br = [], oro = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2, r = Math.sqrt(1 - y * y), t = oro * i;
    const px = Math.cos(t) * r, pz = Math.sin(t) * r;
    const lat = Math.asin(y) * 180 / Math.PI, lon = ((Math.atan2(pz, -px) * 180 / Math.PI) - 180 + 540) % 360 - 180;
    if (delMapa(0, lat, lon) > .5) { pos.push(px, y, pz); br.push(Math.min(1, delMapa(1, lat, lon) * 1.6)); }
  }
  const nube = { pos: new Float32Array(pos), br: new Float32Array(br) };
  nubes.set(n, nube);
  return nube;
}

/**
 * Crea un planeta en un lienzo propio.
 *   o = { tam, puntos, dist, incl, anillos, ganancia, preservar }
 * Devuelve { lienzo, dibujar(t, alerta), tamano(px), liberar() }.
 */
function crearPlaneta(o) {
  const T = THREE, DPR = Math.min(devicePixelRatio || 1, 2);
  let TAM = o.tam;
  const lienzo = document.createElement("canvas");
  const rend = new T.WebGLRenderer({ canvas: lienzo, antialias: true, alpha: false, preserveDrawingBuffer: !!o.preservar, powerPreference: "low-power" });
  rend.setPixelRatio(DPR); rend.setSize(TAM, TAM, false); rend.setClearColor(0x000000, 1);
  const escena = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, .1, 100);
  cam.position.set(0, 0, o.dist ?? 6.2);
  const globo = new T.Group(); escena.add(globo);
  const CIAN = new T.Color("#22d3ee"), CIAN2 = new T.Color("#a5f3fc"), ROJO = new T.Color("#f87171"), ROJO2 = new T.Color("#fecaca");
  const C = CIAN.clone(), C2 = CIAN2.clone(), G = o.ganancia ?? 1;
  const U = { c: { value: C }, c2: { value: C2 }, uT: { value: 0 } };
  const escala = (base) => base * TAM * DPR / 800;
  const tamanos = []; // materiales de puntos cuyo tamaño depende del lienzo
  const v3 = (lat, lon, r = 1) => {
    const f = T.MathUtils.degToRad(90 - lat), t = T.MathUtils.degToRad(lon + 180);
    return new T.Vector3(-r * Math.sin(f) * Math.cos(t), r * Math.cos(f), r * Math.sin(f) * Math.sin(t));
  };
  const aditivo = { transparent: true, depthWrite: false, blending: T.AdditiveBlending };
  const matPuntos = (base) => {
    const m = new T.ShaderMaterial({
      ...aditivo, uniforms: { c: U.c, c2: U.c2, tam: { value: escala(base) } },
      vertexShader: `attribute float brillo; varying float vF; varying float vB; uniform float tam;
        void main(){ vec3 n = normalize(normalMatrix*normalize(position)); vF = n.z; vB = brillo; gl_PointSize = tam*(1.+vB*.8); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform vec3 c; uniform vec3 c2; varying float vF; varying float vB;
        void main(){ float a = vF>0. ? .35+.65*vF : .07; vec2 p = gl_PointCoord-.5; if(length(p)>.5) discard; gl_FragColor = vec4(mix(c,c2,vB)*a*(1.-length(p)*1.4), 1.); }`,
    });
    tamanos.push([m, base]);
    return m;
  };
  const matLinea = (op) => new T.ShaderMaterial({
    ...aditivo, uniforms: { c: U.c, op: { value: op } },
    vertexShader: `varying float vF; void main(){ vec3 n = normalize(normalMatrix*normalize(position)); vF=n.z; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform vec3 c; uniform float op; varying float vF; void main(){ gl_FragColor = vec4(c*op*(vF>0. ? .4+.6*vF : .15), 1.); }`,
  });
  const punto = (p, base) => {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute([p.x, p.y, p.z], 3));
    g.setAttribute("brillo", new T.Float32BufferAttribute([1], 1));
    return new T.Points(g, matPuntos(base));
  };

  // Continentes en puntos (más brillantes donde hay ciudades)
  {
    const nube = nubeDePuntos(o.puntos), g = new T.BufferGeometry();
    g.setAttribute("position", new T.BufferAttribute(nube.pos, 3));
    g.setAttribute("brillo", new T.BufferAttribute(nube.br, 1));
    globo.add(new T.Points(g, matPuntos(2.2 * Math.sqrt(70000 / o.puntos) ** .5)));
  }
  // Grilla de meridianos y paralelos cada 15°
  {
    const pos = [];
    for (let lat = -75; lat <= 75; lat += 15) for (let lon = -180; lon < 180; lon += 2) { const a = v3(lat, lon, 1.002), b = v3(lat, lon + 2, 1.002); pos.push(a.x, a.y, a.z, b.x, b.y, b.z); }
    for (let lon = -180; lon < 180; lon += 15) for (let lat = -88; lat < 88; lat += 2) { const a = v3(lat, lon, 1.002), b = v3(lat + 2, lon, 1.002); pos.push(a.x, a.y, a.z, b.x, b.y, b.z); }
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    globo.add(new T.LineSegments(g, matLinea(.16)));
  }
  // Atmósfera: borde que brilla y un halo suave por detrás
  const vAtm = `varying vec3 n; varying vec3 v; void main(){ n=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.); v=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`;
  escena.add(new T.Mesh(new T.SphereGeometry(1, 64, 64), new T.ShaderMaterial({
    ...aditivo, uniforms: { c: U.c }, vertexShader: vAtm,
    fragmentShader: `uniform vec3 c; varying vec3 n; varying vec3 v; void main(){ float f=pow(1.-max(dot(n,v),0.),3.); gl_FragColor=vec4(c*(f*.8+.015),1.); }`,
  })));
  escena.add(new T.Mesh(new T.SphereGeometry(1.12, 64, 64), new T.ShaderMaterial({
    ...aditivo, side: T.BackSide, uniforms: { c: U.c }, vertexShader: vAtm,
    fragmentShader: `uniform vec3 c; varying vec3 n; varying vec3 v; void main(){ float a=abs(dot(n,v)); float f=smoothstep(0.,.45,a)*(1.-smoothstep(.42,.55,a)); gl_FragColor=vec4(c*f*f*.45,1.); }`,
  })));
  // Arcos con pulsos que viajan (desde Córdoba en calma; hacia Córdoba en alerta)
  function arcos(destinos, haciaCba) {
    const grupo = new T.Group(), op = { value: 1 };
    destinos.forEach((d, j) => {
      const a = v3(...CBA, 1.005), b = v3(...d, 1.005), m = a.clone().add(b).normalize().multiplyScalar(1 + a.distanceTo(b) * .35);
      const pts = new T.QuadraticBezierCurve3(a, m, b).getPoints(80), g = new T.BufferGeometry().setFromPoints(pts);
      g.setAttribute("k", new T.Float32BufferAttribute(pts.map((_, i) => haciaCba ? 1 - i / 80 : i / 80), 1));
      grupo.add(new T.Line(g, new T.ShaderMaterial({
        ...aditivo, uniforms: { c: U.c2, uT: U.uT, op, fase: { value: j * .37 } },
        vertexShader: `attribute float k; varying float vk; varying float vF; void main(){ vk=k; vec3 n=normalize(normalMatrix*normalize(position)); vF=n.z; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
        fragmentShader: `uniform vec3 c; uniform float uT; uniform float op; uniform float fase; varying float vk; varying float vF;
          void main(){ float p=fract(uT*.45+fase); float pulso=exp(-pow((vk-p)*14.,2.)); float a=(vF>-.2?1.:.15)*(.22+1.6*pulso); gl_FragColor=vec4(c*a*op,1.); }`,
      })));
      grupo.add(punto(v3(...d, 1.005), 7));
    });
    globo.add(grupo);
    return { grupo, op };
  }
  const normales = arcos([[-34.6, -58.4], [-23.5, -46.6], [40.4, -3.7], [25.8, -80.2], [-33.4, -70.6], [19.4, -99.1]], false);
  const ataques = arcos([[55.7, 37.6], [39.9, 116.4], [52.5, 13.4], [1.3, 103.8]], true);
  // Córdoba: un punto con anillos que laten
  const cba = v3(...CBA, 1.005);
  globo.add(punto(cba, 14));
  const ondas = [0, 1].map(() => {
    const pts = [];
    for (let a = 0; a <= 64; a++) { const t = a / 64 * Math.PI * 2; pts.push(new T.Vector3(Math.cos(t), Math.sin(t), 0)); }
    const l = new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: C2.clone(), ...aditivo }));
    l.position.copy(cba); l.lookAt(cba.clone().multiplyScalar(2)); globo.add(l);
    return l;
  });
  // Anillos orbitales y un satélite (solo en el planeta del Chat)
  const orbitales = [];
  const anillo = (r, ix, iz, op, guion) => {
    const pts = [];
    for (let a = 0; a <= 360; a += .5) { if (guion && Math.floor(a / guion) % 2) continue; const t = a * Math.PI / 180; pts.push(Math.cos(t) * r, 0, Math.sin(t) * r); }
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pts, 3));
    const m = guion
      ? new T.PointsMaterial({ color: C.clone(), size: 1.6 * DPR, sizeAttenuation: false, opacity: op, ...aditivo })
      : new T.LineBasicMaterial({ color: C.clone(), opacity: op, ...aditivo });
    const l = new (guion ? T.Points : T.Line)(g, m);
    l.rotation.set(ix * Math.PI / 180, 0, iz * Math.PI / 180); escena.add(l); orbitales.push(l);
    return l;
  };
  let a2 = null, sat = null;
  if (o.anillos) {
    anillo(1.32, 74, -14, .55, 0); a2 = anillo(1.42, 74, -14, .5, 3); anillo(1.6, 64, 22, .22, 0);
    sat = new T.Mesh(new T.SphereGeometry(.016, 12, 12), new T.MeshBasicMaterial({ color: C2.clone() }));
    escena.add(sat);
  }
  const INCL = T.MathUtils.degToRad(o.incl ?? -34), LON0 = CBA[1], giro = new T.Euler(74 * Math.PI / 180, 0, -14 * Math.PI / 180);

  return {
    lienzo,
    tamano(px) {
      if (Math.abs(px - TAM) < 1) return;
      TAM = px; rend.setSize(TAM, TAM, false);
      for (const [m, base] of tamanos) m.uniforms.tam.value = escala(base);
    },
    dibujar(t, alerta) {
      const k = T.MathUtils.smoothstep(alerta, 0, 1);
      C.copy(CIAN).lerp(ROJO, k).multiplyScalar(G); C2.copy(CIAN2).lerp(ROJO2, k).multiplyScalar(G);
      U.uT.value = t;
      globo.rotation.set(INCL, T.MathUtils.degToRad(-90 - LON0 + 32 - t * 2.6), 0);
      normales.op.value = 1 - k; normales.grupo.visible = k < .99;
      ataques.op.value = k; ataques.grupo.visible = k > .01;
      ondas.forEach((l, i) => { const f = ((t * (.7 + k * .9)) + i * .5) % 1; l.scale.setScalar(.02 + f * .07); l.material.color.copy(C2).multiplyScalar(1 - f); });
      for (const l of orbitales) l.material.color.copy(C);
      if (a2) a2.rotation.y = t * .12;
      if (sat) {
        const ang = .6 + t * .35;
        sat.material.color.copy(C2);
        sat.position.set(Math.cos(ang) * 1.32, 0, Math.sin(ang) * 1.32).applyEuler(giro);
      }
      rend.render(escena, cam);
    },
    liberar() {
      escena.traverse((x) => { x.geometry?.dispose(); x.material?.dispose(); });
      rend.dispose();
      rend.forceContextLoss?.();
      lienzo.remove();
    },
  };
}

// =====================================================================
// Planeta del Chat
// =====================================================================

/** Arma el planeta de fondo del Chat. Se llama al entrar a la app. */
export async function iniciar() {
  try {
    await cargarMotor();
  } catch {
    document.documentElement.dataset.planeta = "no";
    return; // sin WebGL o sin el archivo: la app sigue igual que antes
  }
  if (chat) return actualizarVista();
  const caja = document.createElement("div");
  caja.id = "planeta";
  caja.setAttribute("aria-hidden", "true");
  caja.hidden = true;
  let planeta;
  try {
    planeta = crearPlaneta({ tam: tamanoChat(), puntos: celular() ? 35000 : 70000, dist: 6.2, incl: -34, anillos: true });
  } catch {
    document.documentElement.dataset.planeta = "no";
    return;
  }
  planeta.lienzo.className = "planeta-lienzo";
  const hud = document.createElement("div");
  hud.className = "planeta-hud";
  const linea1 = document.createElement("div"), linea2 = document.createElement("div");
  linea2.textContent = "CÓRDOBA · 31°25′S 64°11′O";
  hud.append(linea1, linea2);
  caja.append(planeta.lienzo, hud);
  document.body.append(caja);
  // Si el equipo pierde el 3D (p. ej. por falta de memoria), se saca el planeta sin romper nada
  planeta.lienzo.addEventListener("webglcontextlost", () => { caja.remove(); chat = null; document.documentElement.dataset.planeta = "no"; });
  chat = { caja, planeta, linea1 };
  document.documentElement.dataset.planeta = "si";
  caja.dataset.alerta = objetivo ? "1" : "0";
  if (ultimoResumen) actualizar(ultimoResumen);
  actualizarVista();
}

/** Tamaño del planeta del Chat en píxeles de pantalla. */
function tamanoChat() {
  return celular() ? 560 : Math.round(Math.min(820, Math.max(520, innerWidth * .57)));
}

/** La pestaña Chat se muestra u oculta (lo llama mostrarPanel). */
export function mostrar(si) {
  chatVisible = si;
  actualizarVista();
}

/** Al salir de la app (login, cierre de sesión): se oculta y se frena. */
export function detener() {
  chatVisible = false;
  actualizarVista();
}

/** El planeta del Chat se está viendo ahora mismo. */
function seVe() {
  const app = document.getElementById("vistaApp"), bloqueo = document.getElementById("vistaBloqueo");
  return !!chat && chatVisible && !!app && !app.hidden && !(bloqueo && !bloqueo.hidden);
}

function actualizarVista() {
  if (!chat) return;
  const ve = seVe();
  chat.caja.hidden = !ve;
  const activo = ve && !document.hidden;
  chat.caja.dataset.estado = !activo ? "pausado" : reducido ? "estatico" : "activo";
  cancelAnimationFrame(rafId);
  if (!activo) return;
  if (reducido) { valor = objetivo; chat.planeta.dibujar(0, valor); return; }
  ultimoT = reloj();
  rafId = requestAnimationFrame(bucle);
}

function bucle(ahora) {
  if (!seVe() || document.hidden) return actualizarVista();
  rafId = requestAnimationFrame(bucle);
  if (ahora - ultimoCuadro < CUADRO_MIN - 2) return;
  ultimoCuadro = ahora;
  avanzarAlerta();
  chat.planeta.dibujar(reloj(), valor);
}

/** Cambio suave de color (1 segundo) entre calma y alerta. */
function avanzarAlerta() {
  const t = reloj(), dt = Math.min(.25, t - ultimoT);
  ultimoT = t;
  if (reducido) { valor = objetivo; return; }
  valor += Math.sign(objetivo - valor) * Math.min(Math.abs(objetivo - valor), dt);
}

document.addEventListener("visibilitychange", actualizarVista);
addEventListener("resize", () => { chat?.planeta.tamano(tamanoChat()); if (chat && reducido) actualizarVista(); });

// =====================================================================
// Estado del Guardián
// =====================================================================
let ultimoResumen = null;

/**
 * Recibe el resumen del Guardián: { sistemas, enLinea, alerta, app }.
 * alerta = hay algo en rojo (apps, código, bases o sensores).
 */
export function actualizar(resumen) {
  if (!resumen) return;
  ultimoResumen = resumen;
  objetivo = resumen.alerta ? 1 : 0;
  if (!chat) return;
  chat.caja.dataset.alerta = resumen.alerta ? "1" : "0";
  chat.caja.classList.toggle("alerta", !!resumen.alerta);
  const n = resumen.sistemas;
  chat.linea1.textContent = resumen.alerta
    ? `⚠ ALERTA · ${String(resumen.app ?? "GUARDIÁN").toUpperCase()}`
    : `${n} ${n === 1 ? "SISTEMA" : "SISTEMAS"} · ${resumen.enLinea} EN LÍNEA`;
  if (reducido) actualizarVista();
}

/** El planeta está funcionando (hay WebGL y ya cargó). */
export function activo() {
  return !!chat;
}

// =====================================================================
// Núcleo del Guardián
// =====================================================================
let ultimoNucleo = 0, cargaNucleo = false;

/**
 * Dibuja el planeta en el núcleo del radar del Guardián.
 *   g: contexto 2D del Guardián · (x, y): centro · r: radio en píxeles CSS
 * Devuelve true si lo dibujó (si no, el Guardián dibuja su núcleo de siempre).
 */
export function dibujarNucleo(g, x, y, r) {
  if (!nucleoG) {
    if (!cargaNucleo) {
      cargaNucleo = true;
      cargarMotor().then(() => {
        nucleoG = crearPlaneta({ tam: Math.round(r * 2.15), puntos: 35000, dist: 4.0, incl: -30, anillos: false, ganancia: 1.4, preservar: true });
        nucleoG.lienzo.addEventListener("webglcontextlost", () => { nucleoG = null; });
      }).catch(() => { /* sin planeta: el Guardián queda como antes */ });
    }
    return false;
  }
  const tam = r * 2.15, ahora = performance.now();
  nucleoG.tamano(Math.round(tam));
  // A lo sumo 30 cuadros por segundo; entre cuadro y cuadro se reutiliza la última imagen
  if (ahora - ultimoNucleo >= CUADRO_MIN - 2 || reducido) {
    ultimoNucleo = ahora;
    avanzarAlerta();
    nucleoG.dibujar(reducido ? 0 : reloj(), valor);
  }
  g.save();
  g.beginPath(); g.arc(x, y, r * .98, 0, Math.PI * 2); g.clip();
  g.fillStyle = "rgba(2,6,23,.94)"; g.fill();
  g.globalCompositeOperation = "lighter";
  g.drawImage(nucleoG.lienzo, x - tam / 2, y - tam / 2, tam, tam);
  g.restore();
  return true;
}
