// Why deep learning works: every demo on the page.
// Uses the globals from /lib/ia/figure.js, CH from /lib/ia/challenge.js and DT from core.js.
const GREY = '#bdb6ae', LINE = '#d8d2cc', MONO = '11px "JetBrains Mono", monospace';
const SUPS = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const pow10 = e => '10' + String(e).split('').map(c => SUPS[c]).join('');
// 0.0123, 3.4, or 1.2×10⁻⁷
function sci(v) {
  if (v === 0) return '0';
  const e = Math.floor(Math.log10(Math.abs(v)));
  return e < -3 || e > 4 ? `${(v / 10 ** e).toFixed(1)}×${pow10(e)}` : String(+v.toPrecision(2));
}
const texSci = v => { const e = Math.floor(Math.log10(Math.abs(v))); return e < -3 || e > 4 ? `${(v / 10 ** e).toFixed(1)} \\times 10^{${e}}` : String(+v.toPrecision(3)); };
function chips(host, on) {
  const all = $$('.chip', host), mark = b => all.forEach(c => { c.classList.toggle('on', c === b); c.setAttribute('aria-pressed', c === b); });
  mark(all.find(c => c.classList.contains('on')));
  all.forEach(c => { c.onclick = () => { mark(c); on(c); }; });
  return mark;
}
// drag anywhere on a canvas; keys(dx, dy) for the arrows
function dragOn(cv, move, keys) {
  let on = false;
  cv.addEventListener('pointerdown', e => { on = true; cv.setPointerCapture(e.pointerId); move(evtPos(cv, e), 'down'); });
  cv.addEventListener('pointermove', e => { if (on) move(evtPos(cv, e), 'move'); });
  for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, () => { if (on) { on = false; move(null, 'up'); } });
  if (keys) cv.addEventListener('keydown', e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (d) { e.preventDefault(); keys(...d); } });
}
// at most one call per frame
function framed(fn) { let id = 0; return () => { if (!id) id = requestAnimationFrame(() => { id = 0; fn(); }); }; }
function onWidth(cv, fn) { let w = 0; new ResizeObserver(() => { if (cv.clientWidth !== w) { w = cv.clientWidth; fn(); } }).observe(cv); }
function sheet(cv, h) { const W = cv.clientWidth || 400, H = typeof h === 'function' ? h(W) : h, ctx = setup(cv, W, H); ctx.font = MONO; ctx.lineJoin = 'round'; return [ctx, W, H]; }
function path(ctx, pts, color, width, dash = []) {
  ctx.setLineDash(dash); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); ctx.setLineDash([]);
}
function dot(ctx, x, y, r, fill) { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke(); }

// typeset the page's static math once KaTeX's auto-render is in
(() => {
  const go = () => window.renderMathInElement && window.renderMathInElement($('.ia') || document.body, {
    delimiters: [{ left: '\\(', right: '\\)', display: false }, { left: '\\[', right: '\\]', display: true }], throwOnError: false,
  });
  if (window.renderMathInElement) go(); else window.addEventListener('load', go);
})();

// ---------- the overview picture: molecules and wires ----------
(() => {
  const g = DT.rng(4); let a = '', b = '';
  for (let i = 0; i < 70; i++) a += `<circle cx="${(15 + 132 * g.u()).toFixed(1)}" cy="${(17 + 72 * g.u()).toFixed(1)}" r="2.2" fill="${g.u() < 0.5 ? TEAL : RED}" opacity="0.8"/>`;
  const X = l => 22 + l * 29.5, Y = i => 157 + i * 12.8;
  for (let l = 0; l < 4; l++) for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { const w = g.normal(); b += `<line x1="${X(l)}" y1="${Y(i)}" x2="${X(l + 1)}" y2="${Y(j)}" stroke="${w > 0 ? RED : TEAL}" stroke-width="${Math.min(1.4, Math.abs(w) * 0.6).toFixed(2)}" opacity="0.55"/>`; }
  for (let l = 0; l < 5; l++) for (let i = 0; i < 6; i++) b += `<circle cx="${X(l)}" cy="${Y(i)}" r="3" fill="#22272a"/>`;
  $('#ov-gas').innerHTML = a; $('#ov-net').innerHTML = b;
})();

// ---------- Demo 1: the ensemble ----------
(() => {
  const M = 4000, cv = $('#ens-cv'), hc = $('#ens-hist'), R = 3, YM = 7;
  let n = 1, x = 1, seed = 11, E = null, out = null;
  const build = () => { E = DT.ensemble(n, M, seed); };
  function draw() {
    const [c, W, H] = sheet(cv, 250), px = v => W * (v + R) / (2 * R), py = v => H / 2 - v * H / (2 * YM);
    path(c, [[0, H / 2], [W, H / 2]], LINE, 1);
    c.globalAlpha = 0.5;
    for (let m = 0; m < 40; m++) { const p = []; for (let i = 0; i <= 90; i++) { const t = -R + 2 * R * i / 90; p.push([px(t), py(E.at(m, t))]); } path(c, p, E.at(m, x) > 0 ? RED : TEAL, 1.2); }
    c.globalAlpha = 1;
    path(c, [[px(x), 0], [px(x), H]], FG, 1.5, [5, 4]);
    for (let m = 0; m < 40; m++) { c.fillStyle = FG; c.beginPath(); c.arc(px(x), py(E.at(m, x)), 2, 0, 7); c.fill(); }
    c.fillStyle = MUTED; c.fillText('x = −3', 4, H - 6); c.textAlign = 'right'; c.fillText('x = 3', W - 4, H - 6); c.textAlign = 'left';
    // histogram, in units of the theory's standard deviation
    const [h, w2, h2] = sheet(hc, 250), B = 60, S = 4, bins = new Array(B).fill(0), sd = Math.sqrt(E.K(x));
    for (const v of out) { const b = Math.floor((v / sd + S) / (2 * S) * B); if (b >= 0 && b < B) bins[b]++; }
    const dx = 2 * S / B, sc = (h2 - 34) / 0.95, base = h2 - 20;
    bins.forEach((k, i) => { const d = k / M / dx, y = Math.min(base - 4, d * sc); h.fillStyle = 'rgba(204,42,65,0.35)'; h.fillRect(w2 * i / B + 0.5, base - y, w2 / B - 1, y); });
    const p = []; for (let i = 0; i <= 120; i++) { const t = -S + 2 * S * i / 120; p.push([w2 * i / 120, base - sc * Math.exp(-t * t / 2) / Math.sqrt(2 * Math.PI)]); }
    path(h, p, TEAL, 2.5);
    h.fillStyle = MUTED; h.textAlign = 'center'; [-3, 0, 3].forEach(t => h.fillText(fmt(t * sd, 1), w2 * (t + S) / (2 * S), h2 - 6)); h.textAlign = 'left';
  }
  function paint() {
    out = E.all(x); const m = DT.moments(out); draw();
    $('#ens-nv').textContent = n;
    $('#ens-read').innerHTML = `at x = <b>${fmt(x)}</b>: variance <b>${fmt(m.m2)}</b> (theory 1 + x² = ${fmt(1 + x * x)}) · distance from a bell curve: excess kurtosis <b class="red">${fmt(m.kurt)}</b> (theory 15 ÷ ${n} = ${fmt(15 / n)})`;
    upTex();
  }
  const upTex = mathUpdater('ens', () => {
    tex($('#ens-tex'), `K(x) = \\langle f(x)^2 \\rangle = 1 + x^2 = 1 + (${num(x)})^2 = ${num(1 + x * x)}`);
    tex($('#ens-tex2'), `\\frac{\\langle f^4 \\rangle}{\\langle f^2 \\rangle^2} - 3 = \\frac{15}{n} = \\frac{15}{${n}} = ${num(15 / n)}`);
  });
  const later = framed(paint);
  $('#ens-n').oninput = e => { n = 2 ** +e.target.value; build(); later(); };
  $('#ens-new').onclick = () => { seed += 17; build(); paint(); };
  $('#ens-reset').onclick = () => { n = 1; x = 1; seed = 11; $('#ens-n').value = 0; build(); paint(); };
  const setX = v => { x = Math.round(clamp(v, -3, 3) * 20) / 20; later(); };
  dragOn(cv, p => { if (p) setX(p[0] / cv._w * 2 * R - R); }, d => setX(x + d * 0.1));
  PYHOOKS.ens = { inject: () => ({ n, x }) };
  build(); paint(); onWidth(cv, draw);
})();

// ---------- Demo 2: a circle through a deep network ----------
(() => {
  const N = 64, L = 30, FINE = 360, FAST = 108, cv = $('#crit-cv'), ch = $('#crit-chart'), cw = $('#crit-cw'), li = $('#crit-l');
  let seed = 21, net = DT.circleNet(N, L, seed), act = 'tanh', C = 3, layer = 14, fit = false, P = FINE, Z, m, th, timer = 0, settle = 0;
  function compute(p) { P = p; Z = net.run(act, C, P); m = net.measure(Z, P); th = DT.theory(act, C, L); }
  function drawCircle() {
    const [c, W, H] = sheet(cv, w => Math.min(w, 340)), z = Z[layer - 1], pts = [];
    let mx = 0, my = 0, R = 4;
    for (let p = 0; p < P; p++) pts.push([z[p * N], z[p * N + 1]]);
    if (fit) {
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), lo = Math.min, hi = Math.max;
      mx = (lo(...xs) + hi(...xs)) / 2; my = (lo(...ys) + hi(...ys)) / 2;
      R = Math.max(1e-300, hi(hi(...xs) - lo(...xs), hi(...ys) - lo(...ys)) * 0.56);
    }
    const s = Math.min(W, H) / 2 / R, q = ([x, y]) => [W / 2 + (x - mx) * s, H / 2 - (y - my) * s];
    if (!fit) { path(c, [[0, H / 2], [W, H / 2]], LINE, 1); path(c, [[W / 2, 0], [W / 2, H]], LINE, 1); }
    const Q = pts.map(q), h = P / 2;
    path(c, Q.slice(0, h + 1), RED, 2); path(c, [...Q.slice(h), Q[0]], TEAL, 2);
    dot(c, ...Q[0], 5, RED); dot(c, ...Q[P / 36], 5, FG);
    const off = Q.every(([x, y]) => x < 0 || y < 0 || x > W || y > H);
    if (off) { c.fillStyle = MUTED; c.textAlign = 'center'; c.fillText('off the paper: try zoom to fit', W / 2, 20); c.textAlign = 'left'; }
    c.fillStyle = MUTED; c.fillText(fit ? `window ${sci(2 * R)} wide` : 'window 8 wide', 6, H - 7);
    $('#crit-cap').textContent = `the circle at layer ${layer}, seen by two neurons`;
  }
  let geo = null;
  function drawChart() {
    const [c, W, H] = sheet(ch, 310), l = 42, r = 8, t = 8, b = 22, F = 1e-9;
    const all = [...th, ...m].flatMap(o => [o.size, o.gap]).map(v => Math.log10(Math.max(v, F)));
    const lo = Math.max(-9, Math.floor(Math.min(-3, ...all))), hi = Math.ceil(Math.max(1, ...all));
    const X = i => l + (W - l - r) * i / (L - 1), Y = v => t + (H - t - b) * (hi - Math.log10(Math.max(v, F))) / (hi - lo);
    geo = { l, w: W - l - r };
    c.fillStyle = MUTED; const st = hi - lo > 6 ? 2 : 1;
    for (let e = hi; e >= lo; e -= st) { path(c, [[l, Y(10 ** e)], [W - r, Y(10 ** e)]], LINE, 1); c.fillText(e === 0 ? '1' : pow10(e), 4, Y(10 ** e) + 4); }
    [1, 10, 20, 30].forEach(k => { c.textAlign = k === 30 ? 'right' : 'center'; c.fillText(k === 1 ? 'layer 1' : k, k === 1 ? X(0) + 16 : X(k - 1), H - 6); }); c.textAlign = 'left';
    path(c, [[X(layer - 1), t], [X(layer - 1), H - b]], GREY, 6);
    c.save(); c.beginPath(); c.rect(l - 2, t, W - l, H - t - b + 1); c.clip();
    for (const [k, col] of [['size', RED], ['gap', TEAL]]) {
      path(c, m.map((o, i) => [X(i), Y(o[k])]), col, 2.5); path(c, th.map((o, i) => [X(i), Y(o[k])]), FG, 1.3, [4, 4]);
    }
    c.restore();
    dot(c, X(layer - 1), Y(m[layer - 1].size), 5, RED); dot(c, X(layer - 1), Y(m[layer - 1].gap), 5, TEAL);
  }
  function verdict() {
    const a = th[14], z = th[29], g = (z.size / a.size) ** (1 / 15), r0 = th[0].gap / th[0].size, r1 = z.gap / z.size;
    if (g > 1.03) return `<b class="red">exploding</b>: each layer multiplies the size by about ${fmt(g)}`;
    if (g < 0.93) return `<b class="teal">dying</b>: each layer keeps about ${pct(g)} of the size`;
    if (r1 > 3 * r0) return '<b class="red">chaos</b>: the size is stable, but neighbours drift apart';
    if (r1 < 1e-3) return '<b class="teal">collapse</b>: the size is stable, but every input lands on the same spot';
    return '<b>critical</b>: the signal gets through, and neighbours stay neighbours';
  }
  function paint() {
    drawCircle(); drawChart();
    $('#crit-cwv').textContent = fmt(C); $('#crit-lv').textContent = layer; cw.value = C; li.value = layer;
    const o = m[layer - 1], crit = DT.ACT[act].crit;
    $('#crit-star').disabled = !crit; $('#crit-star').textContent = crit ? `set critical (${crit})` : 'no critical value';
    $('#crit-read').innerHTML = `${verdict()}.<br>layer ${layer}: size <b class="red">${sci(o.size)}</b> · gap between neighbours <b class="teal">${sci(o.gap)}</b>`;
    upTex(); upMat();
    CH.notify('crit', { act, ratio: th[L - 1].size / th[0].size, C });
  }
  const fast = framed(() => { compute(FAST); paint(); clearTimeout(settle); settle = setTimeout(() => { compute(FINE); paint(); }, 160); });
  const full = () => { clearTimeout(settle); compute(FINE); paint(); };
  function stop() { if (timer) { clearInterval(timer); timer = 0; } $('#crit-play').textContent = '▶ walk the layers'; }
  cw.oninput = () => { C = +cw.value; fast(); };
  li.oninput = () => { stop(); layer = +li.value; paint(); };
  const mark = chips($('#crit-act'), b => { act = b.dataset.a; full(); });
  $('#crit-star').onclick = () => { C = DT.ACT[act].crit; full(); };
  $('#crit-torch').onclick = () => { C = 1 / 3; full(); };
  $('#crit-fit').onclick = e => { fit = !fit; e.currentTarget.classList.toggle('on', fit); e.currentTarget.setAttribute('aria-pressed', fit); drawCircle(); };
  $('#crit-new').onclick = () => { seed += 31; net = DT.circleNet(N, L, seed); full(); };
  $('#crit-reset').onclick = () => { stop(); seed = 21; net = DT.circleNet(N, L, seed); act = 'tanh'; C = 3; layer = 14; mark($('#crit-act [data-a="tanh"]')); if (fit) $('#crit-fit').click(); full(); };
  $('#crit-play').onclick = () => {
    if (timer) { stop(); return; }
    if (reduceMotion()) { layer = L; paint(); return; }
    layer = 1; paint(); $('#crit-play').textContent = '⏸ pause';
    timer = setInterval(() => { if (layer >= L) { stop(); return; } layer++; paint(); }, 220);
  };
  const setL = k => { stop(); layer = clamp(k, 1, L); paint(); };
  dragOn(ch, p => { if (p) setL(Math.round((p[0] - geo.l) / geo.w * (L - 1)) + 1); }, d => setL(layer + d));
  const upTex = mathUpdater('crit', () => {
    const K = th[layer - 1].size, k2 = DT.stepK(act, C, K), s = { tanh: '\\tanh(z)', relu: '\\mathrm{ReLU}(z)', sigmoid: '\\mathrm{sigmoid}(z)' }[act];
    tex($('#crit-tex'), `K^{(${layer + 1})} = C_W \\,\\big\\langle ${s}^2 \\big\\rangle_{K^{(${layer})}} = ${num(C)} \\times ${texSci(k2 / C)} = ${texSci(k2)}`);
    tex($('#crit-tex2'), `D^{(\\ell+1)} \\approx \\underbrace{C_W \\langle \\sigma'(z)^2 \\rangle_K}_{\\chi_\\perp} \\, D^{(\\ell)} \\qquad \\chi_\\perp = 1 \\;\\text{ and }\\; \\chi_\\parallel = \\frac{dK^{(\\ell+1)}}{dK^{(\\ell)}} = 1`);
  });
  const upMat = matUpdater('crit', () => {
    const at = [1, 2, 5, 10, 20, 30], T = (nm, k) => mt(nm, at.map(i => [m[i - 1][k], th[i - 1][k]]), { rows: at.map(i => 'layer ' + i), cols: ['this network', 'theory'], d: 4 });
    return meq([T('size', 'size'), T('gap', 'gap')]);
  });
  PYHOOKS.crit = { inject: () => ({ act, CW: C, L, n: N }) };
  CH.register({ id: 'relu-crit', demo: '#crit', kind: 'live', topic: 'crit',
    goal: 'Switch to <b>ReLU</b> and, with the slider alone, find the strength at which the dashed line of the <b>size</b> is flat: layer 30 within 20% of layer 1.',
    hint: 'ReLU throws away half of the signal at every layer. What do you multiply a half by to get back to 1?',
    test: s => (s.act !== 'relu' ? null : s.ratio > 0.8 && s.ratio < 1.2 ? true : `layer 30 has ${sci(s.ratio)} times the size of layer 1`),
    win: 'a strength of 2 undoes the half that ReLU throws away. That is He initialization, from 2015' });
  full(); onWidth(cv, () => { drawCircle(); drawChart(); });
})();

// ---------- Demo 3: the depth-width map ----------
(() => {
  const M = 300, cv = $('#map-cv'), sw = $('#map-sw');
  let L = 16, n = 64, S;
  const l2 = Math.log2, N0 = 2, N1 = 9.3, D0 = 0.9, D1 = 6.2, pad = { l: 34, b: 24 };
  let geo;
  function drawMap() {
    const [c, W, H] = sheet(cv, 330), w = W - pad.l, h = H - pad.b, X = v => pad.l + w * (l2(v) - N0) / (N1 - N0), Y = v => h * (1 - (l2(v) - D0) / (D1 - D0));
    geo = { w, h };
    const q = 4;
    for (let i = 0; i < w; i += q) for (let j = 0; j < h; j += q) {
      const a = 5 * 2 ** (D0 + (D1 - D0) * (1 - j / h)) / 2 ** (N0 + (N1 - N0) * i / w); // 5 L/n
      c.fillStyle = `rgba(204,42,65,${(0.55 * a / (1 + a)).toFixed(3)})`; c.fillRect(pad.l + i, j, Math.min(q, w - i), Math.min(q, h - j));
    }
    c.save(); c.beginPath(); c.rect(pad.l, 0, w, h); c.clip();
    path(c, [[X(5), Y(1)], [X(5 * 512), Y(512)]], FG, 1.5, [6, 4]);
    path(c, [[X(n / 64), Y(L / 64)], [X(n * 64), Y(L * 64)]], RED, 1.5, [1.5, 4]);
    c.restore();
    c.fillStyle = FG; c.font = '12px "JetBrains Mono", monospace';
    c.fillText('overly deep', pad.l + 10, 24);
    c.textAlign = 'right'; c.fillText('simple', W - 10, h - 14);
    c.save(); c.translate(X(36), Y(36 / 5)); c.rotate(-Math.atan2(Y(1) - Y(2), X(2) - X(1))); c.textAlign = 'center'; c.fillText('wobble = signal', 0, 16); c.restore();
    c.font = MONO; c.fillStyle = MUTED; c.textAlign = 'center';
    [4, 16, 64, 256].forEach(v => c.fillText(v, X(v) + (v === 4 ? 5 : 0), H - 8)); c.textAlign = 'right'; c.fillText('width', W - 2, H - 8);
    [2, 4, 8, 16, 32, 64].forEach(v => c.fillText(v, pad.l - 5, Y(v) + 4)); c.textAlign = 'left';
    dot(c, X(n), Y(L), 8, RED);
  }
  function drawSwarm() {
    const [c, W, H] = sheet(sw, 310), l = 36, b = 22, lo = -4, hi = 2, hw = 40, w = W - l - hw - 8;
    const X = i => l + w * i / (L - 1), Y = v => (H - b) * (hi - Math.log10(Math.max(v, 1e-30))) / (hi - lo);
    c.fillStyle = MUTED; for (let e = hi - 1; e > lo; e--) { path(c, [[l, Y(10 ** e)], [W, Y(10 ** e)]], LINE, 1); c.fillText(e === 0 ? '1' : pow10(e), 4, Y(10 ** e) + 4); }
    c.fillText('layer 1', l, H - 6); c.textAlign = 'right'; c.fillText(L, l + w + 4, H - 6); c.textAlign = 'left';
    c.save(); c.beginPath(); c.rect(l, 0, W - l, H - b); c.clip(); c.globalAlpha = 0.28;
    const col = v => (v > 2 ? RED : v < 0.5 ? TEAL : FG);
    S.forEach(a => path(c, [...a].map((v, i) => [X(i), Y(v)]), col(a[L - 1]), 1));
    c.globalAlpha = 0.75;
    const bins = {}; S.forEach(a => { const k = Math.floor(clamp(Math.log10(Math.max(a[L - 1], 1e-30)), lo, hi - 0.01) * 8); bins[k] = (bins[k] || 0) + 1; });
    const mx = Math.max(...Object.values(bins));
    for (const k in bins) { const v = 10 ** ((+k + 0.5) / 8), y = Y(10 ** ((+k + 1) / 8)); c.fillStyle = col(v); c.fillRect(l + w + 6, y, hw * bins[k] / mx, (H - b) / (hi - lo) / 8 - 1); }
    c.restore();
  }
  const wtxt = v => (v < 10 ? fmt(v) : v < 1e4 ? nfmt(v) : 'astronomical');
  function paint() {
    S = DT.swarm(n, L, M, 5); drawMap(); drawSwarm();
    const end = [...S.map(a => a[L - 1])].sort((a, b) => a - b), ok = end.filter(v => v > 0.5 && v < 2).length / M, r = L / n;
    $('#map-cap').textContent = `size of the signal in ${M} networks, depth ${L} × width ${n}`;
    $('#map-read').innerHTML = `L/n = ${L}/${n} = <b class="red">${+r.toPrecision(2)}</b> · wobble (theory) <b>${wtxt(DT.wobble(n, L))}</b> · typical network ends at <b>${sci(end[M >> 1])}</b> of the right size<br><b>${pct(ok)}</b> of the networks end within 2× of the right size.` + (ok > 0.95 ? ' Any roll of the dice will do.' : ok < 0.2 ? ' You would need real luck.' : '');
    $$('#map-pre .chip').forEach(b => { const on = +b.dataset.l === L && +b.dataset.n === n; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    upTex();
  }
  const upTex = mathUpdater('map', () => {
    const v = DT.wobble(n, L);
    tex($('#map-tex'), `\\text{wobble} = \\langle (G-1)^2 \\rangle = \\Big(1 + \\frac{5}{n}\\Big)^{L-1} - 1 = \\Big(1 + \\frac{5}{${n}}\\Big)^{${L - 1}} - 1 = ${texSci(v)} \\qquad \\approx 5\\,\\frac{L}{n} \\text{ when small}`);
  });
  const later = framed(paint);
  $$('#map-pre .chip').forEach(b => { b.onclick = () => { L = +b.dataset.l; n = +b.dataset.n; paint(); }; });
  const set = (ln, ld) => { n = Math.round(2 ** clamp(ln, 2, 9)); L = Math.round(2 ** clamp(ld, 1, 6)); later(); };
  dragOn(cv, p => { if (p) set(N0 + (N1 - N0) * (p[0] - pad.l) / geo.w, D0 + (D1 - D0) * (1 - p[1] / geo.h)); }, (dx, dy) => { if (dx) set(l2(n) + dx * 0.25, l2(L)); else { L = clamp(L + dy, 2, 64); later(); } });
  PYHOOKS.map = { inject: () => ({ L, n }) };
  CH.register({ id: 'same-ratio', demo: '#map', kind: 'predict',
    goal: 'Make your call before you try it: which design gives the bigger wobble at the last layer?',
    choices: ['8 deep × 64 wide', '32 deep × 256 wide', 'about the same'],
    reveal: (k, done) => setTimeout(() => {
      const f = (nn, LL) => { const s = DT.swarm(nn, LL, 6000, 77).map(a => a[LL - 1]); return s.filter(v => v > 0.5 && v < 2).length / s.length; };
      const a = f(64, 8), b = f(256, 32);
      done({ ok: k === 2, text: `in 6,000 networks of each, ${pct(a)} of the 8 × 64 ones and ${pct(b)} of the 32 × 256 ones end within 2× of the right size. Same L/n, same luck` });
    }, 30) });
  paint(); onWidth(cv, () => { drawMap(); drawSwarm(); });
})();

// ---------- Demo 4: the frozen twin ----------
(() => {
  const XS = [-1.8, -1.1, -0.4, 0.4, 1.1, 1.8], Y0 = [-0.6, 0.8, 0.3, -0.8, 0.2, 1], GRIDX = Array.from({ length: 97 }, (_, i) => -2.4 + 4.8 * i / 96), STEPS = 1600, YM = 2;
  const cv = $('#duel-cv');
  let ys = [...Y0], n = 16, seed = 2, D, raf = 0, pick = -1, sel = -1;
  const W2 = () => cv._w, X = v => W2() * (v + 2.4) / 4.8, Y = v => cv._h * (0.5 - v / (2 * YM));
  function draw() {
    const [c, W, H] = sheet(cv, w => (w < 500 ? 250 : 320));
    path(c, [[0, H / 2], [W, H / 2]], LINE, 1);
    path(c, GRIDX.map((x, i) => [X(x), Y(D.init[i])]), GREY, 1.5);
    const cur = D.curve();
    path(c, GRIDX.map((x, i) => [X(x), Y(cur[i])]), RED, 3);
    path(c, GRIDX.map((x, i) => [X(x), Y(D.twg[i])]), TEAL, 2.5, [7, 5]);
    XS.forEach((x, i) => dot(c, X(x), Y(ys[i]), 7, i === sel ? RED : FG));
  }
  function paint() {
    draw();
    const h = D.step ? `step <b>${D.step}</b> · average squared error <b>${sci(D.loss())}</b><br>curves are <b>${fmt(D.apart())}</b> apart · the kernel moved by <b class="red">${pct(D.moved())}</b> of its size (the twin's: 0%)` : `width ${n}: <b>${nfmt(D.net.params)}</b> parameters for 6 points. The two curves are the same until you train.`;
    $('#duel-read').innerHTML = h; upTex(); upMat();
  }
  function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; $('#duel-run').textContent = `▶ train ${STEPS} steps`; }
  function start() { stop(); D = DT.duel(n, XS, ys, GRIDX, seed); }
  function train() {
    start();
    if (reduceMotion()) { D.advance(STEPS); paint(); return; }
    $('#duel-run').textContent = '⏸ stop';
    const tick = () => { D.advance(20); paint(); if (D.step < STEPS) raf = requestAnimationFrame(tick); else stop(); };
    raf = requestAnimationFrame(tick);
  }
  // after an edit: the finished result straight away for small networks, the starting curve for big ones
  function quick() { start(); if (n <= 16) D.advance(STEPS); paint(); }
  const quickSoon = framed(quick);
  chips($('#duel-n'), b => { n = +b.dataset.n; start(); paint(); });
  $('#duel-run').onclick = () => { if (raf) { stop(); paint(); } else train(); };
  $('#duel-back').onclick = () => { start(); paint(); };
  $('#duel-new').onclick = () => { seed++; quick(); };
  $('#duel-reset').onclick = () => { ys = [...Y0]; seed = 2; quick(); };
  const setY = (i, v) => { ys[i] = Math.round(clamp(v, -1.6, 1.6) * 20) / 20; quickSoon(); };
  dragOn(cv, (p, how) => {
    if (how === 'down') { sel = -1; let best = 40; pick = -1; XS.forEach((x, i) => { const d = Math.abs(X(x) - p[0]); if (d < best) { best = d; pick = i; } }); }
    if (how === 'up') { pick = -1; return; }
    if (pick >= 0) setY(pick, (0.5 - p[1] / cv._h) * 2 * YM);
  }, (dx, dy) => { // arrows: left and right pick a point (drawn red), up and down move it
    if (sel < 0) sel = 0; else if (dx) sel = clamp(sel + dx, 0, XS.length - 1);
    if (dy) setY(sel, ys[sel] + dy * 0.1); else draw();
  });
  cv.addEventListener('blur', () => { sel = -1; draw(); });
  const upTex = mathUpdater('duel', () => {
    tex($('#duel-tex'), `\\Delta f(x) = -\\eta \\sum_{i=1}^{6} \\Theta(x, x_i)\\,\\big(f(x_i) - y_i\\big) + \\dots \\qquad \\eta = ${texSci(D.lr)}`);
    tex($('#duel-tex2'), `\\frac{\\lVert \\Theta_{\\text{now}} - \\Theta_{\\text{start}} \\rVert}{\\lVert \\Theta_{\\text{start}} \\rVert} = ${num(D.moved())} \\quad \\text{at } n = ${n},\\ \\text{step } ${D.step}`);
  });
  const lab = XS.map(x => 'x=' + fmt(x, 1));
  const upMat = matUpdater('duel', () => meq([mt('kernel at the start (the twin keeps this)', D.T0, { rows: lab, cols: lab }), '→', mt('kernel now', D.Tnow(), { rows: lab, cols: lab })]));
  PYHOOKS.duel = { inject: () => ({ xs: XS, ys, n }) };
  cv.style.height = 'auto'; quick(); onWidth(cv, draw);
})();

// ---------- Demo 5: the best ratio ----------
(() => {
  const cv = $('#info-cv'), acts = ['relu', 'linear', 'tanh'];
  let act = 'relu', nL = 10;
  function draw() {
    const [c, W, H] = sheet(cv, 260), l = 10, b = 24, r0 = -3, r1 = 0, top = DT.info(DT.rStar(5, nL), 5, nL) * 1.18;
    const X = r => l + (W - l - 10) * (Math.log10(r) - r0) / (r1 - r0), Y = v => (H - b) * (1 - v / top);
    c.fillStyle = MUTED; [[0.001, '0.001'], [0.01, '0.01'], [0.1, '0.1'], [1, '1']].forEach(([r, t], i) => { path(c, [[X(r), 0], [X(r), H - b]], LINE, 1); c.textAlign = i === 0 ? 'left' : i === 3 ? 'right' : 'center'; c.fillText(t, X(r), H - 7); });
    c.textAlign = 'center'; c.fillText('L/n, log scale', X(0.0316), H - 7); c.textAlign = 'left';
    c.save(); c.beginPath(); c.rect(0, 0, W, H - b); c.clip();
    for (const a of [...acts.filter(k => k !== act), act]) {
      const on = a === act, p = [], nu = DT.ACT[a].nu; for (let i = 0; i <= 300; i++) { const r = 10 ** (r0 + 3 * i / 300); p.push([X(r), Y(Math.max(-top, DT.info(r, nu, nL)))]); }
      path(c, p, on ? RED : GREY, on ? 3 : 1.5);
    }
    c.restore();
    const r = DT.rStar(DT.ACT[act].nu, nL), y = Y(DT.info(r, DT.ACT[act].nu, nL));
    path(c, [[X(r), y], [X(r), H - b]], RED, 1.5, [4, 4]); dot(c, X(r), y, 6, RED);
  }
  function paint() {
    draw(); const nu = DT.ACT[act].nu, r = DT.rStar(nu, nL), d = Math.round(r * 512);
    $('#info-nv').textContent = nL;
    $('#info-read').innerHTML = `${DT.ACT[act].name}: best L/n ≈ <b class="red">${+r.toPrecision(2)}</b><br>for a plain network 512 wide, that is about <b>${Math.max(1, d)}</b> layers.`;
    upTex();
  }
  const upTex = mathUpdater('info', () => {
    const nu = DT.ACT[act].nu, nt = act === 'tanh' ? '\\tfrac{2}{3}' : nu;
    tex($('#info-tex'), `I(r) = \\underbrace{\\frac{m^2}{8} (\\nu r)^2}_{\\text{helps}} - \\underbrace{\\frac{m^2 (20 + 6m)}{48} (\\nu r)^3}_{\\text{hurts}} + \\dots \\qquad m = ${nL / 2},\\ \\nu = ${nt}`);
    tex($('#info-tex2'), `r^\\star = \\frac{4}{20 + 3 n_L} \\cdot \\frac{1}{\\nu} = \\frac{4}{20 + 3 \\cdot ${nL}} \\cdot \\frac{1}{${nt}} = ${DT.rStar(nu, nL).toFixed(4)}`);
  });
  chips($('#info-act'), b => { act = b.dataset.a; paint(); });
  $('#info-n').oninput = e => { nL = +e.target.value; paint(); };
  $('#info-reset').onclick = () => { nL = 10; $('#info-n').value = 10; $('#info-act [data-a="relu"]').click(); };
  PYHOOKS.info = { inject: () => ({ nL }) };
  paint(); onWidth(cv, draw);
})();

// ---------- Demo 6: two ways to count ----------
(() => {
  let n = 4096, d = 100;
  const nice = v => (v >= 1e15 ? sci(v) : fmtCount(v));
  function paint() {
    const w = 8 * n * n, a = d + d * (d + 1), b = d ** 4, MX = 25;
    const row = (t, v, c, ap) => `<div class="dt-bar"><span>${t}</span><span class="track"><div style="width:${(100 * Math.log10(v) / MX).toFixed(1)}%;background:${c}"></div></span><span class="v">${ap ? '~' : ''}${nice(v)}</span></div>`;
    $('#count-bars').innerHTML = row('weights (8 layers)', w, FG) + row('infinite-width theory', a, TEAL) + row('+ first 1/n correction', b, RED, true);
    $('#count-nv').textContent = nfmt(n); $('#count-dv').textContent = fmtCount(d);
    $('#count-read').innerHTML = w > a ? `The simple description needs <b>${fmtCount(w / a)}×</b> fewer numbers than the network has weights.` : `With this many examples, even the simple description needs <b>more</b> numbers than the network has weights (${fmtCount(a / w)}×).`;
    upTex();
  }
  const upTex = mathUpdater('count', () => tex($('#count-tex'), `N_A + \\frac{N(N+1)}{2} + \\frac{N(N+1)}{2} = N_A + N(N+1) = \\text{${nice(d + d * (d + 1))}} \\qquad N = \\text{${fmtCount(d)}}`));
  $('#count-n').oninput = e => { n = 2 ** +e.target.value; paint(); };
  $('#count-d').oninput = e => { d = Math.round(10 ** +e.target.value); paint(); };
  $('#count-reset').onclick = () => { n = 4096; d = 100; $('#count-n').value = 12; $('#count-d').value = 2; paint(); };
  paint();
})();
