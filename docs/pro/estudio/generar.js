// =====================================================================
// JARVIS PRO · Genera las imágenes y el video promocional
// Autor: Maldonado Jorge Matias · JMM Gestiones & Tecnología
//
// Uso (desde la raíz del repo):  node docs/pro/estudio/generar.js
// Necesita Playwright (Chromium) y ffmpeg. Salida en docs/pro/imagenes/ y docs/pro/video/.
// =====================================================================
const { chromium } = require("playwright");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

const RAIZ = path.resolve(__dirname, "..");
const ESCENAS = path.join(__dirname, "escenas.html");
const NOMBRES = ["portada", "panel-clientes", "agente-analista", "generador-codigo", "motores-ia", "planes"];
const FPS = 30;
const SEGUNDOS = [4.5, 5, 5, 5, 4.5, 5];

(async () => {
  const navegador = await chromium.launch();
  fs.mkdirSync(path.join(RAIZ, "imagenes"), { recursive: true });
  fs.mkdirSync(path.join(RAIZ, "video"), { recursive: true });

  // Imágenes para redes (1080 x 1350), en su estado final
  const post = await navegador.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 1 });
  await post.goto("file://" + ESCENAS + "?formato=post");
  await post.evaluate(() => document.fonts.ready);
  for (let n = 1; n <= 6; n++) {
    await post.evaluate((n) => window.dibujar(n, 0.85), n);
    await post.screenshot({ path: path.join(RAIZ, "imagenes", `${n}-${NOMBRES[n - 1]}.png`) });
  }

  // Video vertical (1080 x 1920), cuadro por cuadro
  const cuadros = fs.mkdtempSync(path.join(os.tmpdir(), "jarvis-pro-"));
  const vid = await navegador.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  await vid.goto("file://" + ESCENAS + "?formato=video");
  await vid.evaluate(() => document.fonts.ready);
  let i = 0;
  for (let n = 1; n <= 6; n++) {
    const total = Math.round(SEGUNDOS[n - 1] * FPS);
    for (let k = 0; k < total; k++) {
      await vid.evaluate(([n, t]) => window.dibujar(n, t), [n, k / (total - 1)]);
      await vid.screenshot({ path: path.join(cuadros, `c${String(i++).padStart(5, "0")}.png`) });
    }
  }
  await navegador.close();
  const salida = path.join(RAIZ, "video", "jarvis-pro.mp4");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", path.join(cuadros, "c%05d.png"),
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "24", "-preset", "slow", "-movflags", "+faststart", salida]);
  fs.rmSync(cuadros, { recursive: true, force: true });
  console.log("Listo:", salida);
})();
