// PROTOTIPO (no se usa en la app) · Planeta holográfico con three.js, usado para las maquetas y videos · Autor: Maldonado Jorge Matias
// Necesita junto a este archivo: three.module.js y three.core.js (three.js 0.187.0) y tex/ con earth_specular_2048.jpg y earth_lights_2048.png
// (texturas de los ejemplos oficiales de three.js). Uso: const g = __crearGlobo({ padre, tam, estilo, dist, incl, anillos }); g.dibujar(segundos, alerta0a1);
import * as THREE from './three.module.js';
const base = new URL('.', import.meta.url).href;
async function imagen(src) { const i = new Image(); i.src = src; await i.decode(); const cv = document.createElement('canvas'); cv.width = i.width; cv.height = i.height;
  const x = cv.getContext('2d'); x.drawImage(i, 0, 0); return { d: x.getImageData(0, 0, i.width, i.height).data, w: i.width, h: i.height }; }
const mar = await imagen(base + 'tex/earth_specular_2048.jpg'), luz = await imagen(base + 'tex/earth_lights_2048.png');
// Crea un planeta en un lienzo propio. o = { padre, estilo, tam, dist, incl, anillos }
function crear(o) {
const TAM = o.tam, DPR = 2;
const lienzo = document.createElement('canvas');
Object.assign(lienzo.style, { width: TAM + 'px', height: TAM + 'px', pointerEvents: 'none' }, o.estilo || {});
(o.padre || document.body).appendChild(lienzo);
const rend = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true, preserveDrawingBuffer: true });
rend.setPixelRatio(DPR); rend.setSize(TAM, TAM, false); rend.setClearColor(0x000000, 1);
const escena = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, .1, 100); cam.position.set(0, 0, o.dist || 6.2);
const globo = new THREE.Group(); escena.add(globo);
const CIAN = new THREE.Color('#22d3ee'), CIAN2 = new THREE.Color('#a5f3fc'), ROJO = new THREE.Color('#f87171'), ROJO2 = new THREE.Color('#fecaca');
const C = CIAN.clone(), C2 = CIAN2.clone();
const U = { c: { value: C }, c2: { value: C2 }, uT: { value: 0 } };
const v3 = (lat, lon, r = 1) => { const f = THREE.MathUtils.degToRad(90 - lat), t = THREE.MathUtils.degToRad(lon + 180);
  return new THREE.Vector3(-r * Math.sin(f) * Math.cos(t), r * Math.cos(f), r * Math.sin(f) * Math.sin(t)); };
const aditivo = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
const matPuntos = (tam) => new THREE.ShaderMaterial({ ...aditivo, uniforms: { c: U.c, c2: U.c2, tam: { value: tam } },
  vertexShader: `attribute float brillo; varying float vF; varying float vB; uniform float tam;
    void main(){ vec3 n = normalize(normalMatrix*normalize(position)); vF = n.z; vB = brillo; gl_PointSize = tam*(1.+vB*.8); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform vec3 c; uniform vec3 c2; varying float vF; varying float vB;
    void main(){ float a = vF>0. ? .35+.65*vF : .07; vec2 p = gl_PointCoord-.5; if(length(p)>.5) discard; gl_FragColor = vec4(mix(c,c2,vB)*a*(1.-length(p)*1.4), 1.); }` });
const matLin = (op) => new THREE.ShaderMaterial({ ...aditivo, uniforms: { c: U.c, op: { value: op } },
  vertexShader: `varying float vF; void main(){ vec3 n = normalize(normalMatrix*normalize(position)); vF=n.z; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform vec3 c; uniform float op; varying float vF; void main(){ gl_FragColor = vec4(c*op*(vF>0. ? .4+.6*vF : .15), 1.); }` });

const px = (im, lat, lon) => { const x = Math.floor((lon + 180) / 360 * (im.w - 1)), y = Math.floor((90 - lat) / 180 * (im.h - 1)); return im.d[(y * im.w + x) * 4] / 255; };
// continentes en puntos
{ const pos = [], br = [], N = 70000, oro = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N; i++) { const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), t = oro * i, p = new THREE.Vector3(Math.cos(t) * r, y, Math.sin(t) * r);
    const lat = Math.asin(y) * 180 / Math.PI, lon = ((Math.atan2(p.z, -p.x) * 180 / Math.PI) - 180 + 540) % 360 - 180;
    if (px(mar, lat, lon) < .35) { pos.push(p.x, p.y, p.z); br.push(Math.min(1, px(luz, lat, lon) * 1.6)); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('brillo', new THREE.Float32BufferAttribute(br, 1));
  globo.add(new THREE.Points(g, matPuntos(2.2 * TAM * DPR / 800))); }
// grilla
{ const pos = [];
  for (let lat = -75; lat <= 75; lat += 15) for (let lon = -180; lon < 180; lon += 2) { const a = v3(lat, lon, 1.002), b = v3(lat, lon + 2, 1.002); pos.push(a.x, a.y, a.z, b.x, b.y, b.z); }
  for (let lon = -180; lon < 180; lon += 15) for (let lat = -88; lat < 88; lat += 2) { const a = v3(lat, lon, 1.002), b = v3(lat + 2, lon, 1.002); pos.push(a.x, a.y, a.z, b.x, b.y, b.z); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); globo.add(new THREE.LineSegments(g, matLin(.16))); }
// atmósfera
const vAtm = `varying vec3 n; varying vec3 v; void main(){ n=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.); v=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`;
escena.add(new THREE.Mesh(new THREE.SphereGeometry(1, 96, 96), new THREE.ShaderMaterial({ ...aditivo, uniforms: { c: U.c }, vertexShader: vAtm,
  fragmentShader: `uniform vec3 c; varying vec3 n; varying vec3 v; void main(){ float f=pow(1.-max(dot(n,v),0.),3.); gl_FragColor=vec4(c*(f*.8+.015),1.); }` })));
escena.add(new THREE.Mesh(new THREE.SphereGeometry(1.12, 96, 96), new THREE.ShaderMaterial({ ...aditivo, side: THREE.BackSide, uniforms: { c: U.c }, vertexShader: vAtm,
  fragmentShader: `uniform vec3 c; varying vec3 n; varying vec3 v; void main(){ float a=abs(dot(n,v)); float f=smoothstep(0.,.45,a)*(1.-smoothstep(.42,.55,a)); gl_FragColor=vec4(c*f*f*.45,1.); }` })));
// arcos con pulsos que viajan
const CBA = [-31.4, -64.2];
function arcos(destinos, haciaCba) {
  const grupo = new THREE.Group(), op = { value: 1 };
  destinos.forEach((d, j) => { const a = v3(...CBA, 1.005), b = v3(...d, 1.005), m = a.clone().add(b).normalize().multiplyScalar(1 + a.distanceTo(b) * .35);
    const pts = new THREE.QuadraticBezierCurve3(a, m, b).getPoints(80), g = new THREE.BufferGeometry().setFromPoints(pts);
    g.setAttribute('k', new THREE.Float32BufferAttribute(pts.map((_, i) => haciaCba ? 1 - i / 80 : i / 80), 1));
    grupo.add(new THREE.Line(g, new THREE.ShaderMaterial({ ...aditivo, uniforms: { c: U.c2, uT: U.uT, op, fase: { value: j * .37 } },
      vertexShader: `attribute float k; varying float vk; varying float vF; void main(){ vk=k; vec3 n=normalize(normalMatrix*normalize(position)); vF=n.z; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform vec3 c; uniform float uT; uniform float op; uniform float fase; varying float vk; varying float vF;
        void main(){ float p=fract(uT*.45+fase); float pulso=exp(-pow((vk-p)*14.,2.)); float a=(vF>-.2?1.:.15)*(.22+1.6*pulso); gl_FragColor=vec4(c*a*op,1.); }` })));
    const pp = v3(...d, 1.005), gp = new THREE.BufferGeometry(); gp.setAttribute('position', new THREE.Float32BufferAttribute([pp.x, pp.y, pp.z], 3)); gp.setAttribute('brillo', new THREE.Float32BufferAttribute([1], 1));
    const mp = matPuntos(7 * TAM * DPR / 800); grupo.add(new THREE.Points(gp, mp)); });
  globo.add(grupo); return { grupo, op };
}
const normales = arcos([[-34.6, -58.4], [-23.5, -46.6], [40.4, -3.7], [25.8, -80.2], [-33.4, -70.6], [19.4, -99.1]], false);
const ataques = arcos([[55.7, 37.6], [39.9, 116.4], [52.5, 13.4], [1.3, 103.8]], true);
// marca de Córdoba con anillos que laten
const cba = v3(...CBA, 1.005); { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([cba.x, cba.y, cba.z], 3)); g.setAttribute('brillo', new THREE.Float32BufferAttribute([1], 1)); globo.add(new THREE.Points(g, matPuntos(14 * TAM * DPR / 800))); }
const ondas = [0, 1].map(() => { const pts = []; for (let a = 0; a <= 64; a++) { const t = a / 64 * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(t), Math.sin(t), 0)); }
  const m = new THREE.LineBasicMaterial({ color: C2.clone(), ...aditivo }); const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), m);
  l.position.copy(cba); l.lookAt(cba.clone().multiplyScalar(2)); globo.add(l); return l; });
// anillos orbitales y satélite
const orbitales = [];
const anillo = (r, ix, iz, op, guion) => { const pts = []; for (let a = 0; a <= 360; a += .5) { if (guion && Math.floor(a / guion) % 2) continue; const t = a * Math.PI / 180; pts.push(Math.cos(t) * r, 0, Math.sin(t) * r); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const m = guion ? new THREE.PointsMaterial({ color: C.clone(), size: 1.6 * DPR * TAM / 800, sizeAttenuation: false, opacity: op, ...aditivo }) : new THREE.LineBasicMaterial({ color: C.clone(), opacity: op, ...aditivo });
  const l = new (guion ? THREE.Points : THREE.Line)(g, m); l.rotation.set(ix * Math.PI / 180, 0, iz * Math.PI / 180); escena.add(l); orbitales.push(l); return l; };
const a1 = anillo(1.32, 74, -14, .55, 0), a2 = anillo(1.42, 74, -14, .5, 3); anillo(1.6, 64, 22, .22, 0); for (const l of orbitales) l.visible = o.anillos !== false;
const sat = new THREE.Mesh(new THREE.SphereGeometry(.016, 12, 12), new THREE.MeshBasicMaterial({ color: C2.clone() })); escena.add(sat); sat.visible = o.anillos !== false;

const INCL = THREE.MathUtils.degToRad(o.incl ?? -34), LON0 = -64;
return {
  lienzo,
  dibujar(t, alerta) {
    const k = THREE.MathUtils.smoothstep(alerta, 0, 1);
    C.copy(CIAN).lerp(ROJO, k); C2.copy(CIAN2).lerp(ROJO2, k); U.uT.value = t;
    globo.rotation.set(INCL, THREE.MathUtils.degToRad(-90 - LON0 + 32 - t * 2.6), 0);
    normales.op.value = 1 - k; normales.grupo.visible = k < .99; ataques.op.value = k; ataques.grupo.visible = k > .01;
    ondas.forEach((o, i) => { const f = ((t * (.7 + k * .9)) + i * .5) % 1; o.scale.setScalar(.02 + f * .07); o.material.color.copy(C2).multiplyScalar(1 - f); });
    for (const o of orbitales) o.material.color.copy(C);
    a2.rotation.y = t * .12; sat.material.color.copy(C2);
    const ang = .6 + t * .35; sat.position.set(Math.cos(ang) * 1.32, 0, Math.sin(ang) * 1.32).applyEuler(new THREE.Euler(74 * Math.PI / 180, 0, -14 * Math.PI / 180));
    rend.render(escena, cam);
  }
};
}
window.__crearGlobo = crear; window.__globoListo = true;
