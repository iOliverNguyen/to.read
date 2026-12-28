// JEPA: every demo on the page. Uses the globals from /lib/ia/figure.js ($, $$, setup, evtPos, tex, mathUpdater,
// matUpdater, mt, meq, PYHOOKS, fmt, num, RED, TEAL, ...) and JP from core.js. Training runs in worker.js.

const MONO = 'JetBrains Mono, monospace', LINE = '#d8d2cc';
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
function chips(host, pick) {
  const all = $$('.chip', host);
  const mark = b => all.forEach(c => { c.classList.toggle('on', c === b); c.setAttribute('aria-pressed', c === b); });
  all.forEach(c => c.setAttribute('aria-pressed', c.classList.contains('on')));
  host.addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) { mark(b); pick(b.dataset); } });
  return v => mark(all.find(c => Object.values(c.dataset).includes(v)));
}
// run fn once, when the element first comes near the screen
function whenSeen(el, fn) {
  const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); fn(); } }, { rootMargin: '0px 0px -15% 0px' });
  io.observe(el);
}
const visible = el => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; };
const sci = v => !isFinite(v) ? '?' : v >= 0.001 ? v.toPrecision(2) : v.toExponential(0).replace(/e-(\d+)/, (_, d) => ' × 10⁻' + d.replace(/\d/g, c => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]));
const sciTex = v => !isFinite(v) ? '?' : v >= 0.001 ? v.toPrecision(2) : v.toExponential(1).replace(/e-(\d+)/, ' \\times 10^{-$1}');

// a frame of SIDE × SIDE brightness values as big grey squares (dark = bright dot)
function pixels(ctx, f, x, y, w) {
  const n = JP.SIDE, c = w / n;
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) {
    const v = clamp(f[r * n + k], 0, 1); if (v < 0.01) continue; // darker than empty: drawn as empty
    ctx.fillStyle = `rgba(34,39,42,${v * 0.88})`;
    const x0 = Math.round((x + k * c) * DPR) / DPR, y0 = Math.round((y + r * c) * DPR) / DPR; // whole device pixels: no seams
    ctx.fillRect(x0, y0, Math.round((x + (k + 1) * c) * DPR) / DPR - x0, Math.round((y + (r + 1) * c) * DPR) / DPR - y0);
  }
}
const inset = 0.1; // the dot's (0,0)…(1,1) sits this far inside the picture (as in core.js)
const toPx = (v, w) => (inset + (1 - 2 * inset) * v) * w, fromPx = (p, w) => (p / w - inset) / (1 - 2 * inset);

// ---------- Demo 1: the best guess is a blur ----------
(() => {
  const L = new Float32Array(JP.PIX), Rr = new Float32Array(JP.PIX), G = new Float32Array(JP.PIX);
  JP.draw(0.14, 0.88, L); JP.draw(0.86, 0.88, Rr);
  let D = 0; for (let i = 0; i < JP.PIX; i++) D += (L[i] - Rr[i]) ** 2;
  const ps = $('#blur-p'), ws = $('#blur-w'), cvs = ['#blur-l', '#blur-g', '#blur-r'].map(s => $(s)), cc = $('#blur-curve');
  const p = () => +ps.value / 100, w = () => +ws.value / 100;
  const loss = (w, p) => D * (p * (1 - w) ** 2 + (1 - p) * w * w);
  function pic(cv, f) {
    const W = cv.clientWidth || 180, ctx = setup(cv, W, W); pixels(ctx, f, 0, 0, W);
    ctx.fillStyle = TEAL; ctx.beginPath(); ctx.moveTo(W / 2, W * 0.42); ctx.lineTo(W / 2 + W * 0.06, W * 0.54); ctx.lineTo(W / 2 - W * 0.06, W * 0.54); ctx.fill();
  }
  function curve() {
    const W = cc.clientWidth || 600, H = 150, ctx = setup(cc, W, H), x = v => 44 + (W - 60) * v, top = D * Math.max(p(), 1 - p()), y = v => 18 + (H - 50) * (1 - v / top);
    ctx.font = `12px ${MONO}`; ctx.fillStyle = MUTED; ctx.fillText('loss', 6, 20); ctx.fillText('100% right', x(0), H - 8); ctx.textAlign = 'right'; ctx.fillText('100% left', x(1), H - 8); ctx.textAlign = 'center'; if (W > 420) ctx.fillText('your prediction', x(0.5), H - 8); ctx.textAlign = 'left';
    ctx.strokeStyle = LINE; ctx.beginPath(); ctx.moveTo(x(0), y(0)); ctx.lineTo(x(1), y(0)); ctx.stroke();
    ctx.setLineDash([4, 4]); ctx.strokeStyle = MUTED; ctx.beginPath(); ctx.moveTo(x(p()), y(0)); ctx.lineTo(x(p()), 12); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = FG; ctx.lineWidth = 2; ctx.beginPath(); for (let i = 0; i <= 100; i++) { const v = i / 100; i ? ctx.lineTo(x(v), y(loss(v, p()))) : ctx.moveTo(x(v), y(loss(v, p()))); } ctx.stroke();
    ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(x(w()), y(loss(w(), p())), 7, 0, 7); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.stroke();
  }
  function paint() {
    for (let i = 0; i < JP.PIX; i++) G[i] = w() * L[i] + (1 - w()) * Rr[i];
    pic(cvs[0], L); pic(cvs[1], G); pic(cvs[2], Rr); curve();
    $('#blur-pv').textContent = pct(p()); $('#blur-wv').textContent = pct(w());
    $('#blur-lc').textContent = `falls left: ${pct(p())}`; $('#blur-rc').textContent = `falls right: ${pct(1 - p())}`;
    const best = Math.abs(w() - p()) < 0.015;
    $('#blur-read').innerHTML = `average loss <b class="red">${fmt(loss(w(), p()))}</b> · lowest possible <b>${fmt(loss(p(), p()))}</b>` + (best ? (p() > 0.03 && p() < 0.97 ? '<br><b>The best possible prediction, and it shows something that never happens:</b> two half-balls.' : '<br><b>No doubt, no blur.</b> When the future is certain, predicting pixels is fine.') : '<br>Slide your prediction to the bottom of the curve.');
    up();
  }
  const up = mathUpdater('blur', () => tex($('#blur-tex'), `L(w) = D\\,\\big[\\,p\\,(1-w)^2 + (1-p)\\,w^2\\,\\big] \\qquad L'(w) = 2D\\,(w - p) = 0 \\;\\Rightarrow\\; w^\\star = p = ${num(p())} \\qquad L(${num(w())}) = ${num(D)} \\cdot (${num(p() * (1 - w()) ** 2)} + ${num((1 - p()) * w() ** 2)}) = ${num(loss(w(), p()))}`));
  ps.oninput = ws.oninput = paint;
  $('#blur-best').onclick = () => { ws.value = ps.value; paint(); };
  $('#blur-reset').onclick = () => { ps.value = 50; ws.value = 95; paint(); };
  PYHOOKS.blur = { inject: () => ({ left: [...L], right: [...Rr], p: p() }), apply: e => { if (e.w == null) return ''; ws.value = Math.round(clamp(+e.w, 0, 1) * 100); paint(); return 'your prediction moved'; } };
  new ResizeObserver(paint).observe(cc);
  paint();
})();

// ---------- the lab: a room, the map inside the model, and training ----------
const GN = 11; // the grid of test positions, GN × GN
class Lab {
  constructor(fig, cfg, { max = 600, pace = true, onSnap, hist = true } = {}) {
    Object.assign(this, { fig, cfg: { ...cfg }, max, pace, p: [0.3, 0.35], zoom: false, id: 0, H: [], running: false, pl: NaN, tick: 0 });
    this.room = $('.jp-room', fig); this.map = $('.jp-map', fig); this.hcv = hist ? $('.jp-hist', fig) : null;
    const R = JP.rng(77); this.bgs = Array.from({ length: 6 }, () => Float32Array.from({ length: JP.PIX }, () => R.n())); this.R = R;
    this.reset();
    this.onSnap = onSnap; // from now on: the demo's own code after `new Lab` has to run first
    this.bindRoom();
    new ResizeObserver(() => this.paint()).observe(this.map);
  }
  reset() {
    this.stop(); this.paused = false; this.S = JP.model(this.cfg); this.step = 0; this.H = []; this.pl = NaN; this.done = false;
    const w = this.cfg.world || 'clean'; this.D = JP.batch(JP.rng(99), 256, w, this.S.amp, this.cfg.wall);
    this.measure(); this.H.push([0, this.err, this.r2, this.spread]); this.paint();
  }
  measure() {
    const N = 256, z = this.S.encode(this.D.x, N), zy = this.S.encode(this.D.y, N), q = this.S.predict(z, this.D.a, N);
    let e = 0; for (let i = 0; i < 2 * N; i++) e += (q[i] - zy[i]) ** 2;
    this.err = e / N; this.spread = JP.spread(z, N); this.probe = JP.probe(z, this.D.p, N); this.r2 = this.probe.r2;
  }
  start() {
    if (this.running) return;
    if (this.step >= this.max) this.reset();
    this.running = true; this.id++;
    if (!this.w) { this.w = new Worker(new URL('worker.js', document.baseURI)); this.w.onmessage = e => this.snap(e.data); }
    this.w.postMessage({ type: 'start', id: this.id, cfg: this.cfg, max: this.max, pace: this.pace && !reduceMotion(), resume: this.paused, w: this.step ? JP.dump(this.S) : null, step: this.step });
    this.paused = true; // from here on the worker holds this run's model, until a reset
  }
  stop() { this.running = false; this.id++; if (this.w) this.w.postMessage({ type: 'stop' }); }
  snap(m) {
    if (m.id !== this.id) return;
    JP.load(this.S, m.w); this.step = m.step; this.pl = m.pl; this.measure();
    this.H.push([m.step, this.err, this.r2, this.spread]);
    if (m.done) { this.running = false; this.done = true; }
    this.paint();
  }
  frame(p, bg = 0) {
    const f = new Float32Array(JP.PIX), w = this.cfg.world || 'clean';
    let n = null; if (w === 'frozen') n = this.bgs[bg]; else if (w === 'flicker') { n = this.noise || (this.noise = Float32Array.from({ length: JP.PIX }, () => this.R.n())); }
    JP.draw(p[0], p[1], f, 0, n, this.S.amp); return f;
  }
  z(p, bg = 0) { const z = this.S.encode(this.frame(p, bg), 1); return [z[0], z[1]]; }
  // latents of the whole grid of positions, in one batch
  grid(bg = 0) {
    const X = new Float32Array(GN * GN * JP.PIX), w = this.cfg.world || 'clean', R = JP.rng(5), n = new Float32Array(JP.PIX);
    for (let r = 0; r < GN; r++) for (let c = 0; c < GN; c++) {
      if (w === 'flicker') for (let j = 0; j < JP.PIX; j++) n[j] = R.n();
      JP.draw(c / (GN - 1), r / (GN - 1), X, (r * GN + c) * JP.PIX, w === 'clean' ? null : w === 'frozen' ? this.bgs[bg] : n, this.S.amp);
    }
    return this.S.encode(X, GN * GN);
  }
  hidden(r, c) { return this.cfg.wall && JP.inWall(c / (GN - 1), r / (GN - 1), this.cfg.wall); }
  net(ctx, at, a = 1) {
    const line = (r0, c0, r1, c1, col) => { if (this.hidden(r0, c0) || this.hidden(r1, c1)) return; const [x0, y0] = at(r0, c0), [x1, y1] = at(r1, c1); ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); };
    ctx.lineWidth = 1.4;
    for (let r = 0; r < GN; r++) for (let c = 0; c < GN; c++) {
      if (c + 1 < GN) line(r, c, r, c + 1, rgba(C1, a * (0.25 + 0.7 * r / (GN - 1))));
      if (r + 1 < GN) line(r, c, r + 1, c, rgba(C0, a * (0.25 + 0.7 * c / (GN - 1))));
    }
  }
  drawRoom() {
    const cv = this.room, W = cv.clientWidth || 280, ctx = setup(cv, W, W);
    pixels(ctx, this.frame(this.p, this.bg || 0), 0, 0, W);
    this.net(ctx, (r, c) => [toPx(c / (GN - 1), W), toPx(r / (GN - 1), W)], 0.6);
    if (this.cfg.wall) drawWall(ctx, this.cfg.wall, W);
    if (this.overRoom) this.overRoom(ctx, W);
    dot(ctx, toPx(this.p[0], W), toPx(this.p[1], W), FG);
  }
  view(W) {
    let cx = 0, cy = 0, s = 2.7;
    if (this.zoom && this.G) { const G = this.G; let a = [1e9, 1e9], b = [-1e9, -1e9]; for (let i = 0; i < GN * GN; i++) for (let k = 0; k < 2; k++) { a[k] = Math.min(a[k], G[2 * i + k]); b[k] = Math.max(b[k], G[2 * i + k]); } cx = (a[0] + b[0]) / 2; cy = (a[1] + b[1]) / 2; s = Math.max(b[0] - a[0], b[1] - a[1], 1e-9) * 0.56; }
    this.scale = s;
    return (z0, z1) => [W / 2 + (z0 - cx) / s * W / 2, W / 2 + (z1 - cy) / s * W / 2];
  }
  drawMap() {
    const cv = this.map, W = cv.clientWidth || 280, ctx = setup(cv, W, W);
    this.G = this.grid(this.bg || 0);
    const T = this.view(W); this.T = T;
    if (!this.zoom) {
      ctx.strokeStyle = LINE; ctx.lineWidth = 1; ctx.setLineDash([3, 4]);
      for (const r of [1, 2]) { ctx.beginPath(); ctx.arc(W / 2, W / 2, r / this.scale * W / 2, 0, 7); ctx.stroke(); }
      ctx.setLineDash([]);
    }
    if (this.cfg.world === 'frozen') for (let b = 0; b < 6; b++) if (b !== (this.bg || 0)) { const g = this.grid(b); this.net(ctx, (r, c) => T(g[2 * (r * GN + c)], g[2 * (r * GN + c) + 1]), 0.45); }
    this.net(ctx, (r, c) => T(this.G[2 * (r * GN + c)], this.G[2 * (r * GN + c) + 1]));
    if (this.overMap) this.overMap(ctx, W, T);
    const [x, y] = T(...this.z(this.p, this.bg || 0)); dot(ctx, x, y, FG);
  }
  drawHist() {
    const cv = this.hcv; if (!cv) return;
    const W = cv.clientWidth || 600, H = 96, ctx = setup(cv, W, H), half = W / 2, H0 = this.H, mx = Math.max(this.max, 1);
    ctx.font = `12px ${MONO}`;
    const lo = -7, hi = 0;
    const panel = (x0, title, col, f) => {
      const w = half - 20, X = s => x0 + w * s / mx, Y = v => 26 + (H - 36) * (1 - v);
      ctx.fillStyle = col; ctx.fillText(title, x0, 16);
      ctx.strokeStyle = LINE; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0, Y(0)); ctx.lineTo(x0 + w, Y(0)); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.beginPath(); H0.forEach((h, i) => { const y = Y(clamp(f(h), 0, 1)); i ? ctx.lineTo(X(h[0]), y) : ctx.moveTo(X(h[0]), y); }); ctx.stroke();
      const h = H0[H0.length - 1]; if (h) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(X(h[0]), Y(clamp(f(h), 0, 1)), 3.5, 0, 7); ctx.fill(); }
    };
    const small = W < 460;
    panel(10, small ? 'its loss (log)' : 'prediction loss (log scale)', FG, h => (Math.log10(Math.max(h[1], 1e-9)) - lo) / (hi - lo));
    if (this.widthChart) panel(half + 10, small ? 'map width (log)' : 'width of the map (log scale)', RED, h => (Math.log10(Math.max(h[3], 1e-9)) + 4) / 4);
    else panel(half + 10, small ? 'knows the dot' : 'how well it knows where the dot is', RED, h => h[2]);
  }
  paint() {
    if (!this.S) return;
    this.drawRoom(); this.drawMap(); this.drawHist();
    if (this.onSnap) this.onSnap(this);
  }
  setP(x, y) { this.p = [clamp(x, 0, 1), clamp(y, 0, 1)]; if (this.onMove) this.onMove(this); this.paint(); }
  bindRoom() {
    const cv = this.room; let drag = null;
    const at = e => { const [x, y] = evtPos(cv, e); return [fromPx(x, cv._w), fromPx(y, cv._w)]; };
    cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); cv.classList.add('drag'); const q = at(e); drag = this.pick ? this.pick(q) : 'p'; this.drag(drag, q); });
    cv.addEventListener('pointermove', e => { if (drag) this.drag(drag, at(e)); });
    for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, () => { drag = null; cv.classList.remove('drag'); });
    cv.tabIndex = 0;
    cv.addEventListener('keydown', e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault(); this.drag('p', [this.p[0] + d[0] * 0.04, this.p[1] + d[1] * 0.04]); });
  }
  drag(what, q) { const c = q.map(v => clamp(v, 0, 1)); if (this.cfg.wall && JP.inWall(c[0], c[1], this.cfg.wall)) return; if (what === 'p') this.setP(...c); else if (this.onDrag) this.onDrag(what, c); }
}
function dot(ctx, x, y, col, r = 6) { ctx.fillStyle = col; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke(); }
function star(ctx, x, y, r = 9) { ctx.fillStyle = RED; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.45 : r; ctx.lineTo(x + q * Math.cos(a), y + q * Math.sin(a)); } ctx.closePath(); ctx.fill(); ctx.stroke(); }
function drawWall(ctx, w, W) {
  const x0 = toPx(w.x - w.half, W), x1 = toPx(w.x + w.half, W);
  for (const [a, b] of [[0, toPx(w.lo, W)], [toPx(w.hi, W), W]]) {
    ctx.save(); ctx.beginPath(); ctx.rect(x0, a, x1 - x0, b - a); ctx.clip(); ctx.fillStyle = 'rgba(248,247,245,0.75)'; ctx.fill();
    ctx.strokeStyle = 'rgba(34,39,42,0.35)'; ctx.lineWidth = 1; for (let k = -W; k < W; k += 7) { ctx.beginPath(); ctx.moveTo(x0 + k, a); ctx.lineTo(x0 + k + (b - a), b); ctx.stroke(); }
    ctx.restore(); ctx.strokeStyle = FG; ctx.lineWidth = 1; ctx.strokeRect(x0, a, x1 - x0, b - a);
  }
}
const knows = r => r > 0.97 ? 'It knows exactly where the dot is.' : r > 0.85 ? 'It knows roughly where the dot is.' : r > 0.5 ? 'It has a vague idea where the dot is.' : 'It has little idea where the dot is.';
const goLabel = (b, L) => { b.textContent = L.running ? '❚❚ pause' : L.step >= L.max ? '▶ train again' : L.step ? '▶ keep training' : '▶ train'; b.classList.toggle('on', L.running); };
const goBtn = (b, L) => { b.onclick = () => { if (L.running) { L.stop(); L.paint(); } else { L.start(); L.paint(); } }; };
// the current pair, for the drawers: this frame, an action, the next frame
const par = (v, d) => v < 0 ? `(${num(v, d)})` : num(v, d);
const pairOf = (L, a = [0.8, 0.5]) => {
  const z = L.z(L.p, L.bg || 0), q = JP.move(...L.p, a[0] * JP.STEP, a[1] * JP.STEP, L.cfg.wall), zh = [...L.S.predict(Float32Array.from(z), Float32Array.from(a), 1)], z1 = L.z(q, L.bg || 0);
  return { a, q, z, zh, z1, loss: (zh[0] - z1[0]) ** 2 + (zh[1] - z1[1]) ** 2 };
};

// ---------- Demo 2: the perfect cheat ----------
(() => {
  const fig = $('#cheat');
  const L = new Lab(fig, { guard: 'none', seed: 2 }, { max: 600, onSnap: paint });
  L.widthChart = true;
  function paint(L) {
    goLabel($('#cheat-go'), L);
    $('#cheat-read').innerHTML = `step <b>${L.step}</b> · prediction loss <b class="red">${sci(L.err)}</b> · the map is <b>${L.spread < 0.01 ? sci(L.spread) : fmt(L.spread)}</b> wide<br>` +
      (L.step === 0 ? 'Untrained: random weights already give every picture some address, but the map is a crumpled mess.' : L.spread < 0.02 ? '<b>A nearly perfect score, for saying the same thing about every picture.</b> This is collapse.' : 'The loss is falling. Look at what the map is doing.');
    $('#cheat-zoom').classList.toggle('on', L.zoom); $('#cheat-zoom').setAttribute('aria-pressed', L.zoom);
    $('#cheat .jp-mapcap').innerHTML = L.zoom ? `inside the model, <b>magnified ×${Math.round(2.7 / L.scale).toLocaleString('en-US')}</b>` : 'inside the model: <b>its map</b>';
    um(); ux();
  }
  const um = matUpdater('cheat', () => { const P = pairOf(L); return meq([mt('z', P.z, { d: 4 }), ',', mt('a', P.a, { rows: ['→', '↓'] }), '→ predictor →', mt('ẑ′', P.zh, { d: 4 }), 'vs', mt('z′', P.z1, { d: 4 })]); });
  const ux = mathUpdater('cheat', () => { const P = pairOf(L); tex($('#cheat-tex'), `L = \\lVert \\hat z' - z' \\rVert^2 = \\big(${num(P.zh[0], 4)} - ${par(P.z1[0], 4)}\\big)^2 + \\big(${num(P.zh[1], 4)} - ${par(P.z1[1], 4)}\\big)^2 = ${sciTex(P.loss)}`); });
  goBtn($('#cheat-go'), L);
  $('#cheat-zoom').onclick = () => { L.zoom = !L.zoom; L.paint(); };
  $('#cheat-reset').onclick = () => { L.zoom = false; L.reset(); };
  L.paint();
})();

// ---------- Demo 3: is it a bell from every side? ----------
(() => {
  const N = 90, cv = $('#bell-cloud'), hv = $('#bell-hist');
  const SH = {
    line: (R, i) => { const t = (i / (N - 1) * 2 - 1) * 2; return [t + 0.05 * R.n(), 0.6 * t + 0.05 * R.n()]; },
    clumps: (R, i) => [(i % 2 ? 1.5 : -1.5) + 0.2 * R.n(), (i % 2 ? 0.8 : -0.8) + 0.2 * R.n()],
    ring: (R, i) => [2 * Math.cos(i * 2 * Math.PI / N), 2 * Math.sin(i * 2 * Math.PI / N)],
    dot: R => [0.8 + 0.02 * R.n(), 0.5 + 0.02 * R.n()],
  };
  const all = Array.from({ length: 90 }, (_, i) => [Math.cos(i * Math.PI / 90), Math.sin(i * Math.PI / 90)]);
  let shape = 'line', Z, th = 2.1, only = false, raf = 0, n = 0, R;
  const make = () => { R = JP.rng(1); Z = new Float32Array(2 * N); for (let i = 0; i < N; i++) { const q = SH[shape](R, i); Z[2 * i] = q[0]; Z[2 * i + 1] = q[1]; } n = 0; };
  const u = () => [Math.cos(th), Math.sin(th)];
  function cloud() {
    const W = cv.clientWidth || 280, ctx = setup(cv, W, W), s = W / 2 / 3, P = (a, b) => [W / 2 + a * s, W / 2 - b * s], [ux, uy] = u();
    ctx.strokeStyle = LINE; ctx.setLineDash([3, 4]); for (const r of [1, 2]) { ctx.beginPath(); ctx.arc(W / 2, W / 2, r * s, 0, 7); ctx.stroke(); } ctx.setLineDash([]);
    ctx.strokeStyle = RED; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(...P(-2.75 * ux, -2.75 * uy)); ctx.lineTo(...P(2.75 * ux, 2.75 * uy)); ctx.stroke();
    ctx.lineWidth = 0.6; ctx.strokeStyle = 'rgba(204,42,65,0.28)';
    for (let i = 0; i < N; i++) { const h = Z[2 * i] * ux + Z[2 * i + 1] * uy; ctx.beginPath(); ctx.moveTo(...P(Z[2 * i], Z[2 * i + 1])); ctx.lineTo(...P(h * ux, h * uy)); ctx.stroke(); }
    ctx.fillStyle = 'rgba(204,42,65,0.7)'; for (let i = 0; i < N; i++) { const h = Z[2 * i] * ux + Z[2 * i + 1] * uy, q = P(h * ux, h * uy); ctx.beginPath(); ctx.arc(q[0], q[1], 1.8, 0, 7); ctx.fill(); }
    ctx.fillStyle = FG; for (let i = 0; i < N; i++) { const q = P(Z[2 * i], Z[2 * i + 1]); ctx.beginPath(); ctx.arc(q[0], q[1], 2.6, 0, 7); ctx.fill(); }
    dot(ctx, ...P(2.6 * ux, 2.6 * uy), RED, 8);
  }
  let sc = [];
  function hist() {
    const W = hv.clientWidth || 280, H = W, ctx = setup(hv, W, H), [ux, uy] = u(), B = 24, c = new Array(B).fill(0), h2 = H * 0.52;
    for (let i = 0; i < N; i++) { const h = Z[2 * i] * ux + Z[2 * i + 1] * uy; const b = Math.floor((h + 3) / 6 * B); if (b >= 0 && b < B) c[b]++; }
    const x = v => (v + 3) / 6 * W, d = v => h2 - v * (h2 - 26) / 0.62; // density axis
    ctx.fillStyle = 'rgba(204,42,65,0.35)'; c.forEach((k, b) => { const v = Math.min(0.62, k / N / (6 / B)); ctx.fillRect(b * W / B + 0.5, d(v), W / B - 1, h2 - d(v)); });
    ctx.strokeStyle = FG; ctx.lineWidth = 2; ctx.beginPath(); for (let i = 0; i <= 80; i++) { const v = -3 + 6 * i / 80, y = d(Math.exp(-v * v / 2) / Math.sqrt(2 * Math.PI)); i ? ctx.lineTo(x(v), y) : ctx.moveTo(x(v), y); } ctx.stroke();
    ctx.font = `12px ${MONO}`; ctx.fillStyle = MUTED; ctx.fillText(W < 240 ? 'the shadow' : 'the shadow, and a bell curve', 8, 16);
    const mx = Math.max(0.05, ...sc), y0 = H - 10, y1 = h2 + 30, Y = v => y0 - (y0 - y1) * v / mx;
    ctx.fillText(W < 240 ? 'every angle' : 'mismatch at every angle', 8, h2 + 18);
    ctx.strokeStyle = LINE; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, y0); ctx.lineTo(W, y0); ctx.stroke();
    ctx.strokeStyle = TEAL; ctx.lineWidth = 2; ctx.beginPath(); sc.forEach((v, i) => { const X = i / 89 * W; i ? ctx.lineTo(X, Y(v)) : ctx.moveTo(X, Y(v)); }); ctx.stroke();
    const t = ((th % Math.PI) + Math.PI) % Math.PI; dot(ctx, clamp(t / Math.PI * W, 6, W - 6), Y(JP.epps(Z, N, ux, uy)), RED, 6);
  }
  function paint() {
    sc = all.map(([a, b]) => JP.epps(Z, N, a, b)); cloud(); hist();
    const me = JP.epps(Z, N, ...u()), av = sc.reduce((a, b) => a + b) / 90, wi = Math.max(...sc);
    $('#bell-go').textContent = raf ? '❚❚ pause' : '▶ push'; $('#bell-go').classList.toggle('on', !!raf);
    $('#bell-read').innerHTML = `mismatch in this shadow <b class="red">${fmt(me, 3)}</b> · average over every angle <b>${fmt(av, 3)}</b><br>` + (av < 0.004 ? '<b>A bell curve from every side:</b> the points form a round, evenly spread cloud.' : me < 0.004 && wi > 0.05 ? '<b>This shadow looks perfect, but the cloud isn\'t.</b> Turn the red handle to find an angle that gives it away.' : 'Turn the handle: some angles hide the shape, others give it away.');
    um(); ux();
  }
  const tick = () => {
    for (let k = 0; k < 2; k++) { const g = new Float32Array(2 * N); only ? JP.epps(Z, N, ...u(), g) : JP.sigreg(Z, N, JP.randDirs(R, 12), g); for (let i = 0; i < 2 * N; i++) Z[i] -= 0.35 * N * g[i]; }
    raf = ++n < 220 ? requestAnimationFrame(tick) : 0; if (!raf) n = 0;
    paint();
  };
  const halt = () => { cancelAnimationFrame(raf); raf = 0; };
  $('#bell-go').onclick = () => { if (raf) { halt(); paint(); } else if (reduceMotion()) { for (let i = 0; i < 219; i++) { halt(); tick(); } halt(); n = 0; paint(); } else { n = 0; tick(); } };
  chips($('#bell-shapes'), d => { halt(); shape = d.s; make(); paint(); });
  chips($('#bell-dirs'), d => { only = d.d === 'one'; paint(); });
  $('#bell-reset').onclick = () => { halt(); make(); paint(); };
  let drag = false; const turn = e => { const [x, y] = evtPos(cv, e); th = Math.atan2(cv._w / 2 - y, x - cv._w / 2); paint(); };
  cv.addEventListener('pointerdown', e => { drag = true; cv.setPointerCapture(e.pointerId); turn(e); });
  cv.addEventListener('pointermove', e => { if (drag) turn(e); });
  for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, () => { drag = false; });
  cv.tabIndex = 0; cv.addEventListener('keydown', e => { const d = { ArrowLeft: 0.06, ArrowRight: -0.06 }[e.key]; if (d) { e.preventDefault(); th += d; paint(); } });
  const um = matUpdater('bell', () => {
    const [a, b] = u(), k = [0, 1, 2, 3, 4, 5], h = k.map(i => Z[2 * i] * a + Z[2 * i + 1] * b), ks = [8, 9, 10, 11, 12, 13];
    const re = ks.map(j => { let s = 0; for (let i = 0; i < N; i++) s += Math.cos(JP.TS[j] * (Z[2 * i] * a + Z[2 * i + 1] * b)); return s / N; });
    return meq([mt('z', k.map(i => [Z[2 * i], Z[2 * i + 1]]), { of: N }), '·', mt('u', [a, b]), '=', mt('shadow h', h, { of: N })]) + mt('waves at t', [re, ks.map(j => JP.PHI[j])], { rows: ['cloud: mean cos(t·h)', 'bell: e^(−t²/2)'], cols: ks.map(j => fmt(JP.TS[j], 2)) });
  });
  const ux = mathUpdater('bell', () => tex($('#bell-tex'), `T(u) = \\int \\Big|\\underbrace{\\tfrac1N \\textstyle\\sum_i e^{\\,i t\\, u \\cdot z_i}}_{\\text{the shadow}} - \\underbrace{e^{-t^2/2}}_{\\text{a bell curve}}\\Big|^2 e^{-t^2/2}\\,dt = ${num(JP.epps(Z, N, ...u()), 3)} \\qquad \\text{SIGReg}(Z) = \\frac1M \\sum_{m=1}^{M} T(u_m) = ${num(sc.reduce((a, b) => a + b, 0) / 90, 3)}`));
  PYHOOKS.bell = { inject: () => ({ Z: Array.from({ length: N }, (_, i) => [Z[2 * i], Z[2 * i + 1]]), u: u() }), apply: e => { if (!e.Z || e.Z.length !== N) return ''; halt(); e.Z.forEach((r, i) => { Z[2 * i] = r[0]; Z[2 * i + 1] = r[1]; }); paint(); return 'the cloud moved'; } };
  new ResizeObserver(paint).observe(cv);
  make(); paint();
})();

// ---------- Demo 4: the map unfolds ----------
const LAB4 = (() => {
  const DIRS = Array.from({ length: 12 }, (_, i) => [Math.cos(i * Math.PI / 12), Math.sin(i * Math.PI / 12)]);
  const fig = $('#unfold'), MAX = { sigreg: 600, ema: 2000, none: 600 };
  const L = new Lab(fig, { guard: 'sigreg', seed: 1 }, { max: 600, onSnap: paint });
  function paint(L) {
    goLabel($('#unfold-go'), L); 
    $('#unfold-read').innerHTML = `step <b>${L.step}</b>${L.step >= L.max ? ' (done)' : ''} · prediction loss <b>${sci(L.err)}</b> · map width <b>${L.spread < 0.01 ? sci(L.spread) : fmt(L.spread)}</b> · straight-line readout of the dot: <b class="red">R² = ${fmt(L.r2, 3)}</b><br>` +
      (L.step === 0 ? 'Untrained. Press <b>▶ train</b>.' : L.spread < 0.02 ? '<b>Collapsed.</b> The loss is tiny and the map is gone.' : `${L.r2 > 0.97 ? '<b>' + knows(L.r2) + '</b> Nobody told it that positions exist.' : knows(L.r2)}`);
    um(); ux();
  }
  const um = matUpdater('unfold', () => { const P = pairOf(L); const A = L.probe.coef; return meq([mt('z', P.z), ',', mt('a', P.a, { rows: ['→', '↓'] }), '→ predictor →', mt('ẑ′', P.zh), 'vs', mt('z′', P.z1)]) + mt('straight-line readout', A, { rows: ['z₁', 'z₂', '1'], cols: ['x', 'y'], note: 'fitted after training, only to check: [x, y] = [z₁, z₂, 1] · this table' }); });
  const ux = mathUpdater('unfold', () => { const P = pairOf(L); tex($('#unfold-tex'), `L = \\underbrace{\\lVert \\hat z' - z' \\rVert^2}_{\\text{predict}} ${L.cfg.guard === 'sigreg' ? '+ \\lambda \\underbrace{\\text{SIGReg}(Z)}_{\\text{spread out}}' : ''} \\qquad \\text{now: } ${sciTex(L.err)} ${L.cfg.guard === 'sigreg' ? `+ 1 \\cdot ${sciTex(JP.sigreg(L.S.encode(L.D.x, 256), 256, DIRS))}` : ''} \\qquad \\hat z' = z + \\text{MLP}([z, a]) = \\begin{bmatrix} ${num(P.zh[0])} & ${num(P.zh[1])} \\end{bmatrix}`); });
  goBtn($('#unfold-go'), L);
  const mark = chips($('#unfold-guard'), d => { L.cfg.guard = d.g; L.max = MAX[d.g]; L.reset(); L.start(); L.paint(); });
  let seed = 1;
  $('#unfold-seed').onclick = () => { L.cfg.seed = ++seed; L.reset(); L.start(); L.paint(); };
  $('#unfold-reset').onclick = () => { seed = 1; L.cfg = { guard: 'sigreg', seed: 1 }; L.max = 600; mark('sigreg'); L.reset(); };
  PYHOOKS.unfold = { apply: e => {
    if (!e.enc || !e.pred) return ''; const flat = [...e.enc, ...e.pred].flatMap(([W, b]) => [...W.flatMap(r => [...r]), ...b]), w = Float32Array.from(flat);
    if (w.length !== JP.dump(L.S).length) return 'the shapes don\'t match the demo\'s network'; L.stop(); L.cfg.guard = 'sigreg'; L.max = 600; mark('sigreg'); L.reset(); JP.load(L.S, w); L.step = e.steps || 300; L.measure(); L.H.push([L.step, L.err, L.r2, L.spread]); L.paint(); return 'the map above is now the one Python trained'; } };
  L.paint();
  return L;
})();

// ---------- Demo 5: what it keeps, what it drops ----------
(() => {
  const fig = $('#noise'), MAX = { clean: 600, flicker: 1500, frozen: 1500 };
  const L = new Lab(fig, { guard: 'sigreg', seed: 1, world: 'flicker' }, { max: 1500, onSnap: paint });
  L.bg = 0;
  function paint(L) {
    goLabel($('#noise-go'), L); const w = L.cfg.world;
    $('#noise-bg').disabled = w !== 'frozen';
    $('#noise-read').innerHTML = `step <b>${L.step}</b>${L.step >= L.max ? ' (done)' : ''} · prediction loss <b>${sci(L.err)}</b> · readout of the dot: <b class="red">R² = ${fmt(L.r2, 3)}</b><br>` +
      (L.step < 100 ? (w === 'frozen' ? 'The same speckles in both frames. Each small net in the map is the whole room, on one of six backgrounds.' : w === 'flicker' ? 'New speckles in every frame.' : 'No speckles: the easy room.') : w === 'frozen' && L.r2 > 0.12 ? 'It still knows something about the dot, but the six small nets are shrinking and moving apart.' : w === 'frozen' ? '<b>The map now tells backgrounds apart, not positions.</b> Drag the dot: its address barely moves. Press <b>new background</b>: it jumps.' : knows(L.r2) + (w === 'flicker' ? ' The speckles can\'t be predicted, so it learned to look past them.' : ''));
    ux();
  }
  const ux = mathUpdater('noise', () => tex($('#noise-tex'), `\\text{flicker: } z' \\text{ can't be guessed from } z \\text{ if it holds speckles} \\qquad \\text{frozen: } z = f(\\text{speckles}) \\;\\Rightarrow\\; z' = z, \\quad L = 0`));
  goBtn($('#noise-go'), L);
  chips($('#noise-world'), d => { L.cfg.world = d.w; L.max = MAX[d.w]; L.noise = null; L.bg = 0; L.reset(); L.start(); L.paint(); });
  $('#noise-bg').onclick = () => { L.bg = (L.bg + 1) % 6; L.paint(); };
  $('#noise-reset').onclick = () => L.reset();
  if (!reduceMotion()) setInterval(() => { if (L.cfg.world === 'flicker' && visible(L.room)) { L.noise = null; if (!L.running) { L.drawRoom(); L.drawMap(); } } }, 160);
  whenSeen(L.map, () => { if (!L.step && !L.running) { L.start(); L.paint(); } });
  L.paint();
})();

// ---------- Demo 6: thinking before moving; Demo 7: surprise (same model) ----------
(() => {
  const fig = $('#plan'), CFG = { open: { guard: 'sigreg', seed: 1 }, wall: { guard: 'sigreg', seed: 1, wall: JP.WALL, ph: 64, lam: 0.3 } }, MAX = { open: 600, wall: 2000 };
  let SUR = null, goal = [0.88, 0.14], P = null, trail = [], going = false, timer = 0, lag = 0, msg = '', last = 0;
  const R = JP.rng(11), H = 6;
  const L = new Lab(fig, CFG.wall, { max: 2000, pace: false, onSnap: paint, hist: false });
  L.p = [0.12, 0.12];
  const ready = () => L.step >= L.max;
  // latent → room, with the readout fitted after training: only for drawing
  const toRoom = z => { const c = L.probe.coef; return [z[0] * c[0][0] + z[1] * c[1][0] + c[2][0], z[0] * c[0][1] + z[1] * c[1][1] + c[2][1]]; };
  const think = () => { P = JP.plan(L.S, L.z(L.p), L.z(goal), { R, H, N: 192, iters: 5 }); };
  const poly = (ctx, pts) => { ctx.beginPath(); pts.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.stroke(); };
  function paths(ctx, at) {
    if (!P) return;
    const T = P.tries; ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(86,124,119,0.28)'; for (const p of T[0].paths) poly(ctx, p.map(at));
    ctx.strokeStyle = 'rgba(204,42,65,0.16)'; for (const p of T[T.length - 1].paths) poly(ctx, p.map(at));
    ctx.strokeStyle = RED; ctx.lineWidth = 2.5; poly(ctx, P.path.map(at));
    for (const z of P.path.slice(1)) { const q = at(z); ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(q[0], q[1], 3, 0, 7); ctx.fill(); }
  }
  L.overRoom = (ctx, W) => {
    paths(ctx, z => { const q = toRoom(z); return [toPx(q[0], W), toPx(q[1], W)]; });
    if (trail.length > 1) { ctx.strokeStyle = FG; ctx.lineWidth = 2; ctx.setLineDash([2, 4]); poly(ctx, trail.map(q => [toPx(q[0], W), toPx(q[1], W)])); ctx.setLineDash([]); }
    star(ctx, toPx(goal[0], W), toPx(goal[1], W));
  };
  L.overMap = (ctx, W, T) => { paths(ctx, z => T(z[0], z[1])); star(ctx, ...T(...L.z(goal))); };
  L.pick = q => Math.hypot(q[0] - goal[0], q[1] - goal[1]) < 0.09 ? 'goal' : 'p';
  const again = () => { if (going) halt(); trail = []; msg = ''; clearTimeout(lag); if (!ready()) return; const wait = 70 - (performance.now() - last); if (wait <= 0) { think(); last = performance.now(); } else lag = setTimeout(() => { if (ready() && !going) { think(); last = performance.now(); L.paint(); } }, wait); };
  L.onMove = again; L.onDrag = (_, q) => { goal = q; again(); L.paint(); };
  function halt() { going = false; clearTimeout(timer); }
  function finish(m) { halt(); msg = m; L.paint(); }
  function stepOnce() {
    if (!going) return;
    think();
    L.p = JP.move(...L.p, P.acts[0] * JP.STEP, P.acts[1] * JP.STEP, L.cfg.wall); trail.push(L.p);
    if (Math.hypot(L.p[0] - goal[0], L.p[1] - goal[1]) < 0.06) return finish(`<b>Arrived in ${trail.length - 1} moves.</b> At every move it imagined 960 futures of 6 steps each, took one step, and thought again.`);
    if (trail.length > 24) return finish('<b>Stuck.</b> It happens: its idea of the wall isn\'t perfect. Move the dot a little and try again.');
    msg = `move <b>${trail.length - 1}</b> · imagining, stepping, imagining again…`; L.paint();
    timer = setTimeout(stepOnce, reduceMotion() ? 0 : 320);
  }
  function paint() {
    const b = $('#plan-go'); b.disabled = !ready(); b.textContent = going ? '❚❚ stop' : '▶ go there';
    $('#plan .jp-bar').style.visibility = ready() ? 'hidden' : 'visible'; $('#plan .jp-bar > div').style.width = (100 * L.step / L.max) + '%';
    $('#plan-read').innerHTML = !ready() ? `training a world model of this room: step <b>${L.step}</b> of ${L.max}<br>It only sees pictures of dots being nudged around.` : `the best plan ends <b class="red">${P ? fmt(P.end) : '?'}</b> from the goal, on the map · 192 plans × 5 rounds<br>` + (msg || 'Teal: the first guesses, at random. Red: the plans it narrows down to. Drag the dot or the star.');
    um(); ux(); if (SUR) SUR.paint();
  }
  const um = matUpdater('plan', () => P ? meq([mt('best plan', Array.from({ length: H }, (_, h) => [P.acts[2 * h], P.acts[2 * h + 1]]), { rows: Array.from({ length: H }, (_, h) => 'a' + sub(h + 1)), cols: ['→', '↓'] }), '→', mt('imagined z', P.path, { rows: P.path.map((_, h) => h ? 'ẑ' + sub(h) : 'z₀'), cols: ['1', '2'] }), 'goal', mt('z*', L.z(goal))]) + mt('best score per round (lower is better)', [P.tries.map(t => t.cost)], { d: 4, cols: P.tries.map((_, i) => i + 1) }) : '<p>Still training…</p>');
  const ux = mathUpdater('plan', () => tex($('#plan-tex'), `\\hat z_0 = \\text{enc}(\\text{now}), \\quad z^* = \\text{enc}(\\text{goal}) \\qquad \\hat z_{h+1} = \\text{pred}(\\hat z_h, a_{h+1}) \\qquad \\min_{a_1 \\dots a_6} \\; \\lVert \\hat z_6 - z^* \\rVert^2 + \\tfrac16 \\textstyle\\sum_h \\lVert \\hat z_h - z^* \\rVert^2${P ? ` \\qquad \\text{best plan: } \\lVert \\hat z_6 - z^* \\rVert = ${sciTex(P.end)}` : ''}`));
  $('#plan-go').onclick = () => { if (going) return finish('Stopped.'); going = true; trail = [L.p]; msg = ''; stepOnce(); };
  const setKind = k => { halt(); P = null; trail = []; msg = ''; L.cfg = { ...CFG[k] }; L.max = MAX[k]; L.p = [0.12, 0.12]; goal = [0.88, 0.14]; L.reset(); L.start(); L.paint(); };
  chips($('#plan-room'), d => setKind(d.r));
  $('#plan-reset').onclick = () => { halt(); trail = []; msg = ''; L.p = [0.12, 0.12]; goal = [0.88, 0.14]; if (ready()) think(); L.paint(); };
  const old = L.snap.bind(L); L.snap = m => { old(m); if (L.done && !P) { think(); L.paint(); if (SUR) SUR.wake(); } };
  PYHOOKS.plan = { inject: () => ({ enc: L.S.enc.map(l => [mat(l), [...l.b]]), pred: L.S.pred.map(l => [mat(l), [...l.b]]), now: [...L.frame(L.p)], goal: [...L.frame(goal)] }) };
  const mat = l => Array.from({ length: l.n }, (_, i) => [...l.W.subarray(i * l.m, (i + 1) * l.m)]);
  const kick = () => { if (!L.step && !L.running) { L.start(); L.paint(); } };
  whenSeen(L.map, kick);

  // ----- Demo 7 -----
  SUR = (() => {
    const rm = $('#sur-room'), ch = $('#sur-chart'), Q = JP.rng(21), LEN = 90;
    let p = [0.2, 0.7], v = [0.5, -0.3], E = [], play = !reduceMotion(), ev = '', trailS = [], flash = 0, lastEv = null;
    function step(kind) {
      const w = L.cfg.wall; let a = [0, 0], q, tag = '';
      if (kind === 'teleport') { do { q = [Q.u(), Q.u()]; } while ((w && JP.inWall(...q, w)) || Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.45); tag = 'teleport'; }
      else if (kind === 'ignore') { // a full push in a direction where nothing is in the way, and the dot stays put
        a = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(d => { const m = JP.move(...p, d[0] * JP.STEP, d[1] * JP.STEP, w); return [Math.hypot(m[0] - p[0], m[1] - p[1]), d]; }).sort((x, y) => y[0] - x[0])[0][1];
        q = [...p]; tag = 'ignored';
      }
      else { for (let k = 0; k < 2; k++) v[k] = clamp(v[k] + 0.35 * Q.n(), -0.8, 0.8); a = [...v]; q = JP.move(...p, a[0] * JP.STEP, a[1] * JP.STEP, w); for (let k = 0; k < 2; k++) if (Math.abs(q[k] - p[k]) < Math.abs(a[k]) * JP.STEP * 0.5) v[k] = -v[k]; }
      const z = L.z(p), zh = L.S.predict(Float32Array.from(z), Float32Array.from(a), 1), z1 = L.z(q), e = Math.hypot(zh[0] - z1[0], zh[1] - z1[1]);
      E.push({ e, tag }); if (E.length > LEN) E.shift(); if (tag) { flash = 6; lastEv = { e, tag }; } else if (flash) flash--;
      trailS.push(q); if (trailS.length > 14) trailS.shift(); if (tag === 'teleport') trailS = [q];
      p = q;
    }
    function paint() {
      const W = rm.clientWidth || 240, ctx = setup(rm, W, W); pixels(ctx, L.frame(p), 0, 0, W); if (L.cfg.wall) drawWall(ctx, L.cfg.wall, W);
      ctx.strokeStyle = 'rgba(34,39,42,0.35)'; ctx.lineWidth = 1.5; if (trailS.length > 1) poly(ctx, trailS.map(q => [toPx(q[0], W), toPx(q[1], W)]));
      if (flash) { ctx.strokeStyle = RED; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(toPx(p[0], W), toPx(p[1], W), 26 - 2 * flash, 0, 7); ctx.stroke(); }
      const w = ch.clientWidth || 300, h = W, c = setup(ch, w, h), mx = Math.max(1, ...E.map(d => d.e)), bw = w / LEN;
      c.font = `12px ${MONO}`; c.fillStyle = MUTED; c.fillText('surprise', 8, 16);
      E.forEach((d, i) => { const H = (h - 34) * d.e / mx; c.fillStyle = d.tag ? RED : TEAL; c.fillRect(i * bw, h - 4 - H, Math.max(1, bw - 0.8), H + 1); });
      const nrm = E.filter(d => !d.tag), m = nrm.reduce((s, d) => s + d.e, 0) / Math.max(1, nrm.length);
      $('#sur-read').innerHTML = !ready() ? 'Waiting for the world model in Demo 6 to finish training…' : `an ordinary step: <b>${fmt(m, 3)}</b> on average` + (lastEv ? ` · the last ${lastEv.tag === 'teleport' ? 'teleport' : 'ignored push'}: <b class="red">${fmt(lastEv.e, 2)}</b>, ${Math.round(lastEv.e / m)}× as surprising` : '<br>Nothing strange so far.');
      $('#sur-go').textContent = play ? '❚❚ pause' : '▶ play'; for (const s of ['#sur-tele', '#sur-ign', '#sur-go']) $(s).disabled = !ready();
    }
    const act = k => { step(k); paint(); };
    $('#sur-tele').onclick = () => act('teleport'); $('#sur-ign').onclick = () => act('ignore');
    $('#sur-go').onclick = () => { play = !play; paint(); };
    $('#sur-reset').onclick = () => { E = []; lastEv = null; trailS = []; p = [0.2, 0.7]; if (ready()) for (let i = 0; i < 40; i++) step(); paint(); };
    setInterval(() => { if (play && ready() && visible(rm)) { step(); paint(); } }, 130);
    whenSeen(rm, kick);
    new ResizeObserver(paint).observe(rm);
    return { paint, wake() { E = []; lastEv = null; trailS = []; p = [0.2, 0.7]; for (let i = 0; i < 40; i++) step(); paint(); } };
  })();
  L.paint();
})();

// ---------- Demo 8: what I-JEPA hides ----------
(() => {
  const cv = $('#mask-cv'), n = 14, R = JP.rng(4);
  const TOP = { multi: 54.2, block: 20.2, random: 17.6, quad: 15.5 };
  let kind = 'multi', T = [], C = null;
  const rect = (s, r) => { const h = clamp(Math.round(Math.sqrt(s * n * n * r)), 1, n), w = clamp(Math.round(Math.sqrt(s * n * n / r)), 1, n); return { x: Math.floor(R.u() * (n - w + 1)), y: Math.floor(R.u() * (n - h + 1)), w, h }; };
  const has = (b, x, y) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h, U = (a, b) => a + (b - a) * R.u();
  function make() {
    C = new Uint8Array(n * n).fill(1); T = [];
    if (kind === 'multi') { const s = U(0.15, 0.2), r = U(0.75, 1.5), c = rect(U(0.85, 1), 1); for (let i = 0; i < 4; i++) T.push(rect(s, r)); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!has(c, x, y)) C[y * n + x] = 0; }
    if (kind === 'block') T.push(rect(0.6, 1));
    if (kind === 'quad') { const k = Math.floor(R.u() * 4); for (let q = 0; q < 4; q++) if (q !== k) T.push({ x: (q % 2) * 7, y: (q >> 1) * 7, w: 7, h: 7 }); }
    if (kind === 'random') { const o = [...Array(n * n).keys()]; for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(R.u() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } for (const i of o.slice(0, 118)) T.push({ x: i % n, y: Math.floor(i / n), w: 1, h: 1 }); }
    for (const t of T) for (let y = t.y; y < t.y + t.h; y++) for (let x = t.x; x < t.x + t.w; x++) C[y * n + x] = 0;
  }
  // a cat on a wall under the moon, drawn in a 14 × 14 box
  function scene(c) {
    c.fillStyle = '#efe9e2'; c.fillRect(0, 0, 14, 14);
    c.fillStyle = '#d9a9a4'; c.beginPath(); c.arc(11, 2.8, 1.5, 0, 7); c.fill();
    c.fillStyle = '#a9bcb8'; c.beginPath(); c.moveTo(0, 9); c.lineTo(3, 5.5); c.lineTo(6, 9); c.lineTo(9, 6.5); c.lineTo(14, 9.6); c.lineTo(14, 14); c.lineTo(0, 14); c.fill();
    c.fillStyle = '#c9beb3'; c.fillRect(0, 11, 14, 3); c.strokeStyle = '#a89c90'; c.lineWidth = 0.08; for (let y = 11; y < 14; y++) { c.beginPath(); c.moveTo(0, y); c.lineTo(14, y); c.stroke(); for (let x = (y % 2) * 1.2; x < 14; x += 2.4) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 1); c.stroke(); } }
    c.fillStyle = '#3c4246'; c.beginPath(); c.ellipse(6.6, 8.9, 2, 2.5, 0, 0, 7); c.fill(); c.beginPath(); c.arc(6.6, 5.5, 1.7, 0, 7); c.fill();
    c.beginPath(); c.moveTo(5, 5); c.lineTo(5.1, 2.7); c.lineTo(6.5, 4); c.fill(); c.beginPath(); c.moveTo(8.2, 5); c.lineTo(8.1, 2.7); c.lineTo(6.7, 4); c.fill();
    c.strokeStyle = '#3c4246'; c.lineWidth = 0.6; c.lineCap = 'round'; c.beginPath(); c.moveTo(8.2, 10.6); c.bezierCurveTo(11.4, 11, 11.4, 8.4, 10, 7.4); c.stroke(); c.lineCap = 'butt';
    c.fillStyle = '#e9d27a'; c.beginPath(); c.ellipse(6, 5.4, 0.28, 0.36, 0, 0, 7); c.fill(); c.beginPath(); c.ellipse(7.2, 5.4, 0.28, 0.36, 0, 0, 7); c.fill();
  }
  function paint() {
    const W = cv.clientWidth || 380, c = setup(cv, W, W), s = W / n; c.save(); c.scale(s, s); scene(c); c.restore();
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!C[y * n + x]) { c.fillStyle = 'rgba(248,247,245,0.86)'; c.fillRect(x * s, y * s, s, s); }
    c.strokeStyle = 'rgba(34,39,42,0.13)'; c.lineWidth = 0.5; for (let i = 0; i <= n; i++) { c.beginPath(); c.moveTo(i * s, 0); c.lineTo(i * s, W); c.moveTo(0, i * s); c.lineTo(W, i * s); c.stroke(); }
    c.strokeStyle = RED; c.lineWidth = kind === 'random' ? 0.8 : 2.2; for (const t of T) { c.fillStyle = 'rgba(204,42,65,0.09)'; c.fillRect(t.x * s, t.y * s, t.w * s, t.h * s); c.strokeRect(t.x * s + 1, t.y * s + 1, t.w * s - 2, t.h * s - 2); }
    const k = C.reduce((a, b) => a + b, 0);
    $('#mask-read').innerHTML = `the encoder sees <b>${k}</b> of 196 patches (${pct(k / 196)}) · it must predict <b class="red">${T.length}</b> ${T.length === 1 ? 'block' : kind === 'random' ? 'scattered patches' : 'blocks'}<br>In the paper, after training this way: <b>${TOP[kind]}%</b> on ImageNet with 1% of the labels.`;
  }
  chips($('#mask-kind'), d => { kind = d.k; make(); paint(); });
  $('#mask-new').onclick = () => { make(); paint(); };
  new ResizeObserver(paint).observe(cv); make(); paint();
})();

// ---------- inline math in the prose and drawers ----------
if (window.renderMathInElement) renderMathInElement($('.ia'), { delimiters: [{ left: '\\(', right: '\\)', display: false }], throwOnError: false });
