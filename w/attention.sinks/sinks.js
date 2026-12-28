// Where attention goes to rest: every demo on the page.
// Uses the globals from /lib/ia/figure.js ($, $$, setup, evtPos, tex, mathUpdater, PYHOOKS, ...)
// and AS (engine.js) on top of tiny.gpt's TG. Nothing else here is global.
(() => {
  'use strict';
  const D = TG.DATA, VAL = D.val;
  const FROGS = VAL.filter((r) => r[0] === 3).map((r) => r[1]);
  const LINE = '#d8d2cc', CARD = '#f8f7f5';
  const redA = (a) => `rgba(204,42,65,${a})`;
  const tok = (c) => (c === ' ' ? '␣' : c);
  const f2 = (v) => (v == null ? '…' : v.toFixed(2));
  const pc = (v) => (v * 100).toFixed(0) + '%';
  const setOn = (b, on) => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); };

  // ---------- models: tiny GPT's pretrained weights now, the retrained ones on demand ----------
  const MODELS = { orig: AS.load(TG.PRETRAINED_B64) };
  const LABEL = { orig: 'tiny GPT', plain: 'retrained', sink: '+ sink logit', gate: '+ output gate' };
  let modelsLoading = null;
  function loadRetrained() {
    if (!modelsLoading) modelsLoading = new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = 'models.js';
      s.onload = () => { for (const k of ['plain', 'sink', 'gate']) MODELS[k] = AS.load(AS.MODELS_B64[k]); res(); };
      s.onerror = () => { modelsLoading = null; rej(new Error('could not load models.js')); };
      document.head.appendChild(s);
    });
    return modelsLoading;
  }
  const vocab = MODELS.orig.vocab, cfg = MODELS.orig.cfg;

  // ---------- the worker: losses and shares over all 999 validation names, one job at a time ----------
  const cache = new Map(), waiting = new Map(), listeners = new Set();
  let queue = [], busy = null, nextId = 1, worker = null;
  try { worker = new Worker('worker.js'); } catch (e) { worker = null; }
  // false options are left out, so {w: 4} and {w: 4, keep: false} share one measurement
  const keyOf = (job, k, o) => job + '|' + k + '|' + JSON.stringify(Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v)));
  function want(job, k, o, front) {
    const key = keyOf(job, k, o);
    if (cache.has(key) || (busy && busy.key === key)) return cache.get(key);
    const at = queue.findIndex((q) => q.key === key);
    if (at >= 0 && !front) return undefined; // already waiting: keep its place
    const item = at >= 0 ? queue.splice(at, 1)[0] : { key, job, k, o: o || {} };
    if (front) queue.unshift(item); else queue.push(item);
    pump();
    return undefined;
  }
  function pump() {
    if (busy || !queue.length) return;
    busy = queue.shift(); busy.id = nextId++; busy.progress = 0;
    if (worker) worker.postMessage({ id: busy.id, job: busy.job, k: busy.k, o: busy.o });
    else setTimeout(() => runHere(busy), 0);
  }
  function finish(result, error) {
    if (error) console.warn('attention.sinks: ' + error);
    cache.set(busy.key, error ? NaN : result);
    busy = null;
    listeners.forEach((f) => f());
    pump();
  }
  function runHere(item) { // no worker (file:// or blocked): measure on the main thread
    const M = MODELS[item.k];
    try { finish(item.job === 'loss' ? AS.loss(M, VAL, item.o) : AS.shares(M, VAL)); } catch (e) { finish(null, e.message); }
  }
  if (worker) {
    worker.onmessage = (e) => {
      const m = e.data;
      if (!busy || m.id !== busy.id) return;
      if (m.progress != null) { busy.progress = m.progress; listeners.forEach((f) => f()); return; }
      finish(m.result, m.error);
    };
    worker.onerror = (e) => { e.preventDefault(); worker = null; if (busy) runHere(busy); };
  }
  const progressOf = (job, k, o) => (busy && busy.key === keyOf(job, k, o) ? busy.progress : null);
  const measuring = (job, k, o) => { const p = progressOf(job, k, o); return p == null ? 'measuring…' : `measuring… ${Math.round(p * 100)}%`; };
  const measuringShort = (job, k, o) => { const p = progressOf(job, k, o); return p == null ? '…' : `… ${Math.round(p * 100)}%`; }; // fits a bar's number column

  // the weights as nested lists for a 🐍 drawer (W_PRELUDE turns them into float32 arrays)
  function pyWeights(M) {
    const W = {};
    for (const { name, shape } of TG.layout(M.cfg)) {
      const a = M.P[name];
      if (shape.length === 1) W[name] = Array.from(a);
      else { const [r, c] = shape; W[name] = Array.from({ length: r }, (_, i) => Array.from(a.subarray(i * c, (i + 1) * c))); }
    }
    return W;
  }
  const W_PRELUDE = 'import numpy as np\nif "W" in globals(): W = {k: np.asarray(v, dtype=np.float32) for k, v in W.items()}\n';
  const pyCfg = () => ({ V: cfg.V, T: cfg.T, d: cfg.d, L: cfg.L, H: cfg.H });

  // =====================================================================
  // Demo 1 · Nowhere to look: keys on a plane, a draggable query
  // =====================================================================
  (function plane() {
    const cv = $('#p-cv');
    if (!cv) return;
    const TOK = ['🐸', 't', 'a', 'i', '␣', 't', 'o', 'a', 'd'];
    const K = [[2.3, 0.15], [-0.1, 1.2], [0.45, 1.05], [-0.95, 0.75], [0.35, -1.1], [-0.55, 1.05], [-1.15, 0.2], [0.9, 0.75], [0.95, -0.45]];
    const Vals = [[0.08, 0.04], [0.9, 0.3], [0.4, 0.8], [0.7, 0.1], [0.2, 0.6], [0.9, 0.3], [0.5, 0.9], [0.4, 0.8], [0.8, 0.5]]; // the 🐸's value is small
    const Q0 = [-0.8, -0.8];
    let q = Q0.slice(), slot = false, b = 1;
    const R = 2.6;
    let size = 320, ctx;
    function resize() {
      size = Math.max(220, Math.min(340, cv.parentElement.clientWidth - 2));
      ctx = setup(cv, size, size); cv.style.width = size + 'px'; cv.style.height = size + 'px';
      draw();
    }
    const toPx = ([x, y]) => [size / 2 + (x / R) * (size / 2 - 14), size / 2 - (y / R) * (size / 2 - 14)];
    const fromPx = ([px, py]) => [((px - size / 2) / (size / 2 - 14)) * R, (-(py - size / 2) / (size / 2 - 14)) * R];
    function weights() {
      const s = K.map((k) => (k[0] * q[0] + k[1] * q[1]) / Math.SQRT2);
      const z = slot ? [...s, b] : s, mx = Math.max(...z), e = z.map((v) => Math.exp(v - mx)), sum = e.reduce((a, c) => a + c, 0);
      const a = e.map((v) => v / sum);
      return { s, a: a.slice(0, K.length), none: slot ? a[K.length] : 0 };
    }
    function arrow(from, to, color, w) {
      const [x0, y0] = toPx(from), [x1, y1] = toPx(to), ang = Math.atan2(y1 - y0, x1 - x0), L = Math.hypot(x1 - x0, y1 - y0);
      if (L < 2) return;
      ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1 - Math.cos(ang) * 6, y1 - Math.sin(ang) * 6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x1, y1);
      ctx.lineTo(x1 - Math.cos(ang - 0.4) * 9, y1 - Math.sin(ang - 0.4) * 9);
      ctx.lineTo(x1 - Math.cos(ang + 0.4) * 9, y1 - Math.sin(ang + 0.4) * 9); ctx.closePath(); ctx.fill();
    }
    function draw() {
      if (!ctx) return;
      const { a, none } = weights();
      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = '#eee9e4'; ctx.lineWidth = 1;
      for (let g = -2; g <= 2; g++) { const [x] = toPx([g, 0]), [, y] = toPx([0, g]); ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, size); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke(); }
      const mx = Math.max(...a);
      K.forEach((k, i) => {
        arrow([0, 0], k, i === 0 ? '#22272a' : 'rgba(34,39,42,0.55)', i === 0 ? 2 : 1.3);
        const [x, y] = toPx(k);
        const r = 9 + 10 * Math.sqrt(a[i]);
        ctx.fillStyle = redA((0.15 + 0.6 * a[i] / mx).toFixed(3)); ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
        ctx.fillStyle = '#22272a'; ctx.font = '13px JetBrains Mono, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(TOK[i], x, y);
      });
      arrow([0, 0], q, RED, 3);
      const [qx, qy] = toPx(q);
      ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(qx, qy, 6, 0, 7); ctx.fill();
      ctx.fillStyle = MUTED; ctx.font = '11px JetBrains Mono, monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillText('query of d', 8, size - 8);
      // bars and output
      const y = [0, 0];
      a.forEach((w, i) => { y[0] += w * Vals[i][0]; y[1] += w * Vals[i][1]; });
      const rows = TOK.map((t, i) => [t, a[i]]);
      if (slot) rows.push(['none', none]);
      $('#p-bars').innerHTML = rows.map(([t, w]) => `<div class="as-bar${t === 'none' ? ' none' : ''}"><span>${t}</span><i style="width:${(w * 100).toFixed(1)}%"></i><b>${pc(w)}</b></div>`).join('');
      const sumTok = a.reduce((s, v) => s + v, 0), mag = Math.hypot(y[0], y[1]);
      $('#p-out').innerHTML = `tokens get <b>${pc(sumTok)}</b>${slot ? `, nowhere <b>${pc(none)}</b>` : ''}<br>the head writes |y| = <b>${mag.toFixed(2)}</b><div class="meter"><div style="width:${Math.min(100, mag / 1 * 100).toFixed(0)}%"></div></div>`;
      updMath();
    }
    const updMath = mathUpdater('plane', () => {
      const { s, a, none } = weights();
      const top = a.map((v, i) => [v, i]).sort((x, y) => y[0] - x[0])[0][1];
      const den = s.map((v) => Math.exp(v)).reduce((x, y) => x + y, 0);
      tex($('#p-tex'), `a_{d,${TOK[top] === '🐸' ? '\\langle\\text{frogs}\\rangle' : TOK[top] === '␣' ? '\\text{(space)}' : '\\text{' + TOK[top] + '}'}} = \\frac{e^{${s[top].toFixed(2)}}}{\\sum_j e^{s_{dj}}} = \\frac{${Math.exp(s[top]).toFixed(2)}}{${den.toFixed(2)}} = ${a[top].toFixed(3)}, \\qquad \\sum_j a_{dj} = 1`);
      tex($('#p-tex2'), slot
        ? `\\text{nowhere} = \\frac{e^{${b.toFixed(1)}}}{e^{${b.toFixed(1)}} + ${den.toFixed(2)}} = ${none.toFixed(3)}, \\qquad \\sum_j a_{dj} = ${(1 - none).toFixed(3)}`
        : `\\text{slot off:}\\ \\sum_j a_{dj} = 1 \\text{ exactly}`);
    });
    let drag = false;
    const clampQ = (p) => { const L = Math.hypot(p[0], p[1]), m = R - 0.15; return L > m ? [p[0] * m / L, p[1] * m / L] : p; }; // stay on the plane
    const move = (e) => { q = clampQ(fromPx(evtPos(cv, e))); draw(); };
    cv.addEventListener('pointerdown', (e) => { drag = true; cv.setPointerCapture(e.pointerId); move(e); });
    cv.addEventListener('pointermove', (e) => { if (drag) move(e); });
    cv.addEventListener('pointerup', () => { drag = false; });
    cv.addEventListener('pointercancel', () => { drag = false; });
    cv.style.touchAction = 'none';
    cv.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
      if (!d) return; e.preventDefault(); q = clampQ([q[0] + d[0], q[1] + d[1]]); draw();
    });
    const sl = $('#p-b'), out = sl.nextElementSibling;
    $('#p-sink').addEventListener('click', (e) => { slot = !slot; setOn(e.currentTarget, slot); sl.disabled = !slot; draw(); });
    sl.addEventListener('input', () => { b = +sl.value; out.textContent = b.toFixed(1); draw(); });
    $('#p-reset').addEventListener('click', () => { q = Q0.slice(); slot = false; b = 1; sl.value = 1; out.textContent = '1.0'; sl.disabled = true; setOn($('#p-sink'), false); draw(); });
    PYHOOKS.plane = {
      inject: () => ({ tokens: TOK, K, Vals, q, b: slot ? b : null }),
      apply(ex) {
        if (!ex || !Array.isArray(ex.q) || ex.q.length !== 2 || !ex.q.every(isFinite)) return 'export needs {"q": [x, y]}';
        q = clampQ(ex.q.map(Number)); draw(); return 'query moved';
      },
    };
    window.addEventListener('resize', resize);
    resize();
  })();

  // =====================================================================
  // Demo 2 · The frog-namer, through a window (the signature)
  // =====================================================================
  const WGRID = [2, 3, 4, 5, 6, 8, 10, 13, 17, 21, 26];
  const win = { name: FROGS.indexOf('flaming poison frog'), W: 4, mode: 'drop', k: 'orig', l: 0, h: 2 };
  if (win.name < 0) win.name = 0;
  const optsOf = (W, mode) => (W >= 26 ? {} : { w: W, keep: mode === 'keep' });
  (function windowDemo() {
    const map = $('#w-map'), curve = $('#w-curve');
    if (!map) return;
    const heads = $('#w-heads');
    for (let l = 0; l < cfg.L; l++) for (let h = 0; h < cfg.H; h++) {
      const b = document.createElement('button'); b.className = 'chip'; b.textContent = `L${l + 1} H${h + 1}`; b.dataset.l = l; b.dataset.h = h;
      b.addEventListener('click', () => { win.l = l; win.h = h; render(); });
      heads.appendChild(b);
    }
    let cur = null;
    function compute() {
      const M = MODELS[win.k] || MODELS.orig, name = FROGS[win.name], ids = AS.encode(vocab, 3, name);
      const o = optsOf(win.W, win.mode);
      const r = AS.score(M, ids, Object.assign({ capture: true }, o)), full = AS.score(M, ids, {});
      const samples = [1, 2, 3, 4, 5, 6].map((s) => AS.sample(M, vocab, 3, o, s));
      cur = { M, name, ids, o, r, full, samples };
    }
    function drawMap() {
      const { ids, r, o } = cur, t = ids.length - 1, A = r.attn[win.l][win.h], Rr = r.rest[win.l][win.h];
      const avail = Math.min(340, map.parentElement.clientWidth - 2), pad = 18, cell = Math.max(8, Math.floor((avail - pad) / (t + (MODELS[win.k].sink ? 1 : 0))));
      const extra = MODELS[win.k].sink ? cell : 0, w = pad + cell * t + extra + 2, h = pad + cell * t + 2;
      const ctx = setup(map, w, h); map.style.width = w + 'px'; map.style.height = h + 'px';
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
      const labels = ids.slice(0, t).map((id, j) => (j === 0 ? '🐸' : tok(vocab.itos[id])));
      ctx.font = Math.min(12, cell - 1) + 'px JetBrains Mono, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = MUTED;
      for (let j = 0; j < t; j++) { ctx.fillText(labels[j], pad + j * cell + cell / 2, pad / 2); ctx.fillText(labels[j], pad / 2, pad + j * cell + cell / 2); }
      if (extra) ctx.fillText('∅', pad + t * cell + cell / 2, pad / 2);
      const W = o.w || 1e9;
      for (let i = 0; i < t; i++) for (let j = 0; j <= i; j++) {
        const x = pad + j * cell, y = pad + i * cell, inWin = i - j < W || (o.keep && j === 0);
        if (!inWin) { ctx.fillStyle = '#ece8e4'; ctx.fillRect(x + 0.5, y + 0.5, cell - 1, cell - 1); continue; }
        ctx.fillStyle = redA((0.04 + 0.9 * A[i * t + j]).toFixed(3)); ctx.fillRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
      }
      if (extra) for (let i = 0; i < t; i++) { ctx.fillStyle = `rgba(86,124,119,${(0.04 + 0.9 * Rr[i]).toFixed(3)})`; ctx.fillRect(pad + t * cell + 1.5, pad + i * cell + 0.5, cell - 1, cell - 1); }
      ctx.strokeStyle = FG; ctx.lineWidth = 1; ctx.setLineDash([3, 2]);
      ctx.strokeRect(pad + 0.5, pad + 0.5, cell - 1, cell * t - 1); ctx.setLineDash([]);
      map.setAttribute('aria-label', `Layer ${win.l + 1}, head ${win.h + 1} on ${name}: on average ${pc(avgFirst(A, t))} of a letter's attention lands on the 🐸. Arrow keys change the head.`);
    }
    const avgFirst = (A, t) => { let s = 0; for (let i = 1; i < t; i++) s += A[i * t]; return t > 1 ? s / (t - 1) : 0; };
    function drawStrip() {
      const { ids, r, full } = cur, t = ids.length - 1, mx = 6;
      let h = '';
      for (let i = 0; i < t; i++) {
        const c = ids[i + 1] === 0 ? '.' : tok(vocab.itos[ids[i + 1]]), s = r.surprise[i], f = full.surprise[i];
        h += `<span class="as-tk" title="surprise ${s.toFixed(2)} (full context ${f.toFixed(2)})"><i class="g" style="height:${Math.min(100, (f / mx) * 100).toFixed(0)}%"></i><i class="s" style="height:${Math.min(100, (s / mx) * 100).toFixed(0)}%"></i><b>${esc(c)}</b></span>`;
      }
      $('#w-strip').innerHTML = `<div class="as-tks">${h}</div><div class="small as-leg"><span class="sw s"></span> surprise of each next token <span class="sw g"></span> with the full context</div>`;
    }
    function stats() {
      const { r, full, o } = cur, avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
      const F = want('loss', win.k, {}, true), L = want('loss', win.k, o, true); // current first, then its full-context line
      const lab = win.W >= 26 ? 'full context' : `W = ${win.W}, ${win.mode === 'keep' ? 'keep' : 'drop'} 🐸`;
      $('#w-stats').innerHTML = `<div>${LABEL[win.k]} · ${lab}</div>` +
        `<div>this name: <b>${avg(r.surprise).toFixed(2)}</b> <span class="small">(full context ${avg(full.surprise).toFixed(2)})</span></div>` +
        `<div>999 validation names: <b class="big">${L == null ? measuring('loss', win.k, o) : L.toFixed(2)}</b> <span class="small">(full context ${F == null ? '…' : F.toFixed(2)})</span></div>`;
    }
    function drawSamples() {
      $('#w-samples').innerHTML = `<div class="small">its own 🐸 names at this setting (temperature 0.8, seeds 1 to 6):</div>` + cur.samples.map((s) => `<span class="as-nm">🐸 ${esc(s)}</span>`).join('');
    }
    function drawCurve() {
      const cs = getComputedStyle(curve.parentElement), inner = curve.parentElement.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const w = Math.max(240, inner - 2), h = 170, ctx = setup(curve, w, h);
      curve.style.width = w + 'px'; curve.style.height = h + 'px';
      const L = 40, Rm = 12, T = 14, B = 30, y0 = 1.2, y1 = 3.4;
      const X = (W) => L + ((W - 2) / 24) * (w - L - Rm), Y = (v) => T + (1 - (v - y0) / (y1 - y0)) * (h - T - B);
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
      ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.strokeStyle = '#eee9e4'; ctx.lineWidth = 1;
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      for (let v = 1.5; v <= 3.25; v += 0.5) { ctx.beginPath(); ctx.moveTo(L, Y(v)); ctx.lineTo(w - Rm, Y(v)); ctx.stroke(); ctx.fillText(v.toFixed(1), L - 5, Y(v)); }
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      for (const W of [2, 4, 8, 13, 17, 21, 26]) ctx.fillText(W === 26 ? '26' : String(W), X(W), h - B + 6);
      ctx.fillText('window W', X(14), h - 13);
      const F = cache.get(keyOf('loss', win.k, {}));
      if (F != null) { ctx.strokeStyle = MUTED; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(L, Y(F)); ctx.lineTo(w - Rm, Y(F)); ctx.stroke(); ctx.setLineDash([]); ctx.textAlign = 'right'; ctx.textBaseline = 'top'; ctx.fillText(`full context ${F.toFixed(2)}`, w - Rm - 8, Y(F) + 5); } // below the line: no loss goes under it
      ctx.strokeStyle = FG; ctx.lineWidth = 1.5; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(X(win.W), T); ctx.lineTo(X(win.W), h - B); ctx.stroke(); ctx.setLineDash([]);
      for (const [mode, col] of [['drop', RED], ['keep', FG]]) {
        ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 2; ctx.beginPath();
        let started = false;
        for (const W of WGRID) {
          const v = cache.get(keyOf('loss', win.k, optsOf(W, mode)));
          if (v == null || !isFinite(v)) { started = false; continue; }
          const y = Y(Math.min(y1, v));
          if (!started) { ctx.moveTo(X(W), y); started = true; } else ctx.lineTo(X(W), y);
        }
        ctx.stroke();
        for (const W of WGRID) { const v = cache.get(keyOf('loss', win.k, optsOf(W, mode))); if (v != null && isFinite(v)) { ctx.beginPath(); ctx.arc(X(W), Y(Math.min(y1, v)), 3, 0, 7); ctx.fill(); } }
      }
      ctx.textAlign = 'right'; ctx.textBaseline = 'top'; ctx.fillStyle = RED; ctx.fillText('drop 🐸', w - Rm - 70, T); ctx.fillStyle = FG; ctx.fillText('keep 🐸', w - Rm, T);
    }
    function queueCurve() { for (const W of WGRID) for (const m of ['drop', 'keep']) want('loss', win.k, optsOf(W, m)); }
    function render() {
      compute();
      $('#w-name').textContent = '🐸 ' + cur.name;
      $('#w-w').value = win.W; $('#w-wout').textContent = win.W >= 26 ? '26 (all)' : win.W;
      $$('#w-mode .chip').forEach((b) => setOn(b, b.dataset.m === win.mode));
      $$('#w-model .chip').forEach((b) => setOn(b, b.dataset.k === win.k));
      $$('#w-heads .chip').forEach((b) => setOn(b, +b.dataset.l === win.l && +b.dataset.h === win.h));
      drawMap(); drawStrip(); stats(); drawSamples(); queueCurve(); drawCurve(); updMath();
    }
    const updMath = mathUpdater('window', () => {
      const lab = win.W >= 26 ? '\\text{all } j \\le i' : `${win.mode === 'keep' ? 'j = 0 \\text{ or }' : ''} i - ${win.W} < j \\le i`;
      tex($('#w-tex'), `y_i = \\sum_{${lab}} a_{ij}\\, v_j, \\qquad a_{ij} = \\frac{e^{s_{ij}}}{\\sum_{j' \\in \\text{same range}} e^{s_{ij'}}}`);
      const L = cache.get(keyOf('loss', win.k, optsOf(win.W, win.mode)));
      tex($('#w-tex2'), `\\text{loss} = \\frac{1}{n}\\sum_{i=1}^{n} -\\log p_i = ${L == null ? '\\text{(measuring)}' : L.toFixed(4)}`);
    });
    listeners.add(() => { if (cur) { stats(); drawCurve(); updMath(); } });
    let pending = null;
    const soon = () => { if (pending) return; pending = requestAnimationFrame(() => { pending = null; render(); }); };
    $('#w-w').addEventListener('input', (e) => { win.W = +e.target.value; soon(); });
    $$('#w-mode .chip').forEach((b) => b.addEventListener('click', () => { win.mode = b.dataset.m; render(); }));
    $$('#w-model .chip').forEach((b) => b.addEventListener('click', async () => {
      const k = b.dataset.k;
      if (!MODELS[k]) { b.disabled = true; try { await loadRetrained(); } catch (e) { $('#w-stats').textContent = 'Could not load the retrained models: ' + e.message; b.disabled = false; return; } b.disabled = false; }
      win.k = k; render();
    }));
    $('#w-prev').addEventListener('click', () => { win.name = (win.name + FROGS.length - 1) % FROGS.length; render(); });
    $('#w-next').addEventListener('click', () => { win.name = (win.name + 1) % FROGS.length; render(); });
    map.addEventListener('keydown', (e) => {
      const n = cfg.L * cfg.H, d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return; e.preventDefault();
      const idx = (win.l * cfg.H + win.h + d + n) % n; win.l = Math.floor(idx / cfg.H); win.h = idx % cfg.H; render();
    });
    PYHOOKS.window = {
      prelude: W_PRELUDE,
      inject: () => {
        const o = optsOf(win.W, win.mode), L = cache.get(keyOf('loss', 'orig', o));
        return { W: pyWeights(MODELS.orig), vocab: vocab.itos.slice(), cfg: pyCfg(), val: VAL, window: win.W, keep: win.mode === 'keep', js_loss: L == null ? null : L };
      },
      apply(ex) {
        if (!ex || !Number.isInteger(ex.window) || ex.window < 2 || ex.window > 26) return 'export needs {"window": 2 to 26, "keep": True or False}';
        win.W = ex.window; win.mode = ex.keep ? 'keep' : 'drop'; win.k = 'orig'; render();
        return `window ${win.W}, ${win.mode} 🐸`;
      },
    };
    window.addEventListener('resize', () => { if (cur) { drawMap(); drawCurve(); } });
    render();
    $('#w-reset').addEventListener('click', () => win.reset());
    win.reset = () => { Object.assign(win, { name: Math.max(0, FROGS.indexOf('flaming poison frog')), W: 4, mode: 'drop', k: 'orig', l: 0, h: 2 }); render(); };
  })();

  // =====================================================================
  // Demo 3 · What the first token is worth (real 🐸 vs a blank emoji)
  // =====================================================================
  (function split() {
    const box = $('#s-bars');
    if (!box) return;
    let W = 4, started = false;
    const rows = () => [
      ['real 🐸', 'full context', {}],
      ['real 🐸', `W = ${W}, drop it`, { w: W }],
      ['real 🐸', `W = ${W}, keep it`, { w: W, keep: true }],
      ['blank emoji', 'full context', { blank: true }],
      ['blank emoji', `W = ${W}, drop it`, { w: W, blank: true }],
      ['blank emoji', `W = ${W}, keep it`, { w: W, keep: true, blank: true }],
    ];
    function render(front) {
      if (!started) return;
      $$('#s-w .chip').forEach((b) => setOn(b, +b.dataset.w === W));
      const R = rows().map(([g, lab, o]) => [g, lab, o, want('loss', 'orig', o, front)]);
      const lo = 1.2, hi = 2.8;
      let h = '', last = '';
      for (const [g, lab, o, v] of R) {
        if (g !== last) { h += `<div class="as-g">${g}</div>`; last = g; }
        const wpc = v == null ? 0 : Math.max(2, Math.min(100, ((v - lo) / (hi - lo)) * 100));
        h += `<div class="as-bar as-wide${o.w ? (o.keep ? ' keep' : ' drop') : ' full'}"><span>${lab}</span><i style="width:${wpc.toFixed(1)}%"></i><b>${v == null ? measuringShort('loss', 'orig', o) : v.toFixed(2)}</b></div>`;
      }
      const d = (o1, o2) => { const a = cache.get(keyOf('loss', 'orig', o1)), b = cache.get(keyOf('loss', 'orig', o2)); return a == null || b == null ? null : a - b; };
      const real = d({ w: W }, { w: W, keep: true }), blank = d({ w: W, blank: true }, { w: W, keep: true, blank: true });
      h += `<div class="as-stats">keeping the first token saves <b>${real == null ? '…' : real.toFixed(2)}</b> with the real 🐸, <b>${blank == null ? '…' : blank.toFixed(2)}</b> with a blank one (only the parking spot)</div>`;
      if (R.some((r) => r[3] == null)) h += '<div class="small">measuring on all 999 validation names…</div>';
      box.innerHTML = h;
      updMath();
    }
    const updMath = mathUpdater('split', () => {
      tex($('#s-tex'), `x_0 = \\tfrac{1}{8}\\textstyle\\sum_{c=1}^{8} \\text{wte}[c] + \\text{wpe}[0]`);
      const g = (o) => { const v = cache.get(keyOf('loss', 'orig', o)); return v == null ? '?' : v.toFixed(2); };
      tex($('#s-tex2'), `\\underbrace{${g({ w: W })} - ${g({ w: W, keep: true })}}_{\\text{real }\\langle\\text{frogs}\\rangle\\text{: category + parking}} \\qquad \\underbrace{${g({ w: W, blank: true })} - ${g({ w: W, keep: true, blank: true })}}_{\\text{blank: parking only}}`);
    });
    $$('#s-w .chip').forEach((b) => b.addEventListener('click', () => { W = +b.dataset.w; started = true; render(true); }));
    listeners.add(() => render(false));
    PYHOOKS.split = {
      prelude: W_PRELUDE,
      inject: () => ({ W: pyWeights(MODELS.orig), vocab: vocab.itos.slice(), cfg: pyCfg(), val: VAL, window: W }),
      apply(ex) {
        if (!ex || !Number.isInteger(ex.window) || ex.window < 2 || ex.window > 25) return 'export needs {"window": 2 to 25}';
        W = ex.window; started = true; render(true); return `window ${W}: measuring`;
      },
    };
    box.innerHTML = '<div class="small">measuring when you scroll here…</div>';
    const start = () => { started = true; render(true); };
    if ('IntersectionObserver' in window) { const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); start(); } }, { rootMargin: '400px' }); io.observe(box); } else start();
  })();

  // =====================================================================
  // Demo 4 · Who rests where: per-head shares, value sizes, cost of losing the first token
  // =====================================================================
  (function headsDemo() {
    const table = $('#h-table');
    if (!table) return;
    let k = 'orig', started = false, mark = null;
    // even spread: 1/(i+1) for each letter i >= 1, averaged over the validation names' letters
    let ev = 0, n = 0;
    for (const [, name] of VAL) { const t = [...name].length + 1; for (let i = 1; i < t; i++) { ev += 1 / (i + 1); n++; } }
    $('#h-even').textContent = pc(ev / n);
    function render(front) {
      if (!started) return;
      $$('#h-model .chip').forEach((b) => setOn(b, b.dataset.k === k));
      const S = want('shares', k, {}, front), base = want('loss', k, {}, front);
      const hasSink = !!(MODELS[k] && MODELS[k].sink);
      let h = `<tr><th>head</th><th>on the first token</th>${hasSink ? '<th>on nowhere</th>' : ''}<th>its value ÷ a letter's</th><th>loss rise without it</th></tr>`;
      for (let l = 0; l < cfg.L; l++) for (let hd = 0; hd < cfg.H; hd++) {
        const i = l * cfg.H + hd, cut = want('loss', k, { cut0: true, only: [l, hd] }, front);
        const sh = S && S.first[i];
        const bar = (v) => `<span class="as-mini"><i style="width:${Math.min(100, v * 100).toFixed(0)}%"></i></span>`;
        h += `<tr${mark && mark[0] === l && mark[1] === hd ? ' class="on"' : ''}><td>layer ${l + 1}, head ${hd + 1}</td>` +
          `<td>${S ? bar(sh) + pc(sh) : '…'}</td>` +
          (hasSink ? `<td>${S ? pc(S.sink[i]) : '…'}</td>` : '') +
          `<td>${S ? '×' + S.ratio[i].toFixed(2) : '…'}</td>` +
          `<td>${cut == null || base == null ? '…' : (cut - base >= 0 ? '+' : '−') + Math.abs(cut - base).toFixed(3)}</td></tr>`;
      }
      table.innerHTML = h;
      const left = queue.length + (busy ? 1 : 0);
      $('#h-status').textContent = left ? `measuring on all 999 validation names… (${left} measurement${left > 1 ? 's' : ''} queued, page-wide)` : `${LABEL[k]}: loss ${base == null ? '…' : base.toFixed(3)} with every head seeing everything`;
      updMath();
    }
    const updMath = mathUpdater('heads', () => {
      tex($('#h-tex'), `\\text{share}_h = \\frac{1}{n}\\sum_{\\text{letters } i} a_{i0}, \\qquad \\text{ratio}_h = \\frac{\\text{avg}\\ \\lVert v_0 \\rVert}{\\text{avg}_{i \\ge 1} \\lVert v_i \\rVert}`);
    });
    $$('#h-model .chip').forEach((b) => b.addEventListener('click', async () => {
      const kk = b.dataset.k;
      if (!MODELS[kk]) { b.disabled = true; try { await loadRetrained(); } catch (e) { $('#h-status').textContent = 'Could not load the retrained models: ' + e.message; b.disabled = false; return; } b.disabled = false; }
      k = kk; started = true; render(true);
    }));
    let t = null;
    listeners.add(() => { if (!t) t = setTimeout(() => { t = null; render(); }, 200); });
    PYHOOKS.heads = {
      prelude: W_PRELUDE,
      inject: () => { const S = cache.get(keyOf('shares', 'orig', {})); return { W: pyWeights(MODELS.orig), vocab: vocab.itos.slice(), cfg: pyCfg(), val: VAL, js_first: S ? [S.first.slice(0, 4), S.first.slice(4, 8)] : null }; },
      apply(ex) {
        const ok = (v, n) => Number.isInteger(v) && v >= 0 && v < n;
        if (!ex || !ok(ex.layer, cfg.L) || !ok(ex.head, cfg.H)) return 'export needs {"layer", "head"}, counted from 0';
        mark = [ex.layer, ex.head]; k = 'orig'; started = true; render(true);
        return `layer ${ex.layer + 1}, head ${ex.head + 1} marked in the table`;
      },
    };
    // only start this table's measurements once the reader gets near it: the window demo goes first
    table.innerHTML = '<tr><td>measuring when you scroll here…</td></tr>';
    const start = () => { started = true; render(true); };
    if ('IntersectionObserver' in window) { const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); start(); } }, { rootMargin: '400px' }); io.observe(table); } else start();
  })();
  // ---------- typeset the static math (\( … \) and \[ … \]) in the prose, drawers and cheat sheet ----------
  const typeset = () => window.renderMathInElement && window.renderMathInElement(document.querySelector('.ia') || document.body, {
    delimiters: [{ left: '\\[', right: '\\]', display: true }, { left: '\\(', right: '\\)', display: false }],
    ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'], throwOnError: false,
  });
  if (window.renderMathInElement) typeset(); else window.addEventListener('load', typeset);
})();
