// =====================================================================
// J.A.R.V.I.S. · Onda de voz (osciloscopio debajo del reactor)
// Autor: Maldonado Jorge Matias
//
// Aparece solo mientras Jarvis habla. Ni el navegador ni la voz de
// Android dejan leer el sonido real, así que la onda sigue un ritmo
// parecido al habla y "golpea" con cada palabra (en la web) o con cada
// frase (en la app). Dibujo en canvas, sin librerías. Cuando no está
// visible no dibuja nada (no gasta batería).
// =====================================================================

const reducido = matchMedia("(prefers-reduced-motion: reduce)").matches;

let lienzo = null, g = null;
let activa = false;     // ¿Jarvis está hablando?
let visible = 0;        // 0 → 1: aparece y se desvanece suave
let golpe = 0;          // empujón de volumen al empezar una palabra
let fase = 0, ultimo = 0, cuadro = 0;

/** Prepara el canvas (una sola vez). */
export function iniciarOndas(canvas) {
  lienzo = canvas;
  g = canvas.getContext("2d");
}

/** Prende o apaga la onda (según el estado "hablando"). */
export function ondasActivas(si) {
  if (!lienzo || activa === si) return;
  activa = si;
  if (si) { golpe = 1; arrancar(); }
}

/** Una palabra (o frase) nueva: la onda da un salto. */
export function golpeOnda(fuerza = 1) {
  if (activa) golpe = Math.max(golpe, fuerza);
}

function arrancar() {
  if (cuadro) return;
  ultimo = performance.now();
  cuadro = requestAnimationFrame(dibujar);
}

function dibujar(ahora) {
  const dt = Math.min(.05, (ahora - ultimo) / 1000);
  ultimo = ahora;
  visible += ((activa ? 1 : 0) - visible) * Math.min(1, dt * 8);
  golpe *= Math.pow(.02, dt);              // se apaga en ~1 segundo
  fase += dt * (reducido ? .35 : 1);

  // Ajusta la resolución al tamaño en pantalla (nítida en el celular)
  const dpr = Math.min(2, devicePixelRatio || 1);
  const w = Math.round(lienzo.clientWidth * dpr), h = Math.round(lienzo.clientHeight * dpr);
  if (lienzo.width !== w || lienzo.height !== h) { lienzo.width = w; lienzo.height = h; }
  g.clearRect(0, 0, w, h);
  lienzo.style.opacity = visible.toFixed(3);

  if (!activa && visible < .01) { cuadro = 0; return; }

  // Envolvente tipo "sílabas" + el golpe de cada palabra
  const silabas = Math.abs(Math.sin(fase * 7.3) * Math.sin(fase * 2.1 + 1));
  const env = (reducido ? .35 : .4 + .4 * silabas + .45 * golpe) * visible;

  for (const [color, amp, desf, ancho] of [["rgba(34,211,238,.35)", 1, 0, 6], ["rgba(207,250,254,.95)", .8, 1.3, 2]]) {
    g.beginPath();
    for (let x = 0; x <= w; x += 3) {
      const u = x / w, ventana = Math.sin(Math.PI * u) ** 1.5;
      const y = h / 2 + ventana * env * amp * (h * .42) *
        Math.sin(u * 22 + fase * 9 + desf) * Math.cos(u * 7 - fase * 4);
      if (x) g.lineTo(x, y); else g.moveTo(x, y);
    }
    g.strokeStyle = color;
    g.lineWidth = ancho * dpr / 2;
    g.shadowColor = "rgba(34,211,238,.9)";
    g.shadowBlur = 12 * dpr / 2;
    g.stroke();
  }
  cuadro = requestAnimationFrame(dibujar);
}
