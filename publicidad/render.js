const { chromium } = require('playwright');
(async () => {
  const dir = process.argv[2], FPS = 30;
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  await p.goto('file://' + dir + '/escena.html'); await p.evaluate(() => document.fonts.ready);
  const dur = await p.evaluate(() => window.DURACION); const total = Math.round(dur * FPS);
  for (let i = 0; i < total; i++) {
    await p.evaluate((t) => render(t), i / FPS);
    await p.screenshot({ path: `${dir}/cuadros/c${String(i).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 93 });
    if (i % 200 === 0) console.log(`${i}/${total}`);
  }
  console.log('listo', total); await b.close();
})();
