const { chromium } = require('playwright');
(async () => {
  const dir = process.argv[2], FPS = 30;
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1080, height: 1080 }, deviceScaleFactor: 1 });
  await p.goto('file://' + dir + '/cerebro.html'); await p.waitForFunction(() => window.listo);
  const total = Math.round((await p.evaluate(() => window.DURACION)) * FPS);
  for (let i = 0; i < total; i++) {
    await p.evaluate((t) => render(t), i / FPS);
    await p.screenshot({ path: `${dir}/cuadros/c${String(i).padStart(5, '0')}.png` });
  }
  console.log('listo', total); await b.close();
})();
