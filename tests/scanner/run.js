// Testlauf für die automatische Eckenerkennung des Dokumentenscanners.
// Erzeugt synthetische Dokumentfotos (Holz, weißer Tisch, Teppich, Schatten,
// Perspektive, abgeschnittene Blätter, ...) und misst, wie weit die erkannten
// Ecken von den echten entfernt sind.
//   node tests/scanner/run.js            Standardfälle
//   node tests/scanner/run.js --hard     schwierige Fälle
//   SEED=100 node tests/scanner/run.js   andere Zufallsszenen
//   --save                               Bilder nach tests/scanner/out/ (rot = Soll, grün = erkannt)
// Benötigt Playwright mit Chromium.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.on('console', m => console.log('[page]', m.text()));
  page.on('pageerror', e => console.log('[err]', e.message));
  await page.goto('about:blank' + (process.argv.includes('--hard') ? '#hard' : ''));
  await page.evaluate(v => { window.__seedOff = v; }, Number(process.env.SEED||1));
  // Detektor direkt aus der App-Datei laden
  const app = fs.readFileSync(path.join(__dirname, '..', '..', 'PixelStudio.html'), 'utf8');
  const detector = app.slice(app.indexOf('    function detectDocumentQuad('), app.indexOf('    function runAutoCornerDetection('));
  await page.addScriptTag({ content: fs.readFileSync(path.join(__dirname, 'scenes.js'), 'utf8') });
  await page.addScriptTag({ content: detector });
  const save = process.argv.includes('--save');
  const res = await page.evaluate(async (save) => {
    const bgs = ['wood', 'whitetable', 'graycarpet', 'darkdesk', 'bluecloth', 'beige'];
    const hard = location.hash === '#hard';
    const kinds = hard ? ['lowcontrast', 'cutoff', 'small', 'noisy'] : ['straight', 'persp', 'rot', 'full'];
    const out = []; const imgs = {};
    let seed = window.__seedOff || 1;
    for (const bg of bgs) for (const kind of kinds) for (const orient of ['portrait', 'landscape']) {
      seed++;
      const R = rng(seed * 7919);
      const W = orient === 'portrait' ? 1200 : 1600, H = orient === 'portrait' ? 1600 : 1200;
      let quad = quadFrom(W, H, R, ['straight','persp','rot','full'].includes(kind) ? kind : (R() < 0.5 ? 'persp' : 'straight'));
      if (kind === 'small') { const cx = W * (0.35 + R() * 0.3), cy = H * (0.35 + R() * 0.3); quad = quad.map(p => ({ x: cx + (p.x - W / 2) * 0.5, y: cy + (p.y - H / 2) * 0.5 })); }
      if (kind === 'cutoff') { quad = quad.map(p => ({ x: p.x, y: p.y + H * 0.12 })); }
      const spec = { W, H, bg, quad, table: R() < 0.5, logo: R() < 0.4, shadow: R() < 0.35, vignette: R() < 0.4, distractor: R() < 0.4, blur: R() < 0.3 ? 1.5 : 0, tint: (bg === 'whitetable' || kind === 'lowcontrast') ? [228, 227, 222] : undefined };
      if (kind === 'lowcontrast') spec.bg = 'whitetable';
      if (kind === 'noisy') { spec.blur = 2.5; spec.shadow = true; spec.vignette = true; }
      const scene = makeScene(seed, spec);
      function run(fn, cvMax) {
        const s = Math.min(cvMax / W, cvMax / H, 1);
        const w = Math.round(W * s), h = Math.round(H * s);
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const g = c.getContext('2d'); g.drawImage(scene, 0, 0, w, h);
        const d = g.getImageData(0, 0, w, h).data;
        const t0 = performance.now();
        const r = fn(d, w, h);
        const dt = performance.now() - t0;
        if (!r) return { err: Infinity, dt };
        const pts = r.map(p => ({ x: p.x / s, y: p.y / s }));
        const gt = quad.map(p => ({ x: Math.min(W, Math.max(0, p.x)), y: Math.min(H, Math.max(0, p.y)) }));
        const err = Math.max(...pts.map((p, k) => Math.hypot(p.x - gt[k].x, p.y - gt[k].y)));
        return { err, dt, pts };
      }
      const n = run(detectDocumentQuad, 480);
      const name = `${bg}-${kind}-${orient}`;
      out.push({ name, spec: { shadow: spec.shadow, vignette: spec.vignette, distractor: spec.distractor, blur: spec.blur, table: spec.table }, neu: Math.round(n.err), dt: Math.round(n.dt) });
      if (save) {
        const g = scene.getContext('2d');
        const drawQ = (pts, col) => { if (!pts) return; g.strokeStyle = col; g.lineWidth = 5; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.closePath(); g.stroke(); };
        drawQ(quad, 'red'); drawQ(n.pts, 'lime');
        imgs[name] = scene.toDataURL('image/jpeg', 0.6);
      }
    }
    return { out, imgs };
  }, save);
  let okNew = 0;
  for (const r of res.out) {
    const tol = 25; // px at ~1600px
    if (r.neu <= tol) okNew++;
    console.log(r.name.padEnd(34), 'Fehler px', String(r.neu).padStart(9), r.dt + 'ms', JSON.stringify(r.spec));
  }
  console.log(`Erkannt (Ecken <= 25 px daneben): ${okNew}/${res.out.length}`);
  process.exitCode = okNew === res.out.length ? 0 : 1;
  if (save) { fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true }); for (const [k, v] of Object.entries(res.imgs)) fs.writeFileSync(path.join(__dirname, 'out', `${k}.jpg`), Buffer.from(v.split(',')[1], 'base64')); }
  await browser.close();
})();
