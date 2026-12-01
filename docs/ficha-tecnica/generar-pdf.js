// =====================================================================
// J.A.R.V.I.S. · Genera el PDF de la ficha técnica a partir del HTML
// Autor: Maldonado Jorge Matias
// Uso (necesita Node y Playwright con Chromium):
//   node docs/ficha-tecnica/generar-pdf.js [salida.pdf]
// =====================================================================
const { chromium } = require("playwright");
const path = require("path");

(async () => {
  const entrada = path.join(__dirname, "ficha-tecnica.html");
  const salida = process.argv[2] || path.join(__dirname, "JARVIS-ficha-tecnica.pdf");
  const navegador = await chromium.launch();
  const pagina = await navegador.newPage();
  await pagina.goto("file://" + entrada);
  await pagina.pdf({ path: salida, format: "A4", printBackground: true, preferCSSPageSize: true });
  await navegador.close();
  console.log("PDF generado:", salida);
})();
