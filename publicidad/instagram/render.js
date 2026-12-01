// =====================================================================
// J.A.R.V.I.S. · Captura las 4 láminas del carrusel de Instagram
// Autor: Maldonado Jorge Matias
// Uso: cp ../../web/img/jmm.png . && node render.js "$PWD"
// =====================================================================
const { chromium } = require("playwright");
(async () => {
  const dir = process.argv[2];
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 1 });
  await p.goto("file://" + dir + "/carrusel.html");
  await p.evaluate(() => document.fonts.ready);
  for (const n of [1, 2, 3, 4]) {
    await p.locator("#l" + n).screenshot({ path: `${dir}/JARVIS-instagram-${n}.png` });
  }
  await b.close();
  console.log("listo");
})();
