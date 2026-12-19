// Synthetic document photos for testing corner detection
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

function homography(src, dst) { // maps src->dst, returns 9 array
  const A = [];
  for (let i = 0; i < 4; i++) {
    const x = src[i].x, y = src[i].y, u = dst[i].x, v = dst[i].y;
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let i = 0; i < 8; i++) {
    let m = i; for (let j = i + 1; j < 8; j++) if (Math.abs(A[j][i]) > Math.abs(A[m][i])) m = j;
    [A[i], A[m]] = [A[m], A[i]];
    for (let j = i + 1; j < 8; j++) { const f = A[j][i] / A[i][i]; for (let k = i; k < 9; k++) A[j][k] -= f * A[i][k]; }
  }
  const h = new Array(9); h[8] = 1;
  for (let i = 7; i >= 0; i--) { let s = A[i][8]; for (let j = i + 1; j < 8; j++) s -= A[i][j] * h[j]; h[i] = s / A[i][i]; }
  return h;
}

function makePaper(R, pw, ph, opts) {
  const c = document.createElement('canvas'); c.width = pw; c.height = ph;
  const g = c.getContext('2d');
  const tint = opts.tint || [246, 245, 240];
  g.fillStyle = `rgb(${tint[0]},${tint[1]},${tint[2]})`; g.fillRect(0, 0, pw, ph);
  g.fillStyle = '#222';
  // header
  g.fillRect(pw * 0.1, ph * 0.06, pw * 0.5, ph * 0.025);
  let y = ph * 0.13;
  while (y < ph * 0.92) {
    if (R() < 0.08) { y += ph * 0.03; continue; }
    const words = 4 + Math.floor(R() * 9);
    let x = pw * 0.1;
    for (let w = 0; w < words && x < pw * 0.88; w++) {
      const ww = pw * (0.03 + R() * 0.07);
      g.fillRect(x, y, Math.min(ww, pw * 0.9 - x), ph * 0.009);
      x += ww + pw * 0.015;
    }
    y += ph * 0.022;
  }
  if (opts.table) { g.strokeStyle = '#111'; g.lineWidth = 3; g.strokeRect(pw * 0.1, ph * 0.55, pw * 0.8, ph * 0.25);
    for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(pw * 0.1, ph * (0.55 + i * 0.0625)); g.lineTo(pw * 0.9, ph * (0.55 + i * 0.0625)); g.stroke(); } }
  if (opts.logo) { g.fillStyle = '#c33'; g.fillRect(pw * 0.72, ph * 0.04, pw * 0.18, pw * 0.12); }
  return c;
}

function drawBackground(g, W, H, type, R) {
  const img = g.createImageData(W, H), d = img.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r, gg, b;
    const n = (R() - 0.5);
    if (type === 'wood') { const v = 110 + 30 * Math.sin(x * 0.02 + Math.sin(y * 0.005) * 3) + 18 * Math.sin(x * 0.11); r = v + 25 + n * 20; gg = v * 0.7 + n * 20; b = v * 0.45 + n * 15; }
    else if (type === 'whitetable') { const v = 205 + 10 * Math.sin(y * 0.003) + n * 14; r = v; gg = v; b = v + 4; }
    else if (type === 'graycarpet') { const v = 120 + n * 60; r = v; gg = v; b = v * 1.05; }
    else if (type === 'darkdesk') { const v = 45 + n * 16; r = v; gg = v + 3; b = v + 8; }
    else if (type === 'bluecloth') { const v = 140 + n * 30 + 15 * Math.sin(x * 0.05) * Math.sin(y * 0.05); r = v * 0.5; gg = v * 0.7; b = v * 1.2; }
    else { const v = 180 + n * 20; r = v; gg = v * 0.95; b = v * 0.85; } // beige
    const i = (y * W + x) * 4; d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}

function warpOnto(g, W, H, paper, quad) {
  const pw = paper.width, ph = paper.height;
  const pd = paper.getContext('2d').getImageData(0, 0, pw, ph).data;
  const Hm = homography(quad, [{ x: 0, y: 0 }, { x: pw, y: 0 }, { x: pw, y: ph }, { x: 0, y: ph }]);
  const img = g.getImageData(0, 0, W, H), d = img.data;
  const minX = Math.max(0, Math.floor(Math.min(...quad.map(p => p.x)))), maxX = Math.min(W - 1, Math.ceil(Math.max(...quad.map(p => p.x))));
  const minY = Math.max(0, Math.floor(Math.min(...quad.map(p => p.y)))), maxY = Math.min(H - 1, Math.ceil(Math.max(...quad.map(p => p.y))));
  for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
    // 2x2 supersample for antialiasing
    let acc = [0, 0, 0], cnt = 0;
    for (let sy = 0.25; sy < 1; sy += 0.5) for (let sx = 0.25; sx < 1; sx += 0.5) {
      const X = x + sx, Y = y + sy;
      const den = Hm[6] * X + Hm[7] * Y + Hm[8];
      const u = (Hm[0] * X + Hm[1] * Y + Hm[2]) / den, v = (Hm[3] * X + Hm[4] * Y + Hm[5]) / den;
      if (u >= 0 && v >= 0 && u < pw && v < ph) { const k = (Math.floor(v) * pw + Math.floor(u)) * 4; acc[0] += pd[k]; acc[1] += pd[k + 1]; acc[2] += pd[k + 2]; cnt++; }
    }
    if (cnt) { const i = (y * W + x) * 4; for (let c = 0; c < 3; c++) d[i + c] = (d[i + c] * (4 - cnt) + acc[c]) / 4; }
  }
  g.putImageData(img, 0, 0);
}

function makeScene(seed, spec) {
  const R = rng(seed);
  const W = spec.W, H = spec.H;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  drawBackground(g, W, H, spec.bg, R);
  if (spec.distractor) { g.fillStyle = '#fafafa'; g.beginPath(); g.arc(W * 0.9, H * 0.12, W * 0.07, 0, 7); g.fill(); g.fillStyle = '#ffffff'; g.fillRect(W * 0.02, H * 0.85, W * 0.12, H * 0.1); }
  const paper = makePaper(R, 850, 1202, spec);
  warpOnto(g, W, H, paper, spec.quad);
  // drop shadow under the paper edge (soft dark band) and lighting
  if (spec.shadow) { // hand/phone shadow over part of the page
    const grd = g.createLinearGradient(0, 0, W, H * 0.6);
    grd.addColorStop(0, 'rgba(0,0,0,0.38)'); grd.addColorStop(0.45, 'rgba(0,0,0,0.30)'); grd.addColorStop(0.55, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
  }
  if (spec.vignette) {
    const grd = g.createRadialGradient(W * 0.3, H * 0.3, 10, W * 0.5, H * 0.5, Math.hypot(W, H) * 0.6);
    grd.addColorStop(0, 'rgba(255,240,210,0.10)'); grd.addColorStop(1, 'rgba(0,0,0,0.45)');
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
  }
  if (spec.blur) { const c2 = document.createElement('canvas'); c2.width = W; c2.height = H; const g2 = c2.getContext('2d'); g2.filter = `blur(${spec.blur}px)`; g2.drawImage(c, 0, 0); return c2; }
  return c;
}

function quadFrom(W, H, R, kind) {
  // kind: 'straight' (axis aligned, big), 'persp', 'rot', 'edge'
  if (kind === 'straight') {
    const ph = H * (0.72 + R() * 0.18), pw = ph / Math.SQRT2 * (W > H ? 1 : 1);
    const w = Math.min(pw, W * 0.9), h = w * Math.SQRT2 > H * 0.95 ? H * 0.95 : w * Math.SQRT2;
    const x0 = (W - w) / 2 + (R() - 0.5) * W * 0.05, y0 = (H - h) / 2 + (R() - 0.5) * H * 0.04;
    return [{ x: x0, y: y0 }, { x: x0 + w, y: y0 }, { x: x0 + w, y: y0 + h }, { x: x0, y: y0 + h }];
  }
  if (kind === 'full') { // page almost fills frame
    const mx = W * 0.03, my = H * 0.025;
    return [{ x: mx, y: my }, { x: W - mx, y: my + 2 }, { x: W - mx - 3, y: H - my }, { x: mx + 2, y: H - my - 1 }];
  }
  const cx = W / 2 + (R() - 0.5) * W * 0.1, cy = H / 2 + (R() - 0.5) * H * 0.1;
  const h = H * (0.55 + R() * 0.25), w = h / Math.SQRT2;
  const ang = kind === 'rot' ? (R() - 0.5) * 0.7 : (R() - 0.5) * 0.15;
  let pts = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => ({ x: cx + x * Math.cos(ang) - y * Math.sin(ang), y: cy + x * Math.sin(ang) + y * Math.cos(ang) }));
  if (kind === 'persp' || kind === 'rot') { // shrink top edge = camera tilted
    const k = 0.08 + R() * 0.14;
    const mid01 = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
    pts[0] = { x: pts[0].x + (mid01.x - pts[0].x) * k * 2, y: pts[0].y + (mid01.y - pts[0].y) * k * 2 + h * k * 0.3 };
    pts[1] = { x: pts[1].x + (mid01.x - pts[1].x) * k * 2, y: pts[1].y + (mid01.y - pts[1].y) * k * 2 + h * k * 0.3 };
    pts = pts.map(p => ({ x: p.x + (R() - 0.5) * W * 0.03, y: p.y + (R() - 0.5) * H * 0.03 }));
  }
  return pts;
}
