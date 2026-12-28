// Why long context costs so much: every demo on the page.
// Uses the globals from /lib/ia/figure.js ($, setup, mt, tex, matUpdater, PYHOOKS, ...); nothing here is global
// except LC (the toy model and the real configs), so it can't collide with them.

const LC = (() => {
  // ---------- the toy model: one attention head, 8 numbers per token, fixed seeds ----------
  const TEXT = 'Alice Nguyen ordered a bowl of phở at the corner stall on Hàng Bạc street. The broth had simmered all night, so she added only lime, basil and a little chili. Her brother Bảo arrived late, stole the last spring roll, and asked what she was reading. A very long book, she said, about why long books are hard for language models to remember.';
  const WORDS = TEXT.split(' ');
  const D = 8;
  function rng(seed) {
    return () => {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gauss(r) { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }
  function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  const r3 = v => Math.round(v * 1000) / 1000; // 3 decimals, so Python gets exactly the same numbers
  const mat = (seed, r, c, s) => { const g = rng(seed); return Array.from({ length: r }, () => Array.from({ length: c }, () => r3(gauss(g) * s))); };
  const WQ = mat(11, D, D, 0.45), WK = mat(22, D, D, 0.45), WV = mat(33, D, D, 0.5);
  const clean = w => w.toLowerCase().replace(/[.,!?;:"]/g, '') || w;
  function embed(word, pos) {
    const g = rng(hash(clean(word)));
    return Array.from({ length: D }, (_, i) => r3(gauss(g) + 0.6 * (i % 2 ? Math.cos : Math.sin)(pos / Math.pow(6, Math.floor(i / 2)))));
  }
  const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
  const vecmat = (x, W) => W[0].map((_, j) => { let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * W[i][j]; return s; });
  // everything about a list of words: X, Q, K, V, causal scores and weights
  function run(words) {
    const X = words.map((w, t) => embed(w, t));
    const Q = X.map(x => vecmat(x, WQ)), K = X.map(x => vecmat(x, WK)), V = X.map(x => vecmat(x, WV));
    const S = Q.map((q, i) => K.map((k, j) => (j <= i ? dot(q, k) / Math.sqrt(D) : -Infinity)));
    const A = S.map(row => { const m = Math.max(...row); const e = row.map(s => Math.exp(s - m)); const z = e.reduce((a, b) => a + b, 0); return e.map(v => v / z); });
    return { X, Q, K, V, S, A };
  }
  const toks = s => s.split(/\s+/).filter(Boolean);

  // ---------- real models: numbers from each model's published config.json (see the sources drawer) ----------
  // L layers, H query heads, KV key/value heads, hd numbers per head, ctx longest context, wbytes = size of the
  // published bf16 safetensors weights (the index's total_size), win = sliding window (Mistral).
  const MODELS = [
    { id: 'llama31-8b', label: 'Llama 3.1 8B', L: 32, H: 32, KV: 8, hd: 128, ctx: 131072, wbytes: 16060522496, repo: 'unsloth/Meta-Llama-3.1-8B' },
    { id: 'llama2-7b', label: 'Llama 2 7B', L: 32, H: 32, KV: 32, hd: 128, ctx: 4096, wbytes: 13476831232, repo: 'unsloth/llama-2-7b' },
    { id: 'mistral-7b', label: 'Mistral 7B v0.1', L: 32, H: 32, KV: 8, hd: 128, ctx: 32768, win: 4096, wbytes: 14483464192, repo: 'mistralai/Mistral-7B-v0.1' },
    { id: 'falcon-7b', label: 'Falcon 7B', L: 32, H: 71, KV: 1, hd: 64, ctx: 2048, wbytes: 14434379520, repo: 'tiiuae/falcon-7b' },
    { id: 'qwen3-30b', label: 'Qwen3 30B-A3B', L: 48, H: 32, KV: 4, hd: 128, ctx: 40960, wbytes: 61064245248, repo: 'Qwen/Qwen3-30B-A3B' },
    { id: 'llama31-70b', label: 'Llama 3.1 70B', L: 80, H: 64, KV: 8, hd: 128, ctx: 131072, wbytes: 141107412992, repo: 'unsloth/Meta-Llama-3.1-70B' },
  ];
  const perTok = m => m.L * m.KV * m.hd * 2 * 2; // layers × KV heads × numbers per head × (K and V) × 2 bytes (bf16)
  const cacheBytes = (m, n) => perTok(m) * Math.min(n, m.win || Infinity);
  const GB = b => { // decimal units, like model.inside and download pages
    if (b >= 1e12) return +(b / 1e12).toPrecision(3) + ' TB';
    if (b >= 1e9) return +(b / 1e9).toPrecision(3) + ' GB';
    if (b >= 1e6) return +(b / 1e6).toPrecision(3) + ' MB';
    if (b >= 1e3) return +(b / 1e3).toPrecision(3) + ' KB';
    return Math.round(b) + ' bytes';
  };
  const KiB = b => (b % 1024 === 0 ? (b / 1024) + ' KiB' : GB(b));
  // H100 SXM: 80 GB, 3.35 TB/s, 989 TFLOPS dense bf16 (NVIDIA datasheet: 1,979 with sparsity, half without)
  const H100 = { mem: 80e9, bw: 3.35e12, flops: 989e12 };

  // shading in the series' colours: red positive, teal negative, alpha up to 0.42 (×k)
  const shade = (v, mx, k = 1) => { const t = Math.max(-1, Math.min(1, v / (mx || 1))), a = (Math.abs(t) * 0.42 * k).toFixed(3); return t >= 0 ? `rgba(204,42,65,${a})` : `rgba(86,124,119,${a})`; };
  const round = v => Math.round(v * 1e6) / 1e6;
  return { TEXT, WORDS, D, WQ, WK, WV, run, toks, MODELS, perTok, cacheBytes, GB, KiB, H100, shade, round, dot };
})();

const lcPyMats = words => { const r = LC.run(words); return { words, X: r.X, WQ: LC.WQ, WK: LC.WK, WV: LC.WV }; };
const lcLatexBytes = s => s.replace(/ (\w+)$/, '\\text{ $1}');

// ---------- Demo 1: the score grid ----------
(() => {
  const root = $('#grid');
  if (!root) return;
  const cv = $('#g-cv'), ch = $('#g-chart');
  const NMAX = LC.WORDS.length, N0 = 12;
  let n = N0, hover = null, cell = 6, R = null, drag = false;
  const words = () => LC.WORDS.slice(0, n);
  function compute() { R = LC.run(words()); }
  function draw() {
    const W = Math.min(cv.parentElement.clientWidth, 380), P = 14;
    const ctx = setup(cv, W, W);
    cell = (W - P) / NMAX;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, W);
    // room to grow: the whole 64 × 64
    ctx.strokeStyle = 'rgba(34,39,42,0.06)'; ctx.lineWidth = 1;
    for (let i = 0; i <= NMAX; i += 8) {
      ctx.beginPath(); ctx.moveTo(i * cell + 0.5, 0); ctx.lineTo(i * cell + 0.5, NMAX * cell); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * cell + 0.5); ctx.lineTo(NMAX * cell, i * cell + 0.5); ctx.stroke();
    }
    for (let i = 0; i < n; i++) {
      const row = R.A[i], mx = Math.max(...row);
      for (let j = 0; j < n; j++) {
        const x = j * cell, y = i * cell;
        if (j <= i) { ctx.fillStyle = `rgba(204,42,65,${(0.06 + 0.8 * row[j] / mx).toFixed(3)})`; ctx.fillRect(x + 0.3, y + 0.3, cell - 0.6, cell - 0.6); }
        // after the diagonal: left blank, as in the tiny GPT's maps (a word only looks back)
      }
    }
    if (hover && hover[0] < n && hover[1] < n) { ctx.strokeStyle = FG; ctx.lineWidth = 1.5; ctx.strokeRect(hover[1] * cell, hover[0] * cell, cell, cell); }
    ctx.strokeStyle = FG; ctx.lineWidth = 1.5; ctx.strokeRect(0.75, 0.75, n * cell - 0.75, n * cell - 0.75);
    // the handle
    const hx = n * cell, hy = n * cell;
    ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(Math.min(hx, W - 7), Math.min(hy, W - 7), 6.5, 0, 7); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(Math.min(hx, W - 7), Math.min(hy, W - 7), 3, 0, 7); ctx.stroke();
  }
  function chart() {
    const W = Math.max(200, ch.parentElement.clientWidth), H = 120, P = { l: 44, r: 8, t: 8, b: 20 };
    const ctx = setup(ch, W, H);
    const xs = v => P.l + (v / NMAX) * (W - P.l - P.r), ymax = NMAX * (NMAX + 1) / 2, ys = v => H - P.b - (v / ymax) * (H - P.t - P.b);
    ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.strokeStyle = 'rgba(34,39,42,0.15)'; ctx.lineWidth = 1;
    for (const v of [0, 1000, 2000]) { ctx.beginPath(); ctx.moveTo(P.l, ys(v) + 0.5); ctx.lineTo(W - P.r, ys(v) + 0.5); ctx.stroke(); ctx.textAlign = 'right'; ctx.fillText(nfmt(v), P.l - 4, ys(v) + 3.5); }
    ctx.textAlign = 'center'; for (const v of [0, 16, 32, 48, 64]) ctx.fillText(v, xs(v), H - 6);
    const line = (f, c, w, dash) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.setLineDash(dash || []); ctx.beginPath(); for (let k = 0; k <= NMAX; k++) { const X = xs(k), Y = ys(f(k)); k ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); } ctx.stroke(); ctx.setLineDash([]); };
    line(k => k, TEAL, 2);
    line(k => k * (k + 1) / 2, RED, 2);
    ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(xs(n), ys(n * (n + 1) / 2), 4, 0, 7); ctx.fill();
    ctx.fillStyle = TEAL; ctx.beginPath(); ctx.arc(xs(n), ys(n), 4, 0, 7); ctx.fill();
  }
  function stats() {
    const sc = n * (n + 1) / 2;
    $('#g-words').innerHTML = words().map((w, i) => (i === n - 1 ? `<b class="red">${esc(w)}</b>` : esc(w))).join(' ');
    $('#g-stats').innerHTML = `<div><span class="big">${n}</span> tokens</div>
      <div>grid: ${n} × ${n} = <b>${nfmt(n * n)}</b> cells</div>
      <div>scores computed (below the diagonal): <b class="red">${nfmt(sc)}</b></div>
      <div>K and V rows kept: <b class="teal">${n}</b></div>`;
    const big = [1024, 8192, 32768, 131072];
    $('#g-real').innerHTML = `<table class="lc-t"><tr><th>tokens</th><th>scores, one head</th><th>× 32 heads × 32 layers</th><th>one head's grid, f32</th></tr>` +
      big.map(m => `<tr><td>${nfmt(m)}</td><td>${fmtCount(m * (m + 1) / 2)}</td><td>${fmtCount(m * (m + 1) / 2 * 1024)}</td><td>${LC.GB(m * m * 4)}</td></tr>`).join('') + '</table>';
    if (hover && hover[0] < n && hover[1] < n) {
      const [i, j] = hover;
      $('#g-hover').innerHTML = j <= i ? `<b>${esc(LC.WORDS[i])}</b> looks at <b>${esc(LC.WORDS[j])}</b>: score ${fmt(R.S[i][j])}, weight ${(R.A[i][j] * 100).toFixed(1)}%` : `<b>${esc(LC.WORDS[i])}</b> can't see <b>${esc(LC.WORDS[j])}</b> yet: it comes later (masked)`;
    } else $('#g-hover').innerHTML = 'Hover or tap a cell to read it.';
  }
  function paint() { compute(); draw(); chart(); stats(); upMat(); upTex(); }
  const setN = v => { v = clamp(Math.round(v), 1, NMAX); if (v !== n) { n = v; paint(); } };
  const cellAt = e => { const [x, y] = evtPos(cv, e); return [Math.floor(y / cell), Math.floor(x / cell)]; };
  cv.addEventListener('pointerdown', e => {
    const [x, y] = evtPos(cv, e), hx = n * cell, reach = e.pointerType === 'mouse' ? 22 : 32;
    if (Math.hypot(x - hx, y - hx) < reach) { drag = true; cv.setPointerCapture(e.pointerId); return; }
    const h = cellAt(e);
    if (h[0] >= n || h[1] >= n) { setN(Math.max(h[0], h[1]) + 1); drag = true; cv.setPointerCapture(e.pointerId); return; } // grow to here
    hover = h; draw(); stats();
  });
  cv.addEventListener('pointermove', e => {
    const [x, y] = evtPos(cv, e);
    if (drag) { setN(Math.max(x, y) / cell); return; }
    cv.style.cursor = Math.hypot(x - n * cell, y - n * cell) < 22 ? 'nwse-resize' : 'crosshair';
    if (e.pointerType === 'mouse') { const h = cellAt(e); if (!hover || h[0] !== hover[0] || h[1] !== hover[1]) { hover = h; draw(); stats(); } }
  });
  const end = () => { drag = false; };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  cv.addEventListener('pointerleave', () => { if (!drag && hover) { hover = null; draw(); stats(); } });
  cv.addEventListener('keydown', e => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (d) { e.preventDefault(); setN(n + d * (e.shiftKey ? 8 : 1)); }
  });
  $('#g-x2').onclick = () => setN(n * 2 > NMAX ? Math.max(1, Math.floor(n / 2)) : n * 2);
  $('#g-reset').onclick = () => { hover = null; n = -1; setN(N0); };
  const upMat = matUpdater('grid', () => {
    const k = Math.min(n, 10), lab = LC.WORDS.slice(0, n);
    return mt('weights (each row sums to 1)', R.A.slice(n - k).map(r => r.slice(0, k)), { rows: lab.slice(n - k), cols: lab.slice(0, k), of: n, note: n > 10 ? `last ${k} rows, first ${k} columns of ${n} × ${n}` : '' });
  });
  const upTex = mathUpdater('grid', () => {
    tex($('#g-tex'), `s_{ij} = \\frac{q_i \\cdot k_j}{\\sqrt{d_k}} \\;\\; (j \\le i,\\; d_k = 8) \\qquad \\#\\text{scores} = \\frac{T(T+1)}{2} = \\frac{${n} \\cdot ${n + 1}}{2} = ${nfmt(n * (n + 1) / 2)}`);
    tex($('#g-tex2'), `\\frac{(2T)(2T+1)}{2} \\approx 4 \\cdot \\frac{T(T+1)}{2} \\qquad 131072 \\text{ tokens}: \\; \\frac{131072 \\cdot 131073}{2} \\approx 8.59 \\times 10^{9} \\text{ per head, per layer}`);
  });
  PYHOOKS.grid = { inject: () => lcPyMats(words()) };
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { draw(); chart(); }, 100); });
  paint();
})();

// ---------- Demo 2: the KV cache, one row per token ----------
(() => {
  const root = $('#kv');
  if (!root) return;
  const inp = $('#kv-in'), cv = $('#kv-cv');
  const START = LC.WORDS.slice(0, 7).join(' ');
  let cache = true, words = [], R = null, flash = 0, prevN = 0, timer = null, raf = 0;
  const NMAX = 64;
  function read() {
    words = LC.toks(inp.value).slice(0, NMAX);
    R = LC.run(words);
    const n = words.length;
    if (n > prevN) flash = performance.now();
    prevN = n;
    paint();
  }
  function draw() {
    const n = words.length, W = Math.max(280, cv.parentElement.clientWidth);
    const rowH = n ? clamp(Math.floor(300 / n), 5, 18) : 18, H = Math.max(60, n * rowH + 26);
    const ctx = setup(cv, W, H);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    const lab = W < 420 ? 64 : 96, cw = Math.min(14, Math.floor((W - lab - 110) / 17)), gap = 8;
    const xK = lab, xV = xK + 8 * cw + gap, xA = xV + 8 * cw + gap + 4, aw = W - xA - 8;
    ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.textAlign = 'center';
    ctx.fillText('K', xK + 4 * cw, 12); ctx.fillText('V', xV + 4 * cw, 12); ctx.textAlign = 'left'; ctx.fillText(W < 420 ? 'newest looks at' : 'what the newest token looks at', xA, 12);
    if (!n) { ctx.fillText('type something above', lab, 40); return; }
    const t = (performance.now() - flash) / 600, glow = reduceMotion() ? 0 : Math.max(0, 1 - t);
    let mk = 0; for (const r of R.K.concat(R.V)) for (const v of r) mk = Math.max(mk, Math.abs(v));
    const last = R.A[n - 1], amax = Math.max(...last);
    for (let i = 0; i < n; i++) {
      const y = 20 + i * rowH, fresh = i === n - 1 || !cache;
      if (rowH >= 10) { ctx.fillStyle = i === n - 1 ? RED : FG; ctx.textAlign = 'right'; ctx.font = `${Math.min(11.5, rowH - 1)}px JetBrains Mono, monospace`; let w = words[i]; if (w.length > 11) w = w.slice(0, 10) + '…'; ctx.fillText(w, lab - 8, y + rowH - 3); }
      for (const [X, M] of [[xK, R.K[i]], [xV, R.V[i]]]) for (let j = 0; j < 8; j++) {
        ctx.fillStyle = LC.shade(M[j], mk, 1.8); ctx.fillRect(X + j * cw + 0.5, y + 0.5, cw - 1, rowH - 1);
      }
      if (fresh) { // computed in this step
        ctx.strokeStyle = `rgba(204,42,65,${(0.35 + 0.65 * glow).toFixed(2)})`; ctx.lineWidth = i === n - 1 ? 2 : 1.2;
        ctx.strokeRect(xK - 1, y, 16 * cw + gap + 2, rowH);
      }
      ctx.fillStyle = `rgba(204,42,65,${(0.15 + 0.75 * last[i] / amax).toFixed(3)})`;
      ctx.fillRect(xA, y + 1, Math.max(1, aw * last[i]), rowH - 2);
    }
    if (glow > 0) { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); }
  }
  function stats() {
    const n = words.length, m = LC.MODELS[0];
    const rowsC = n, rowsN = n * (n + 1) / 2, scC = n * (n + 1) / 2, scN = n * (n + 1) * (n + 2) / 6;
    $('#kv-step').innerHTML = n ? (cache
      ? `this token: computed <b class="red">1</b> new K and V row, reused <b>${n - 1}</b> from the cache, <b>${n}</b> scores`
      : `this token: recomputed <b class="red">${n}</b> K and V rows and <b>${nfmt(n * (n + 1) / 2)}</b> scores for the whole text`) : '';
    $('#kv-tot').innerHTML = `<table class="lc-t"><tr><th>since the first token</th><th>K, V rows computed</th><th>scores computed</th></tr>
      <tr class="${cache ? 'on' : ''}"><td>with the cache</td><td>${nfmt(rowsC)}</td><td>${nfmt(scC)}</td></tr>
      <tr class="${cache ? '' : 'on'}"><td>without</td><td>${nfmt(rowsN)}</td><td>${nfmt(scN)}</td></tr></table>
      <div class="small">The cache itself: ${n} rows × (8 + 8) numbers here. In Llama 3.1 8B the same ${n} tokens would hold <b>${LC.GB(LC.cacheBytes(m, n))}</b> (${LC.KiB(LC.perTok(m))} each).</div>`;
  }
  function paint() { draw(); stats(); upMat(); upTex(); }
  inp.addEventListener('input', () => { stop(); read(); });
  $$('#kv-mode .chip').forEach(b => b.onclick = () => { cache = b.dataset.c === '1'; $$('#kv-mode .chip').forEach(x => x.classList.toggle('on', x === b)); flash = performance.now(); paint(); });
  function stop() { clearInterval(timer); timer = null; $('#kv-play').classList.remove('on'); $('#kv-play').textContent = '▶ type for me'; }
  $('#kv-play').onclick = () => {
    if (timer) return stop();
    $('#kv-play').classList.add('on'); $('#kv-play').textContent = '⏸ pause';
    timer = setInterval(() => {
      const n = LC.toks(inp.value).length;
      if (n >= LC.WORDS.length) return stop();
      inp.value = LC.WORDS.slice(0, n + 1).join(' '); read();
    }, reduceMotion() ? 60 : 450);
  };
  $('#kv-reset').onclick = () => { stop(); inp.value = START; prevN = 0; cache = true; $$('#kv-mode .chip').forEach(x => x.classList.toggle('on', x.dataset.c === '1')); read(); };
  const upMat = matUpdater('kv', () => {
    const n = words.length; if (!n) return '<p class="small">Type some words first.</p>';
    const k = Math.min(n, 8), lab = words.slice(n - k);
    return mt('K cache', R.K.slice(n - k), { rows: lab, of: n, note: n > k ? `last ${k} of ${n} rows` : '' }) + mt('V cache', R.V.slice(n - k), { rows: lab, of: n }) + mt('newest token: weights', R.A[n - 1].slice(n - k), { rows: lab });
  });
  const upTex = mathUpdater('kv', () => {
    const n = words.length;
    tex($('#kv-tex'), `k_j = x_j W_K, \\quad v_j = x_j W_V \\quad\\text{(once per token, then kept)} \\qquad a_{ij} = \\frac{e^{s_{ij}}}{\\sum_{j' \\le i} e^{s_{ij'}}} \\qquad y_i = \\sum_{j \\le i} a_{ij}\\, v_j`);
    tex($('#kv-tex2'), `\\text{without: } \\sum_{t=1}^{T} \\frac{t(t+1)}{2} = \\frac{T(T+1)(T+2)}{6} = ${nfmt(n * (n + 1) * (n + 2) / 6)} \\qquad \\text{with: } \\sum_{t=1}^{T} t = ${nfmt(n * (n + 1) / 2)}`);
  });
  PYHOOKS.kv = { inject: () => lcPyMats(words.length ? words : ['phở']) };
  window.addEventListener('resize', () => draw());
  inp.value = START; read();
})();

// ---------- Demo 3: the memory meter at real scale (the cache overtakes the weights) ----------
(() => {
  const root = $('#mem');
  if (!root) return;
  const sl = $('#m-tok'), track = $('#m-track');
  let model = LC.MODELS[0], users = 1, tokens = 4096, play = null;
  const T0 = 4096;
  const crossing = m => m.wbytes / LC.perTok(m) / users;
  const toSl = t => Math.log2(Math.max(1, t)), fromSl = v => Math.round(Math.pow(2, v));
  $('#m-models').innerHTML = LC.MODELS.map((m, i) => `<button class="chip${i ? '' : ' on'}" data-m="${m.id}">${m.label}</button>`).join('');
  const STORY = (LC.TEXT + ' ').repeat(3);
  function scale() { return Math.max(model.wbytes, LC.cacheBytes(model, model.ctx) * users) * 1.06; }
  function paint() {
    const per = LC.perTok(model), c = LC.cacheBytes(model, tokens) * users, w = model.wbytes, S = scale();
    sl.max = toSl(model.ctx); sl.value = toSl(tokens); sl.nextElementSibling.textContent = fmtCount(tokens);
    track.setAttribute('aria-valuenow', tokens); track.setAttribute('aria-valuemax', model.ctx); track.setAttribute('aria-valuemin', 1);
    $('#m-wbar').style.width = (100 * w / S) + '%';
    $('#m-cbar').style.width = (100 * c / S) + '%';
    $('#m-cbar').classList.toggle('big', c / S > 0.62);
    $('#m-wlab').textContent = `weights ${LC.GB(w)}`;
    $('#m-clab').textContent = `KV cache ${LC.GB(c)}`;
    const gpu = $('#m-gpu');
    if (H100fits(S)) { gpu.hidden = false; gpu.style.left = (100 * LC.H100.mem / S) + '%'; } else gpu.hidden = true;
    const over = c > w;
    root.classList.toggle('over', over);
    const win = model.win && tokens > model.win;
    const close = Math.abs(c - w) < 0.01 * w, g = b => (close ? (b / 1e9).toFixed(4) + ' GB' : LC.GB(b)); // near the crossing, show enough digits to tell them apart
    $('#m-big').innerHTML = `<span class="big">${nfmt(tokens)}</span> tokens${users > 1 ? ` × ${users} users` : ''} · cache <b class="${over ? 'red' : ''}">${g(c)}</b> vs weights <b>${g(w)}</b>`;
    const cx = crossing(model);
    $('#m-verdict').innerHTML = over ? `<b class="red">The cache is now bigger than the model itself.</b>`
      : win ? `Mistral only keeps the last ${nfmt(model.win)} tokens, so its cache stops growing at ${LC.GB(LC.cacheBytes(model, model.win) * users)}.`
      : cx <= model.ctx ? `The cache passes the weights at ${nfmt(Math.ceil(cx))} tokens${users > 1 ? ' per user' : ''}.`
      : `At its longest context (${nfmt(model.ctx)}), the cache reaches ${Math.round(100 * LC.cacheBytes(model, model.ctx) * users / w)}% of the weights.`;
    const bytesPerStep = w + c / users; // one user's decode step reads all weights and its own cache
    $('#m-detail').innerHTML = `${LC.KiB(per)} per token = ${model.L} layers × ${model.KV} KV heads × ${model.hd} numbers × 2 (K and V) × 2 bytes` +
      `<br>speed limit for one user on an H100 (3.35 TB/s): ${nfmt(LC.H100.bw / bytesPerStep)} tokens/s, vs ${nfmt(LC.H100.bw / w)} at an empty cache` +
      (w + c > LC.H100.mem ? `<br><span class="red">weights + cache = ${LC.GB(w + c)}: more than one 80 GB H100</span>` : '');
    const chars = Math.round(tokens * 4) % LC.TEXT.length + LC.TEXT.length; // ~4 characters per token, looping the story
    $('#m-ticker span').textContent = (tokens * 4 >= 60 ? '…' : '') + STORY.slice(Math.max(0, chars - 60), chars).trimStart();
    $('#m-wline').style.left = (100 * w / S) + '%';
    upMat(); upTex();
  }
  const H100fits = S => LC.H100.mem < S;
  sl.addEventListener('input', () => { stop(); tokens = fromSl(+sl.value); paint(); });
  // drag the end of the red bar
  let dragging = false;
  const fromX = e => { const r = track.getBoundingClientRect(), x = clamp((e.clientX - r.left) / r.width, 0, 1); return clamp(Math.round(x * scale() / LC.perTok(model) / users), 1, model.ctx); };
  track.addEventListener('pointerdown', e => { stop(); dragging = true; track.setPointerCapture(e.pointerId); tokens = fromX(e); paint(); });
  track.addEventListener('pointermove', e => { if (dragging) { tokens = fromX(e); paint(); } });
  track.addEventListener('pointerup', () => { dragging = false; });
  track.addEventListener('pointercancel', () => { dragging = false; });
  track.addEventListener('keydown', e => {
    const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (d) { e.preventDefault(); stop(); tokens = clamp(Math.round(tokens * Math.pow(2, d * (e.shiftKey ? 1 : 0.125))), 1, model.ctx); paint(); }
  });
  $('#m-models').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    stop(); model = LC.MODELS.find(m => m.id === b.dataset.m);
    $$('#m-models .chip').forEach(x => x.classList.toggle('on', x === b));
    tokens = Math.min(tokens, model.ctx); paint();
  });
  $$('#m-users .chip').forEach(b => b.onclick = () => { users = +b.dataset.u; $$('#m-users .chip').forEach(x => x.classList.toggle('on', x === b)); paint(); });
  function stop() { if (play) cancelAnimationFrame(play); play = null; $('#m-play').classList.remove('on'); $('#m-play').textContent = '▶ keep typing'; }
  $('#m-play').onclick = () => {
    if (play) return stop();
    if (tokens >= model.ctx) tokens = 1;
    if (reduceMotion()) { tokens = model.ctx; return paint(); }
    $('#m-play').classList.add('on'); $('#m-play').textContent = '⏸ pause';
    let last = performance.now();
    const step = now => {
      const dt = Math.min(50, now - last); last = now;
      // exponential typing: from 1 token to the full context in about 14 s, slowing down near the crossing
      const cx = crossing(model), before = tokens < cx;
      const rate = tokens > cx * 0.8 && before ? 0.25 : 1; // slow down on the approach
      tokens = Math.min(model.ctx, Math.max(tokens + 1, Math.round(tokens * Math.exp(rate * dt * Math.log(model.ctx) / 14000))));
      if (before && tokens >= cx && !model.win) { tokens = Math.ceil(cx); paint(); stop(); return; } // pause right where the cache passes the weights
      paint();
      if (tokens >= model.ctx) { stop(); $('#m-verdict').innerHTML += ' <span class="small">(context full)</span>'; return; }
      play = requestAnimationFrame(step);
    };
    play = requestAnimationFrame(step);
  };
  $('#m-reset').onclick = () => { stop(); model = LC.MODELS[0]; users = 1; tokens = T0; $$('#m-models .chip').forEach((x, i) => x.classList.toggle('on', !i)); $$('#m-users .chip').forEach(x => x.classList.toggle('on', x.dataset.u === '1')); paint(); };
  const upMat = matUpdater('mem', () => {
    const rows = [['layers', model.L], ['query heads', model.H], ['KV heads', model.KV], ['numbers per head', model.hd], ['K and V', 2], ['bytes per number (bf16)', 2]];
    return `<table class="lc-t"><tr><th>${esc(model.label)}, from config.json</th><th></th></tr>${rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}
      <tr><td><b>bytes per token</b></td><td><b>${nfmt(LC.perTok(model))}</b> (${LC.KiB(LC.perTok(model))})</td></tr>
      <tr><td>longest context</td><td>${nfmt(model.ctx)}${model.win ? ` (window ${nfmt(model.win)})` : ''}</td></tr>
      <tr><td>cache at longest context</td><td>${LC.GB(LC.cacheBytes(model, model.ctx))}</td></tr>
      <tr><td>weights (bf16 file)</td><td>${LC.GB(model.wbytes)}</td></tr></table>`;
  });
  const upTex = mathUpdater('mem', () => {
    const per = LC.perTok(model), n = Math.min(tokens, model.win || Infinity);
    tex($('#m-tex'), `\\underbrace{${model.L}}_{\\text{layers}} \\times \\underbrace{${model.KV}}_{\\text{KV heads}} \\times \\underbrace{${model.hd}}_{\\text{per head}} \\times \\underbrace{2}_{K,V} \\times \\underbrace{2}_{\\text{bytes}} = ${nfmt(per)} \\text{ bytes per token} \\qquad ${nfmt(per)} \\times ${nfmt(n)}${users > 1 ? ` \\times ${users}` : ''} = ${lcLatexBytes(LC.GB(per * n * users))}`);
  });
  PYHOOKS.mem = {
    inject: () => ({ models: LC.MODELS.map(m => ({ name: m.label, layers: m.L, heads: m.H, kv_heads: m.KV, head_dim: m.hd, ctx: m.ctx, window: m.win || 0, weight_bytes: m.wbytes })), picked: model.label }),
    apply: ex => { if (ex && ex.tokens) { stop(); tokens = clamp(Math.round(+ex.tokens), 1, model.ctx); paint(); return `meter set to ${nfmt(tokens)} tokens`; } },
  };
  window.addEventListener('resize', paint);
  paint();
})();

// ---------- Demo 4: the fixes, on the same grid ----------
(() => {
  const root = $('#fix');
  if (!root) return;
  const cv = $('#f-cv'), hv = $('#f-heads');
  const N = 48, B = 8;
  let kv = 32, win = 0, tiles = false, sweep = -1, timer = null;
  const R = LC.run(LC.WORDS.slice(0, N));
  function heads() {
    const W = Math.max(260, hv.parentElement.clientWidth), H = 74;
    const ctx = setup(hv, W, H);
    const q = 32, step = (W - 20) / q, size = Math.min(10, step - 2);
    ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.textAlign = 'left';
    ctx.fillText('32 query heads', 10, 10); ctx.fillText(`${kv} K,V head${kv > 1 ? 's' : ''} kept in the cache`, 10, H - 2);
    const per = q / kv;
    for (let i = 0; i < q; i++) {
      const x = 10 + i * step + (step - size) / 2;
      const g = Math.floor(i / per), kx = 10 + (g * per + per / 2) * step - size / 2;
      ctx.strokeStyle = 'rgba(34,39,42,0.35)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x + size / 2, 16 + size); ctx.lineTo(kx + size / 2, H - 16 - size); ctx.stroke();
      ctx.fillStyle = 'rgba(34,39,42,0.75)'; ctx.fillRect(x, 16, size, size);
    }
    for (let g = 0; g < kv; g++) { const kx = 10 + (g * per + per / 2) * step - size / 2; ctx.fillStyle = RED; ctx.fillRect(kx, H - 16 - size, size, size); }
  }
  function draw() {
    const W = Math.min(cv.parentElement.clientWidth, 380);
    const ctx = setup(cv, W, W), c = (W - 2) / N;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, W);
    for (let i = 0; i < N; i++) {
      const mx = Math.max(...R.A[i]);
      for (let j = 0; j < N; j++) {
        const x = j * c + 1, y = i * c + 1;
        if (j > i) continue;
        const out = win && i - j >= win;
        ctx.fillStyle = out ? 'rgba(34,39,42,0.07)' : `rgba(204,42,65,${(0.06 + 0.8 * R.A[i][j] / mx).toFixed(3)})`;
        ctx.fillRect(x + 0.25, y + 0.25, c - 0.5, c - 0.5);
      }
    }
    if (tiles) {
      const nb = N / B; let k = 0;
      for (let bi = 0; bi < nb; bi++) for (let bj = 0; bj < nb; bj++) {
        const x = bj * B * c + 1, y = bi * B * c + 1, s = B * c;
        const skip = bj > bi || (win && (bi * B) - (bj * B + B - 1) >= win);
        if (skip) { ctx.fillStyle = 'rgba(34,39,42,0.03)'; ctx.fillRect(x, y, s, s); continue; }
        ctx.strokeStyle = 'rgba(34,39,42,0.55)'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);
        if (k++ === sweep) { ctx.strokeStyle = RED; ctx.lineWidth = 2.5; ctx.strokeRect(x + 1, y + 1, s - 2, s - 2); }
      }
    }
    ctx.strokeStyle = FG; ctx.lineWidth = 1.5; ctx.strokeRect(0.75, 0.75, W - 1.5, W - 1.5);
  }
  const liveTiles = () => { let k = 0; const nb = N / B; for (let bi = 0; bi < nb; bi++) for (let bj = 0; bj <= bi; bj++) if (!(win && bi * B - (bj * B + B - 1) >= win)) k++; return k; };
  function stats() {
    const n = 131072, m = LC.MODELS[0], W = win ? 4096 : 0;
    const cache = m.L * kv * m.hd * 4 * Math.min(n, W || n), base = m.L * 8 * m.hd * 4 * n, mha = m.L * 32 * m.hd * 4 * n;
    const sc = W ? W * (W + 1) / 2 + (n - W) * W : n * (n + 1) / 2;
    const held = tiles ? 128 * 128 * 4 : n * n * 4, heldS = tiles ? LC.KiB(held) : LC.GB(held);
    const toyScores = (() => { let s = 0; for (let i = 0; i < N; i++) s += win ? Math.min(i + 1, win) : i + 1; return s; })();
    $('#f-toy').innerHTML = `this grid: ${N} tokens · <b>${nfmt(toyScores)}</b> scores computed${tiles ? ` in ${liveTiles()} tiles of ${B} × ${B}` : ''}`;
    $('#f-real').innerHTML = `<table class="lc-t"><tr><th>Llama-3.1-8B-shaped, ${nfmt(n)} tokens</th><th>now</th><th>Llama 3.1 8B as shipped</th></tr>
      <tr><td>KV cache</td><td><b class="${cache < base ? 'teal' : cache > base ? 'red' : ''}">${LC.GB(cache)}</b></td><td>${LC.GB(base)}</td></tr>
      <tr><td>scores per head, per layer</td><td><b>${fmtCount(sc)}</b></td><td>${fmtCount(n * (n + 1) / 2)}</td></tr>
      <tr><td>scores held in memory at once, one head (f32)</td><td><b>${heldS}</b></td><td>${LC.KiB(128 * 128 * 4)} (FlashAttention)</td></tr></table>
      <div class="small">With every head keeping its own K and V (32), the cache would be ${LC.GB(mha)}. ${W ? 'The window is 4,096 tokens, as in Mistral 7B.' : ''} ${tiles ? 'Tiles: 128 × 128, a typical FlashAttention block.' : ''}</div>`;
  }
  function paint() { heads(); draw(); stats(); upTex(); }
  $$('#f-kv .chip').forEach(b => b.onclick = () => { kv = +b.dataset.k; $$('#f-kv .chip').forEach(x => x.classList.toggle('on', x === b)); paint(); });
  $('#f-win').onclick = () => { win = win ? 0 : 8; $('#f-win').classList.toggle('on', !!win); $('#f-wsl').disabled = !win; if (win) win = +$('#f-wsl').value; paint(); };
  $('#f-wsl').addEventListener('input', e => { if (win) { win = +e.target.value; $('#f-wsl').nextElementSibling.textContent = win; paint(); } });
  $('#f-tiles').onclick = () => { tiles = !tiles; $('#f-tiles').classList.toggle('on', tiles); if (!tiles) stopSweep(); $('#f-sweep').disabled = !tiles; paint(); };
  function stopSweep() { clearInterval(timer); timer = null; sweep = -1; $('#f-sweep').classList.remove('on'); }
  $('#f-sweep').onclick = () => {
    if (timer) { stopSweep(); draw(); return; }
    $('#f-sweep').classList.add('on'); sweep = 0; draw();
    timer = setInterval(() => { sweep++; if (sweep >= liveTiles()) { stopSweep(); } draw(); }, reduceMotion() ? 30 : 220);
  };
  $('#f-reset').onclick = () => {
    stopSweep(); kv = 32; win = 0; tiles = false; $('#f-wsl').value = 8; $('#f-wsl').disabled = true; $('#f-wsl').nextElementSibling.textContent = 8;
    $$('#f-kv .chip').forEach(x => x.classList.toggle('on', x.dataset.k === '32')); $('#f-win').classList.remove('on'); $('#f-tiles').classList.remove('on'); $('#f-sweep').disabled = true; paint();
  };
  const upTex = mathUpdater('fix', () => {
    tex($('#f-tex'), `\\text{cache} = L \\cdot \\underbrace{${kv}}_{\\text{KV heads}} \\cdot d_k \\cdot 2 \\cdot 2 \\cdot \\min(T, ${win ? 'W' : 'T'}) \\qquad \\text{scores} \\approx T \\cdot ${win ? 'W' : '\\tfrac{T}{2}'}`);
  });
  PYHOOKS.fix = {
    inject: () => ({ ...lcPyMats(LC.WORDS.slice(0, 16)), kv_heads: kv, window: win || 0 }),
    apply: ex => { if (ex && ex.window != null) { const w = clamp(Math.round(+ex.window), 0, 32); if (w && !win) $('#f-win').classList.add('on'); if (!w) $('#f-win').classList.remove('on'); win = w; $('#f-wsl').disabled = !w; if (w) { $('#f-wsl').value = Math.max(2, w); $('#f-wsl').nextElementSibling.textContent = w; } paint(); return w ? `window set to ${w}` : 'window off'; } },
  };
  window.addEventListener('resize', () => { heads(); draw(); });
  paint();
})();

// ---------- Demo 5: FlashAttention's online softmax, one tile at a time ----------
(() => {
  const root = $('#flash');
  if (!root) return;
  const N = 24, words = LC.WORDS.slice(0, N), R = LC.run(words);
  const q = R.Q[N - 1], s = R.K.map(k => LC.dot(q, k) / Math.sqrt(LC.D));
  // the naive answer: the whole row at once
  const mx = Math.max(...s), e = s.map(v => Math.exp(v - mx)), z = e.reduce((a, b) => a + b, 0);
  const naive = R.V[0].map((_, d) => e.reduce((acc, w, j) => acc + w * R.V[j][d], 0) / z);
  let B = 4, done = 0, st = null, timer = null;
  $('#fl-word').textContent = '"' + words[N - 1] + '"';
  function reset() { done = 0; st = { m: -Infinity, l: 0, acc: new Array(LC.D).fill(0), log: [] }; }
  function stepOne() {
    const nb = Math.ceil(N / B); if (done >= nb) return false;
    const j0 = done * B, js = [...Array(Math.min(B, N - j0)).keys()].map(k => j0 + k);
    const mNew = Math.max(st.m, ...js.map(j => s[j])), scale = Math.exp(st.m - mNew);
    const p = js.map(j => Math.exp(s[j] - mNew));
    st.l = st.l * scale + p.reduce((a, b) => a + b, 0);
    st.acc = st.acc.map((a, d) => a * scale + p.reduce((acc, w, k) => acc + w * R.V[js[k]][d], 0));
    st.log.push({ tile: done + 1, from: j0, to: js[js.length - 1], m: mNew, scale, l: st.l });
    st.m = mNew; done++;
    return true;
  }
  function draw() {
    const nb = Math.ceil(N / B), host = $('#fl-row');
    let h = '';
    for (let b = 0; b < nb; b++) {
      h += `<div class="fl-tile${b < done ? ' done' : ''}${b === done - 1 ? ' now' : ''}">`;
      for (let j = b * B; j < Math.min(N, (b + 1) * B); j++) {
        const w = Math.exp(s[j] - mx) / z;
        h += `<div class="fl-cell" title="${esc(words[j])}: score ${s[j].toFixed(3)}" style="background:${b < done ? `rgba(204,42,65,${(0.08 + 0.8 * w / Math.max(...e.map(v => v / z))).toFixed(3)})` : '#fff'}"><span>${esc(words[j].replace(/[.,]$/, ''))}</span></div>`;
      }
      h += '</div>';
    }
    host.innerHTML = h;
    const out = done ? st.acc.map(a => a / st.l) : null;
    const diff = out ? Math.max(...out.map((v, d) => Math.abs(v - naive[d]))) : null;
    const nbAll = Math.ceil(N / B);
    $('#fl-state').innerHTML = `<div>tiles done: <b>${done}</b> of ${nbAll} · running max m = <b>${done ? st.m.toFixed(4) : '−∞'}</b> · running sum ℓ = <b>${st.l.toFixed(4)}</b></div>` +
      `<div class="fl-vecs">${vecRow('tiled, so far', out)}${vecRow('all at once', naive)}</div>` +
      (done === nbAll ? `<div>largest difference: <b class="red">${diff === 0 ? '0 (identical)' : diff.toExponential(1)}</b>. Same answer, and no tile ever held more than ${B} scores.</div>` : `<div class="small">${done ? 'Not finished: this is the average over the words seen so far, which is not the answer yet.' : 'Press <b>▶ next tile</b>.'}</div>`);
    upMat(); upTex();
  }
  const vecRow = (name, v) => `<div class="fl-vec"><span class="lbl">${name}</span>${(v || new Array(LC.D).fill(null)).map(x => `<span class="fl-n" style="background:${x == null ? '#fff' : LC.shade(x, 0.8)}">${x == null ? '·' : fmt(x, 4)}</span>`).join('')}</div>`;
  $$('#fl-b .chip').forEach(b => b.onclick = () => { stop(); B = +b.dataset.b; $$('#fl-b .chip').forEach(x => x.classList.toggle('on', x === b)); reset(); draw(); });
  $('#fl-next').onclick = () => { stop(); if (!stepOne()) { reset(); } draw(); };
  $('#fl-all').onclick = () => {
    if (timer) return stop();
    if (done >= Math.ceil(N / B)) reset();
    $('#fl-all').classList.add('on');
    timer = setInterval(() => { if (!stepOne()) return stop(); draw(); if (done >= Math.ceil(N / B)) stop(); }, reduceMotion() ? 10 : 500);
  };
  function stop() { clearInterval(timer); timer = null; $('#fl-all').classList.remove('on'); }
  $('#fl-reset').onclick = () => { stop(); B = 4; $$('#fl-b .chip').forEach(x => x.classList.toggle('on', x.dataset.b === '4')); reset(); draw(); };
  const upMat = matUpdater('flash', () => {
    if (!st.log.length) return '<p class="small">Step through a tile first.</p>';
    return `<table class="lc-t"><tr><th>tile</th><th>words</th><th>new max m</th><th>old totals × e<sup>m_old − m</sup></th><th>ℓ</th></tr>${st.log.map(r => `<tr><td>${r.tile}</td><td>${r.from}–${r.to}</td><td>${r.m.toFixed(4)}</td><td>${r.tile === 1 ? '(first tile)' : r.scale.toFixed(4)}</td><td>${r.l.toFixed(4)}</td></tr>`).join('')}</table>`;
  });
  const upTex = mathUpdater('flash', () => {
    tex($('#fl-tex'), `m' = \\max\\big(m, \\max_{j \\in \\text{tile}} s_{ij}\\big) \\qquad \\ell' = \\ell\\, e^{m - m'} + \\sum_{j \\in \\text{tile}} e^{s_{ij} - m'} \\qquad \\tilde y' = \\tilde y\\, e^{m - m'} + \\sum_{j \\in \\text{tile}} e^{s_{ij} - m'} v_j`);
    tex($('#fl-tex2'), `\\text{at the end: } \\; y_i = \\frac{\\tilde y}{\\ell} = \\sum_{j \\le i} \\frac{e^{s_{ij} - m}}{\\sum_{j' \\le i} e^{s_{ij'} - m}}\\, v_j = \\sum_{j \\le i} a_{ij}\\, v_j${done ? ` \\qquad m = ${st.m.toFixed(4)},\\; \\ell = ${st.l.toFixed(4)}` : ''}`);
  });
  PYHOOKS.flash = {
    inject: () => ({ ...lcPyMats(LC.WORDS.slice(0, 32)), B }),
    apply: ex => { if (ex && ex.B) { const b = [2, 4, 8].includes(+ex.B) ? +ex.B : null; if (!b) return 'B must be 2, 4 or 8 for the picture'; stop(); B = b; $$('#fl-b .chip').forEach(x => x.classList.toggle('on', +x.dataset.b === b)); reset(); draw(); return `tile size set to ${b}`; } },
  };
  reset(); draw();
})();

// ---------- Demo 6: prefill and decode, two speeds ----------
(() => {
  const root = $('#speed');
  if (!root) return;
  const sl = $('#s-tok'), m = LC.MODELS[0], P = 8.03e9, H = LC.H100;
  const T0 = 1;
  let T = T0;
  function paint() {
    const read = m.wbytes / H.bw, math = 2 * P * T / H.flops, top = Math.max(read, math);
    sl.value = Math.log2(T); sl.nextElementSibling.textContent = nfmt(T);
    $('#s-read').style.width = (100 * read / Math.max(read, 2 * P * 4096 / H.flops)) + '%';
    $('#s-math').style.width = (100 * math / Math.max(read, 2 * P * 4096 / H.flops)) + '%';
    $('#s-math').classList.toggle('big', math / Math.max(read, 2 * P * 4096 / H.flops) > 0.55);
    $('#s-read').classList.toggle('big', read / Math.max(read, 2 * P * 4096 / H.flops) > 0.55);
    $('#s-rlab').textContent = `fetch every weight once: ${(read * 1e3).toFixed(2)} ms`;
    $('#s-mlab').textContent = `do the arithmetic for ${nfmt(T)} token${T > 1 ? 's' : ''}: ${(math * 1e3).toFixed(math < 1e-3 ? 3 : 2)} ms`;
    const memBound = read > math;
    $('#s-out').innerHTML = `${memBound ? '<b class="teal">memory-bound</b>: the arithmetic units wait for the weights to arrive' : '<b class="red">compute-bound</b>: the weights arrive faster than the arithmetic can use them'}` +
      `<br>one pass takes at least ${(top * 1e3).toFixed(2)} ms → at most <b>${nfmt(T / top)}</b> tokens/s · ${nfmt(T)} FLOP per byte of weights (the H100 balances at ${Math.round(H.flops / H.bw)})`;
    upTex();
  }
  sl.addEventListener('input', () => { T = Math.round(Math.pow(2, +sl.value)); paint(); });
  $$('#s-pick .chip').forEach(b => b.onclick = () => { T = +b.dataset.t; paint(); });
  $('#s-reset').onclick = () => { T = T0; paint(); };
  const upTex = mathUpdater('speed', () => {
    tex($('#s-tex'), `t_{\\text{read}} = \\frac{${(m.wbytes / 1e9).toFixed(2)}\\text{ GB}}{3.35\\text{ TB/s}} = ${(m.wbytes / H.bw * 1e3).toFixed(2)}\\text{ ms} \\qquad t_{\\text{math}} = \\frac{2 \\times 8.03\\text{B} \\times ${T}}{989\\text{ TFLOP/s}} = ${(2 * P * T / H.flops * 1e3).toFixed(3)}\\text{ ms}`);
  });
  paint();
})();

// ---------- the "from here to the big ones" table ----------
(() => {
  const host = $('#big-table');
  if (!host) return;
  const rows = LC.MODELS.map(m => {
    const per = LC.perTok(m), full = LC.cacheBytes(m, m.ctx), cross = m.win ? Infinity : m.wbytes / per;
    return `<tr><td><a href="https://huggingface.co/${m.repo}/blob/main/config.json" target="_blank" rel="noopener">${m.label}</a></td><td>${m.L} × ${m.KV} × ${m.hd}</td><td>${m.KV === m.H ? 'every head' : m.KV === 1 ? 'one for all ' + m.H : m.H / m.KV + ' heads share'}</td><td>${LC.KiB(per)}</td><td>${nfmt(m.ctx)}</td><td>${LC.GB(full)}${m.win ? '<br><span class="small">window ' + nfmt(m.win) + '</span>' : ''}</td><td>${LC.GB(m.wbytes)}</td><td>${cross <= m.ctx ? '<b class="red">' + nfmt(Math.ceil(cross)) + '</b>' : cross === Infinity ? 'never' : 'beyond its context (' + nfmt(Math.ceil(cross)) + ')'}</td></tr>`;
  }).join('');
  host.innerHTML = `<div class="tablewrap"><table class="lc-big"><tr><th>model</th><th>layers × KV heads × numbers per head</th><th>K, V per</th><th>cache per token</th><th>longest context</th><th>cache at longest</th><th>weights, bf16</th><th>cache passes weights at</th></tr>${rows}</table></div>`;
})();

// ---------- typeset the static inline math (\( … \)) in the prose, drawers and cheat sheet ----------
(() => {
  const go = () => window.renderMathInElement && window.renderMathInElement(document.body, {
    delimiters: [{ left: '\\(', right: '\\)', display: false }],
    ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'], throwOnError: false,
  });
  if (window.renderMathInElement) go(); else window.addEventListener('load', go);
})();
