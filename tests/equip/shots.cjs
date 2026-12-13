// Photographs tests/equip/preview.html (served from the repo root) and writes runtime-evidence/equip-*.png
const fs = require('fs'); const { chromium } = require('playwright');
(async () => { const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 960, height: 600 } }), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()) });
  await p.goto((process.argv[2] || 'http://localhost:8099') + '/tests/equip/preview.html'); await p.waitForFunction(() => window.ready, null, { timeout: 60000 });
  const s = await p.evaluate(() => window.shots()); fs.mkdirSync('runtime-evidence', { recursive: true });
  for (const [n, d] of s) fs.writeFileSync(`runtime-evidence/equip-${n}.png`, Buffer.from(d.split(',')[1], 'base64'));
  console.log('EQUIP', JSON.stringify({ shots: s.length, errs })); await b.close(); })();
