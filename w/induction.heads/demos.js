// demos.js: the page. One shared training run (the recorded one from run.js, or yours, trained live in worker.js)
// feeds every demo. Uses the globals from /lib/ia/figure.js ($, $$, fmt, tex, mt, meq, matUpdater, mathUpdater,
// setup, evtPos, esc, reduceMotion, PYHOOKS, RED, TEAL, FG, MUTED) and IH from model.js.
(function () {
  'use strict';
  const cfg = IH.CFG, T = cfg.T, V = cfg.V, ABC = IH.ABC, LN26 = Math.log(26), LINE = '#d8d2cc';
  const enc = (s) => [...s].map((c) => c.charCodeAt(0) - 65);
  const dec = (a) => Array.from(a, (i) => ABC[i]).join('');
  const n0 = (v) => Math.round(v).toLocaleString('en-US');
  const redA = (a) => `rgba(204,42,65,${a})`, tealA = (a) => `rgba(86,124,119,${a})`, fgA = (a) => `rgba(34,39,42,${a})`;
  const signA = (v, mx, k = 0.9) => (v >= 0 ? redA : tealA)(Math.min(1, Math.abs(v) / (mx || 1)) * k);

  // ---------- the shared run ----------
  // run: {kind: 'recorded'|'live', seed, steps, loss[], copy[] (per step), snaps: [{step, prev, ind, fresh, copyLoss, acc, w}], done}
  const S = { run: null, recorded: null, modelRun: null, model: null, worker: null, listeners: [] };
  const onRun = (fn) => S.listeners.push(fn);
  let queued = false;
  const notify = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; for (const f of S.listeners) f(); }); };
  const modelOf = (snap) => snap._m || (snap._m = IH.fromBuffer(cfg, Float64Array.from(snap.w)));
  const lastSnap = (run) => run.snaps[run.snaps.length - 1];
  const snapAt = (run, step) => { let b = run.snaps[0]; for (const s of run.snaps) if (Math.abs(s.step - step) < Math.abs(b.step - step)) b = s; return b; };
  function useModelOf(run) { S.modelRun = run; S.model = modelOf(lastSnap(run)); }
  const modelLabel = () => !S.modelRun ? '' : S.modelRun.kind === 'recorded'
    ? `the recorded run (seed ${S.modelRun.seed}, step ${n0(lastSnap(S.modelRun).step)})`
    : `your run (seed ${S.modelRun.seed}, step ${n0(lastSnap(S.modelRun).step)})`;

  function loadRecorded() {
    return new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = 'run.js';
      s.onload = res; s.onerror = () => rej(new Error('could not load run.js')); document.head.appendChild(s);
    }).then(() => {
      const R = IH.RUN, n = R.meta.params, all = IH.f16decode(R.w16);
      delete R.w16;
      return { kind: 'recorded', seed: R.meta.cfg.seed, steps: R.meta.cfg.steps, loss: R.loss, copy: R.copy, done: true, meta: R.meta,
        snaps: R.snaps.map((s, k) => Object.assign({}, s, { w: all.subarray(k * n, (k + 1) * n) })) };
    });
  }

  // the weights as a dict of nested lists, for the 🐍 drawers (layers numbered 1 and 2, as in the text)
  function pyW(m) {
    const w = m.w, rows = (a, r, c) => Array.from({ length: r }, (_, i) => Array.from(a.subarray(i * c, (i + 1) * c)));
    const out = { E: rows(w.E, V, cfg.d), P: rows(w.P, T, cfg.d), U: rows(w.U, cfg.d, V), b: Array.from(w.b) };
    for (let l = 0; l < 2; l++) {
      for (const k of ['q', 'k', 'v']) out[`W${k}${l + 1}`] = rows(w[`W${k}${l}0`], cfg.d, cfg.dh);
      out[`Wo${l + 1}`] = rows(w[`Wo${l}0`], cfg.dh, cfg.d);
    }
    return out;
  }

  // ---------- small helpers ----------
  const relayouts = [];
  let rT = null;
  window.addEventListener('resize', () => { clearTimeout(rT); rT = setTimeout(() => relayouts.forEach((f) => f()), 120); });
  const widthOf = (el, min = 0) => { const p = el.parentElement, cs = getComputedStyle(p); return Math.max(min, Math.floor(p.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight))); };
  const seqFrom = (r, pred) => { for (let k = 0; k < 500; k++) { const s = IH.makeSeq(r, cfg); if (!pred || pred(s)) return s; } return IH.makeSeq(r, cfg); };
  const firstCopy = (s) => { for (let t = 0; t < T; t++) if (s.rep[t]) return t; return T; };
  const full = (s) => s.x.concat([s.y[T - 1]]); // the 33 letters
  // copyable, for a row of letters: c[i] = letter i could be copied (the letter before it appeared earlier, followed by it)
  const copyRow = (a) => a.map((_, i) => { if (i < 2) return false; for (let j = 0; j < i - 1; j++) if (a[j] === a[i - 1] && a[j + 1] === a[i]) return true; return false; });
  const argmax = (a, off = 0, n = a.length) => { let b = 0; for (let i = 1; i < n; i++) if (a[off + i] > a[off + b]) b = i; return b; };
  const attnRow = (o, l, i) => { const A = o.C[l][0].A, n = Math.round(Math.sqrt(A.length)); return Array.from(A.subarray(i * n, i * n + i + 1)); };

  // an SVG strip of letters with attention arcs: layer-2 head above in red, layer-1 head below in dark
  function arcStrip(el, letters, o) {
    const n = letters.length, cw = 22, W = n * cw + 8, top = 74, rowY = top + 4, h = 26, under = o.under ? 26 : 0, H = rowY + h + under + 70;
    const X = (i) => 4 + i * cw + cw / 2;
    let svg = `<svg viewBox="0 0 ${W} ${H}" style="min-width:${Math.min(W, 640)}px" role="img" aria-label="${esc(o.label || 'letters with attention arcs')}"><g font-family="JetBrains Mono, monospace" text-anchor="middle">`;
    const arcs = (row, up, color) => {
      if (!row || o.sel == null) return;
      row.forEach((a, j) => {
        if (a < 0.04 || j === o.sel) return;
        const x1 = X(o.sel), x2 = X(j), d = Math.abs(x1 - x2), hh = Math.min(62, 10 + d * 0.32);
        const y0 = up ? rowY - 1 : rowY + h + under + 1, yc = up ? y0 - hh * 1.3 : y0 + hh * 1.3;
        svg += `<path d="M${x1},${y0} C${x1},${yc} ${x2},${yc} ${x2},${y0}" fill="none" stroke="${color}" stroke-opacity="${(0.25 + 0.75 * a).toFixed(2)}" stroke-width="${(0.6 + 4.5 * a).toFixed(2)}"/>`;
      });
      if (o.sel != null) { const j = argmax(row); if (row[j] >= 0.04 && j !== o.sel) svg += `<text x="${X(j)}" y="${up ? rowY - 4 : rowY + h + under + 12}" font-size="9" fill="${color}">${Math.round(row[j] * 100)}%</text>`; }
    };
    arcs(o.a2, true, RED); arcs(o.a1, false, FG);
    letters.forEach((c, i) => {
      const sel = i === o.sel, ring = o.rings && o.rings.has(i);
      svg += `<g data-i="${i}" class="tile${o.pick ? ' pickable' : ''}"><rect x="${X(i) - cw / 2 + 1.5}" y="${rowY}" width="${cw - 3}" height="${h}" rx="4" fill="${sel ? redA(0.14) : '#fff'}" stroke="${sel ? RED : ring ? RED : LINE}" stroke-width="${sel ? 2 : 1}" ${ring && !sel ? 'stroke-dasharray="3 2"' : ''}/><text x="${X(i)}" y="${rowY + 18}" font-size="14" fill="${FG}">${c}</text>`;
      if (o.under && o.under[i]) { const u = o.under[i]; svg += `<text x="${X(i)}" y="${rowY + h + 17}" font-size="12" fill="${u.color}" font-weight="${u.bold ? 700 : 400}">${u.ch}</text>`; }
      svg += '</g>';
    });
    if (o.under) svg += `<text x="2" y="${rowY + h + 17}" font-size="8" fill="${MUTED}" text-anchor="start">↳</text>`;
    el.innerHTML = svg + '</g></svg>';
    if (o.pick) for (const g of el.querySelectorAll('g.tile')) g.addEventListener('click', () => o.pick(+g.dataset.i));
  }

  // canvas setup that also pins the CSS size (some canvases are wider than a phone and scroll inside their box)
  const setupW = (cv, w, h) => { const ctx = setup(cv, w, h); cv.style.width = w + "px"; cv.style.height = h + "px"; return ctx; };

  // a line chart frame: returns {ctx, x(v), y(v), box}
  function frame(cv, w, h, xmax, ymax, opts = {}) {
    const ctx = setupW(cv, w, h), L = opts.left ?? 38, R = 10, Tp = opts.top ?? 10, B = opts.bottom ?? 24;
    const x = (v) => L + (v / xmax) * (w - L - R), y = (v) => Tp + (1 - v / ymax) * (h - Tp - B);
    ctx.clearRect(0, 0, w, h);
    ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.strokeStyle = LINE; ctx.lineWidth = 1;
    for (const t of opts.yticks || []) { ctx.beginPath(); ctx.moveTo(L, y(t)); ctx.lineTo(w - R, y(t)); ctx.stroke(); ctx.textAlign = 'right'; ctx.fillText(opts.yfmt ? opts.yfmt(t) : t, L - 5, y(t) + 3.5); }
    ctx.textAlign = 'center';
    for (const t of opts.xticks || []) { const s = String(opts.xfmt ? opts.xfmt(t) : t); ctx.fillText(s, Math.min(x(t), w - 2 - ctx.measureText(s).width / 2), h - B + 15); }
    return { ctx, x, y, box: { L, R, T: Tp, B, w, h } };
  }
  const smooth = (a, k = 25) => { const out = new Array(a.length); let s = 0; for (let i = 0; i < a.length; i++) { s += a[i]; if (i >= k) s -= a[i - k]; out[i] = s / Math.min(i + 1, k); } return out; };

  // ================= Demo 1: the copying game =================
  (function task() {
    const el = { seq: $('#task-seq'), read: $('#task-read'), play: $('#task-play'), wrap: $('#task-guesswrap'), guess: $('#task-guess'), reveal: $('#task-reveal'), nw: $('#task-new'), orig: $('#task-orig') };
    if (!el.seq) return;
    const first = dec(full(seqFrom(IH.rng(11), (s) => { const f = firstCopy(s); return f >= 13 && f <= 17; })));
    const st = { letters: first, play: false, k: 1, res: [] };
    const mat = matUpdater('task', () => {
      const a = enc(st.letters), c = copyRow(a), cols = a.map((_, i) => i);
      return mt('ids it reads', [a.slice(0, T)], { rows: ['reads'], cols: cols.slice(0, T), d: 0 }) + mt('ids it guesses', [a.slice(1)], { rows: ['guesses'], cols: cols.slice(1), d: 0 }) +
        mt('copyable', [c.slice(1).map(Number)], { rows: ['y'], cols: cols.slice(1), d: 0 });
    });
    const math = mathUpdater('task', () => {
      const c = copyRow(enc(st.letters)), fresh = c.slice(1).filter((v) => !v).length;
      tex($('#task-tex'), `L_{\\text{blind}} = \\log 26 = 3.258 \\qquad L_{\\text{copier}} = \\frac{${fresh}}{32}\\,\\log 26 + \\frac{${32 - fresh}}{32}\\cdot 0 = ${(fresh / 32 * LN26).toFixed(3)}`);
    });
    function render() {
      const a = [...st.letters], c = copyRow(enc(st.letters));
      el.seq.innerHTML = a.map((ch, i) => {
        const hidden = st.play && i >= st.k, r = st.res[i];
        const cls = ['t', c[i] ? 'copy' : '', hidden ? 'hid' : '', st.play && i === st.k ? 'cur' : '', r ? r : ''].join(' ');
        return `<span class="${cls}" title="${i === 0 ? 'the first letter: nothing to guess' : c[i] ? 'copyable' : 'fresh'}">${hidden ? (i === st.k ? '?' : '') : ch}</span>`;
      }).join('');
      const fresh = c.slice(1).filter((v) => !v).length, cp = 32 - fresh;
      if (!st.play) {
        el.read.innerHTML = `32 letters to guess: <b class="red">${cp} copyable</b>, ${fresh} fresh. Blind guessing costs ${LN26.toFixed(3)} per letter; a perfect copier averages <b>${(fresh / 32 * LN26).toFixed(3)}</b> on this row.`;
      } else {
        let rc = 0, nc = 0, rf = 0, nf = 0;
        for (let i = 1; i < st.k; i++) { if (st.res[i] === 'skip') continue; if (c[i]) { nc++; if (st.res[i] === 'right') rc++; } else { nf++; if (st.res[i] === 'right') rf++; } }
        const done = st.k > 32;
        el.read.innerHTML = `${done ? '<b>Done.</b> ' : ''}Your guesses: <b class="red">copyable ${rc} of ${nc} right</b> · fresh ${rf} of ${nf} right${done ? `. A blind guesser expects 1 in 26 on both.` : ''}`;
        if (done) stop(false);
      }
      mat(); math();
    }
    function stop(rerender = true) { st.play = false; el.wrap.hidden = true; el.reveal.hidden = true; el.play.classList.remove('on'); if (rerender) render(); }
    function set(letters) { st.letters = letters; st.play = false; st.k = 1; st.res = []; el.wrap.hidden = true; el.reveal.hidden = true; el.play.classList.remove('on'); render(); }
    function guess(ch) {
      if (!st.play || st.k > 32) return;
      st.res[st.k] = ch == null ? 'skip' : ch === st.letters[st.k] ? 'right' : 'wrong';
      st.k++; render();
    }
    el.play.onclick = () => {
      st.play = true; st.k = 1; st.res = []; el.wrap.hidden = false; el.reveal.hidden = false; el.play.classList.add('on');
      render(); el.guess.value = ''; el.guess.focus({ preventScroll: true });
    };
    el.guess.addEventListener('input', () => {
      const ch = el.guess.value.toUpperCase().replace(/[^A-Z]/g, '').slice(-1); el.guess.value = '';
      if (ch) guess(ch);
    });
    el.reveal.onclick = () => { guess(null); el.guess.focus({ preventScroll: true }); };
    el.nw.onclick = () => set(dec(full(IH.makeSeq(IH.rng((Math.random() * 2 ** 31) | 0), cfg))));
    el.orig.onclick = () => set(first);
    PYHOOKS.task = {
      inject: () => ({ letters: st.letters }),
      apply: (ex) => {
        const s = String(ex && ex.letters || '').toUpperCase();
        if (!/^[A-Z]{33}$/.test(s)) return 'export {"letters": ...} needs 33 capital letters';
        set(s); return 'new sequence shown ↑';
      },
    };
    render();
  })();

  // ================= Demo 2: training =================
  const train = (function () {
    const cv = $('#train-cv');
    if (!cv) return null;
    const el = { go: $('#train-go'), seed: $('#train-seed'), stop: $('#train-stop'), reset: $('#train-reset'), stats: $('#train-stats'), status: $('#train-status'), pydot: $('#train-pydot') };
    let hover = null, pyPts = null, cache = { run: null, n: -1 };
    function curves(run) {
      if (cache.run !== run || cache.n !== run.loss.length) cache = { run, n: run.loss.length, l: smooth(run.loss), c: smooth(run.copy) };
      return cache;
    }
    function draw() {
      const run = S.run, w = widthOf(cv), h = w < 520 ? 220 : 270;
      const xmax = run ? Math.max(run.steps, run.loss.length) : cfg.steps;
      const f = frame(cv, w, h, xmax, 3.7, { yticks: [0, 1, 2, 3], xticks: [0, 500, 1000, 1500, 2000, 2500, 3000].filter((t) => t <= xmax), xfmt: n0 });
      const { ctx, x, y } = f;
      ctx.setLineDash([5, 4]); ctx.strokeStyle = MUTED; ctx.beginPath(); ctx.moveTo(x(0), y(LN26)); ctx.lineTo(x(xmax), y(LN26)); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = MUTED; ctx.textAlign = 'right'; ctx.fillText('blind guess 3.26', x(xmax) - 2, y(LN26) - 5);
      if (!run) { ctx.textAlign = 'center'; ctx.fillText('loading the recorded run…', w / 2, h / 2); return; }
      const c = curves(run), n = run.loss.length;
      const line = (a, color, lw) => { ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.beginPath(); for (let i = 0; i < n; i++) { const X = x(i + 1), Y = y(Math.min(3.7, a[i])); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); } ctx.stroke(); };
      line(run.loss, fgA(0.12), 1); line(run.copy, redA(0.12), 1);
      line(c.l, FG, 1.8); line(c.c, RED, 2.2);
      if (pyPts) for (const [s, l, cl] of pyPts) for (const [v, col] of [[l, FG], [cl, RED]]) { ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x(s), y(v), 4.5, 0, 7); ctx.stroke(); }
      if (hover != null && hover <= n) {
        ctx.strokeStyle = fgA(0.35); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x(hover), y(3.7)); ctx.lineTo(x(hover), y(0)); ctx.stroke();
        for (const [a, col] of [[c.l, FG], [c.c, RED]]) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x(hover), y(a[hover - 1]), 3.5, 0, 7); ctx.fill(); }
      }
      if (!run.done) { ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(x(n), y(c.c[n - 1] || LN26), 4, 0, 7); ctx.fill(); }
    }
    function stats() {
      const run = S.run;
      if (!run) { el.stats.innerHTML = ''; return; }
      const n = run.loss.length, at = hover != null ? Math.min(hover, n) : n;
      if (!at) { el.stats.innerHTML = '<span>step <b>0</b></span>'; return; }
      const c = curves(run), sn = snapAt(run, at);
      el.stats.innerHTML = `<span>step <b>${n0(at)}</b></span><span>loss <b>${c.l[at - 1].toFixed(2)}</b></span><span>on copyable letters <b>${c.c[at - 1].toFixed(2)}</b></span><span>copy accuracy <b>${Math.round(sn.acc * 100)}%</b> <span class="small">(step ${n0(sn.step)})</span></span>`;
    }
    function status() {
      const run = S.run;
      el.stop.disabled = !S.worker; el.go.disabled = !!S.worker; el.seed.disabled = !!S.worker;
      el.reset.disabled = !S.recorded || run === S.recorded;
      if (!run) { el.status.textContent = 'Loading the recorded run…'; return; }
      if (run.kind === 'recorded') { const m = run.meta; el.status.textContent = `Recorded run: seed ${run.seed}, ${n0(run.steps)} steps of 16 sequences, trained by this page's own model.js (${m.where}) in ${(m.trainMs / 1000).toFixed(1)} s.`; return; }
      const secs = ((run.ms || performance.now() - run.t0) / 1000).toFixed(1);
      if (run.failed) { el.status.textContent = `Training stopped with an error: ${run.failed}. The recorded run is still available: press ⟲ recorded run.`; return; }
      if (!run.done) { el.status.textContent = `Training in your browser… step ${n0(run.loss.length)} of ${n0(run.steps)} · ${secs} s`; return; }
      let same = '';
      if (S.recorded && run.seed === S.recorded.seed && run.loss.length === S.recorded.loss.length) {
        const eq = run.loss.every((v, i) => v === S.recorded.loss[i]);
        same = eq ? ' Same seed as the recording, and every one of the 2,000 losses matches it.' : ' Same seed as the recording; your browser rounds some math slightly differently, so the numbers drift a little from it.';
      }
      el.status.textContent = run.stopped ? `Stopped at step ${n0(run.loss.length)} (${secs} s). The other demos keep using ${modelLabel()}.` : `Done: your run, seed ${run.seed}, ${n0(run.loss.length)} steps in ${secs} s. Every demo below now uses it.${same}`;
    }
    function start(seed, steps) {
      if (S.worker) return;
      let worker;
      try { worker = new Worker('worker.js'); } catch (e) { el.status.textContent = `This browser can't start a background thread here (${e.message}), so it can't train live. The recorded run stays.`; return; }
      const run = { kind: 'live', seed, steps, loss: [], copy: [], snaps: [], done: false, t0: performance.now() };
      S.worker = worker; S.run = run; pyPts = null; el.pydot.hidden = true; hover = null; notify();
      worker.onmessage = (e) => {
        const m = e.data;
        if (m.type === 'steps') { for (let i = 0; i < m.loss.length; i++) { run.loss.push(m.loss[i]); run.copy.push(m.copy[i]); } }
        else if (m.type === 'snap') run.snaps.push(Object.assign({ step: m.step, w: m.w }, m.m));
        else if (m.type === 'done') { run.done = true; run.ms = m.ms; run.stopped = m.stopped; worker.terminate(); S.worker = null; if (!m.stopped) useModelOf(run); }
        notify();
      };
      worker.onerror = (e) => { run.done = true; run.failed = e.message || 'unknown error'; worker.terminate(); S.worker = null; notify(); };
      worker.postMessage({ type: 'start', seed, steps });
    }
    el.go.onclick = () => start(cfg.seed, cfg.steps);
    el.seed.onclick = () => start(1 + ((Math.random() * 99998) | 0), 3000);
    el.stop.onclick = () => { if (S.worker) S.worker.postMessage({ type: 'stop' }); };
    el.reset.onclick = () => { if (S.worker) { S.worker.terminate(); S.worker = null; } if (S.recorded) { S.run = S.recorded; useModelOf(S.recorded); pyPts = null; el.pydot.hidden = true; hover = null; notify(); } };
    const pick = (e) => { const run = S.run; if (!run) return; const [px] = evtPos(cv, e), L = 38, w = cv._w; const xmax = Math.max(run.steps, run.loss.length); hover = Math.max(1, Math.min(run.loss.length, Math.round((px - L) / (w - L - 10) * xmax))); draw(); stats(); mat(); };
    cv.addEventListener('pointermove', pick); cv.addEventListener('pointerdown', pick);
    cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { hover = null; draw(); stats(); } });
    cv.addEventListener('keydown', (e) => {
      const run = S.run; if (!run) return;
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return;
      e.preventDefault(); hover = Math.max(1, Math.min(run.loss.length, (hover || run.loss.length) + d * (e.shiftKey ? 200 : 20))); draw(); stats();
    });
    const mat = matUpdater('train', () => {
      const run = S.run; if (!run) return '';
      const rows = [];
      for (let s = 100; s <= run.loss.length; s += 100) {
        const l = run.loss.slice(s - 100, s), c = run.copy.slice(s - 100, s), sn = snapAt(run, s);
        rows.push([s, l.reduce((a, b) => a + b, 0) / 100, c.reduce((a, b) => a + b, 0) / 100, sn.acc]);
      }
      return mt('training run', rows.map((r) => r.slice(1)), { rows: rows.map((r) => n0(r[0])), cols: ['loss', 'copy loss', 'copy acc'], d: 2 });
    });
    const math = mathUpdater('train', () => {
      const run = S.run; if (!run || !run.loss.length) return;
      const c = curves(run), at = hover != null ? Math.min(hover, run.loss.length) : run.loss.length;
      tex($('#train-tex'), `\\text{step } ${at}: \\quad \\bar L = ${c.l[at - 1].toFixed(3)} \\qquad \\bar L_{\\text{copyable}} = ${c.c[at - 1].toFixed(3)} \\qquad \\log 26 = 3.258`);
    });
    PYHOOKS.train = {
      inject: () => {
        const run = S.run, picks = [];
        for (let s = 0; s <= run.loss.length; s += 200) picks.push(snapAt(run, s));
        return { steps: picks.map((p) => p.step), weights: picks.map((p) => pyW(modelOf(p))) };
      },
      apply: (ex) => {
        const pts = ex && ex.points;
        if (!Array.isArray(pts) || !pts.every((p) => Array.isArray(p) && p.length >= 3 && p.every(Number.isFinite))) return 'export {"points": [[step, loss, copy_loss], ...]} to draw them';
        pyPts = pts; el.pydot.hidden = false; draw(); return `${pts.length} checkpoints drawn as rings ↑`;
      },
    };
    onRun(() => { draw(); stats(); status(); mat(); math(); });
    relayouts.push(draw);
    draw(); status();
    return { draw };
  })();

  // ================= Demo 3: two heads over time =================
  (function heads() {
    const tl = $('#heads-tl'), m1 = $('#heads-m1'), m2 = $('#heads-m2');
    if (!tl) return;
    const el = { play: $('#heads-play'), seq: $('#heads-seq'), reset: $('#heads-reset'), arcs: $('#heads-arcs'), read: $('#heads-read') };
    const defSeq = () => seqFrom(IH.rng(2025), (s) => { const f = firstCopy(s); return f >= 11 && f <= 15 && new Set(s.x.slice(0, f)).size === f; });
    const st = { k: null, seq: defSeq(), sel: 22, py: null, playing: 0, seqR: IH.rng(77) };
    let out = null, outKey = '';
    const run = () => S.run;
    const snapK = () => { const r = run(); return r ? Math.min(st.k == null ? r.snaps.length - 1 : st.k, r.snaps.length - 1) : 0; };
    function forward() {
      const r = run(); if (!r || !r.snaps.length) return null;
      const sn = r.snaps[snapK()], key = sn.step + '|' + r.seed + '|' + r.kind + '|' + st.seq.x.join(',');
      if (key !== outKey) { out = IH.forward(modelOf(sn), st.seq.x); outKey = key; st.py = null; }
      return out;
    }
    const ringsFor = (x, i) => { const s = new Set(); for (let j = 1; j <= i; j++) if (x[j - 1] === x[i]) s.add(j); return s; };
    function drawTimeline() {
      const r = run(), w = widthOf(tl), h = 170;
      const xmax = r ? Math.max(r.steps, r.loss.length, 1) : cfg.steps;
      const ctx = setupW(tl, w, h), L = 38, R = 10, x = (v) => L + (v / xmax) * (w - L - R);
      ctx.clearRect(0, 0, w, h); ctx.font = '11px JetBrains Mono, monospace';
      const p1 = { t: 8, b: 62 }, p2 = { t: 76, b: 146 }, y1 = (v) => p1.t + (1 - v / 3.7) * (p1.b - p1.t), y2 = (v) => p2.t + (1 - v) * (p2.b - p2.t);
      ctx.strokeStyle = LINE; ctx.fillStyle = MUTED; ctx.textAlign = 'right';
      for (const t of [1, 3]) { ctx.beginPath(); ctx.moveTo(L, y1(t)); ctx.lineTo(w - R, y1(t)); ctx.stroke(); ctx.fillText(t, L - 5, y1(t) + 3.5); }
      for (const t of [0, 0.5, 1]) { ctx.beginPath(); ctx.moveTo(L, y2(t)); ctx.lineTo(w - R, y2(t)); ctx.stroke(); ctx.fillText(t, L - 5, y2(t) + 3.5); }
      ctx.textAlign = 'left'; ctx.fillText('copy loss', L + 4, p1.t + 9); ctx.fillText('score', L + 4, p2.t + 9);
      ctx.textAlign = 'center';
      for (const t of [0, 500, 1000, 1500, 2000, 2500, 3000]) if (t <= xmax) { const s = n0(t); ctx.fillText(s, Math.min(x(t), w - 2 - ctx.measureText(s).width / 2), h - 8); }
      if (!r || !r.snaps.length) { ctx.fillText('loading the recorded run…', w / 2, 60); return; }
      const sm = smooth(r.copy);
      ctx.strokeStyle = redA(0.45); ctx.lineWidth = 1.6; ctx.beginPath(); sm.forEach((v, i) => { const X = x(i + 1), Y = y1(Math.min(3.7, v)); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.stroke();
      const sline = (key, col) => { ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.beginPath(); r.snaps.forEach((s, i) => { const X = x(s.step), Y = y2(s[key]); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.stroke(); };
      sline('prev', FG); sline('ind', RED);
      const sn = r.snaps[snapK()], X = x(sn.step);
      ctx.strokeStyle = FG; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(X, p1.t - 4); ctx.lineTo(X, p2.b + 2); ctx.stroke();
      ctx.fillStyle = FG; ctx.beginPath(); ctx.moveTo(X - 6, p2.b + 10); ctx.lineTo(X + 6, p2.b + 10); ctx.lineTo(X, p2.b + 2); ctx.fill();
      for (const [v, col] of [[sn.prev, FG], [sn.ind, RED]]) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(X, y2(v), 4, 0, 7); ctx.fill(); }
    }
    function drawMap(cv, A, isH2) {
      const x = st.seq.x, n = x.length, w = widthOf(cv), lab = 13, cell = (w - lab) / n, h = lab + cell * n;
      const ctx = setupW(cv, w, h); ctx.clearRect(0, 0, w, h);
      cv._cell = cell; cv._lab = lab;
      ctx.font = `${Math.min(10, cell * 0.85).toFixed(1)}px JetBrains Mono, monospace`; ctx.textAlign = 'center'; ctx.fillStyle = MUTED;
      for (let i = 0; i < n; i++) { ctx.fillText(ABC[x[i]], lab + (i + 0.5) * cell, 10); ctx.fillText(ABC[x[i]], lab / 2, lab + (i + 0.5) * cell + 3.5); }
      ctx.fillStyle = '#fff'; ctx.fillRect(lab, lab, n * cell, n * cell); // upper triangle (the future) stays blank white
      for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
        ctx.fillStyle = '#fff'; ctx.fillRect(lab + j * cell, lab + i * cell, cell, cell);
        const a = A ? A[i][j] : 0; if (a > 0.004) { ctx.fillStyle = redA(Math.min(1, a) * 0.95); ctx.fillRect(lab + j * cell, lab + i * cell, cell, cell); }
      }
      if (isH2) {
        ctx.strokeStyle = fgA(0.55); ctx.lineWidth = 1;
        for (let i = 0; i < n; i++) for (const j of ringsFor(x, i)) { ctx.beginPath(); ctx.arc(lab + (j + 0.5) * cell, lab + (i + 0.5) * cell, cell * 0.36, 0, 7); ctx.stroke(); }
      }
      if (st.sel != null) { ctx.strokeStyle = FG; ctx.lineWidth = 1.5; ctx.strokeRect(lab + 0.5, lab + st.sel * cell, (st.sel + 1) * cell - 1, cell); }
    }
    function maps() {
      const o = forward(); if (!o) return [null, null];
      if (st.py) return st.py;
      const mk = (l) => Array.from({ length: T }, (_, i) => attnRow(o, l, i));
      return [mk(0), mk(1)];
    }
    function render() {
      drawTimeline();
      const [A1, A2] = maps();
      drawMap(m1, A1, false); drawMap(m2, A2, true);
      const letters = st.seq.x.map((i) => ABC[i]);
      const sel = st.sel;
      arcStrip(el.arcs, letters, { sel, a1: A1 && sel != null ? A1[sel].slice(0, sel + 1) : null, a2: A2 && sel != null ? A2[sel].slice(0, sel + 1) : null, rings: sel != null ? ringsFor(st.seq.x, sel) : null, label: 'the row, with where the selected letter looks', pick: (i) => { st.sel = i; render(); } });
      const r = run();
      if (!r || !r.snaps.length) { el.read.textContent = 'Loading the recorded run…'; return; }
      const sn = r.snaps[snapK()];
      let s = `<b>step ${n0(sn.step)}</b> of ${r.kind === 'recorded' ? 'the recorded run' : 'your run'} · copy accuracy <b>${Math.round(sn.acc * 100)}%</b> · layer-1 head previous-letter score <b>${sn.prev.toFixed(2)}</b> · layer-2 head induction score <b class="red">${sn.ind.toFixed(2)}</b> <span class="small">(24 test sequences)</span>`;
      if (st.py) s += ' · <b>maps from 🐍 Python</b>';
      if (sel != null && A1) {
        const j1 = argmax(A1[sel].slice(0, sel + 1)), j2 = argmax(A2[sel].slice(0, sel + 1));
        s += `<br>Letter ${letters[sel]} at position ${sel}: the layer-1 head looks most at ${letters[j1]} (position ${j1}, ${Math.round(A1[sel][j1] * 100)}%), the layer-2 head at ${letters[j2]} (position ${j2}, ${Math.round(A2[sel][j2] * 100)}%).`;
      } else s += '<br>Hover or tap a row of a map, or a letter below, to see where it looks.';
      el.read.innerHTML = s;
      mat(); math();
    }
    const scrubTo = (k) => { const r = run(); if (!r) return; st.k = Math.max(0, Math.min(r.snaps.length - 1, k)); st.py = null; render(); };
    const tlPick = (e) => { const r = run(); if (!r) return; const [px] = evtPos(tl, e), L = 38, w = tl._w, xmax = Math.max(r.steps, r.loss.length, 1); const step = (px - L) / (w - L - 10) * xmax; scrubTo(r.snaps.indexOf(snapAt(r, step))); };
    let drag = false;
    tl.addEventListener('pointerdown', (e) => { drag = true; stopPlay(); tl.setPointerCapture(e.pointerId); tlPick(e); });
    tl.addEventListener('pointermove', (e) => { if (drag) tlPick(e); });
    tl.addEventListener('pointerup', () => { drag = false; });
    tl.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return;
      e.preventDefault(); stopPlay(); scrubTo(snapK() + d * (e.shiftKey ? 5 : 1));
    });
    for (const cv of [m1, m2]) {
      const pickRow = (e) => { const [, py] = evtPos(cv, e), i = Math.floor((py - cv._lab) / cv._cell); if (i >= 0 && i < T && i !== st.sel) { st.sel = i; render(); } };
      cv.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') pickRow(e); });
      cv.addEventListener('pointerdown', pickRow);
    }
    function stopPlay() { if (st.playing) cancelAnimationFrame(st.playing); st.playing = 0; el.play.classList.remove('on'); el.play.textContent = '▶ play'; }
    el.play.onclick = () => {
      const r = run(); if (!r) return;
      if (st.playing) return stopPlay();
      if (reduceMotion()) return scrubTo(r.snaps.length - 1);
      let k = snapK() >= r.snaps.length - 1 ? 0 : snapK(), last = 0;
      el.play.classList.add('on'); el.play.textContent = '■ pause';
      const tick = (t) => { if (t - last > 45) { last = t; scrubTo(k++); } if (k < r.snaps.length) st.playing = requestAnimationFrame(tick); else stopPlay(); };
      st.playing = requestAnimationFrame(tick);
    };
    for (const b of $$('#heads [data-step]')) b.onclick = () => { stopPlay(); const r = run(); if (!r) return; scrubTo(b.dataset.step === 'end' ? r.snaps.length - 1 : r.snaps.indexOf(snapAt(r, +b.dataset.step))); };
    el.seq.onclick = () => { st.seq = seqFrom(st.seqR, (s) => firstCopy(s) <= 20); st.sel = null; st.py = null; render(); };
    el.reset.onclick = () => { stopPlay(); st.seq = defSeq(); st.seqR = IH.rng(77); st.sel = 22; st.k = null; st.py = null; render(); };
    const mat = matUpdater('heads', () => {
      const [A1, A2] = maps(); if (!A1) return '';
      const i = st.sel != null ? st.sel : T - 1, letters = st.seq.x.map((c) => ABC[c]).slice(0, i + 1);
      return mt(`row ${i} (letter ${letters[i]})`, [A1[i].slice(0, i + 1), A2[i].slice(0, i + 1)], { rows: ['layer-1 head', 'layer-2 head'], cols: letters.map((c, j) => c + sub(j)) }) +
        `<p class="small">${st.sel == null ? 'Showing the last row; hover or tap a row to pick another.' : ''}</p>`;
    });
    const math = mathUpdater('heads', () => {
      const [A1, A2] = maps(); if (!A1) return;
      const x = st.seq.x; let p = 0; for (let i = 1; i < T; i++) p += A1[i][i - 1];
      let s = 0, c = 0; for (let i = 0; i < T; i++) { if (![...Array(i).keys()].some((j) => x[j] === x[i])) continue; for (const j of ringsFor(x, i)) s += A2[i][j]; c++; }
      tex($('#heads-tex'), `\\text{prev} = \\tfrac{1}{31}\\big(${A1[1][0].toFixed(2)} + ${A1[2][1].toFixed(2)} + \\dots + ${A1[T - 1][T - 2].toFixed(2)}\\big) = ${(p / 31).toFixed(2)} \\qquad \\text{ind} = ${(s / Math.max(1, c)).toFixed(2)} \\;\\text{(over ${c} positions)}`);
    });
    PYHOOKS.heads = {
      inject: () => { const r = run(), sn = r.snaps[snapK()]; return { W: pyW(modelOf(sn)), step: sn.step, letters: dec(st.seq.x) }; },
      apply: (ex) => {
        const ok = (A) => Array.isArray(A) && A.length === T && A.every((r) => Array.isArray(r) && r.length === T);
        if (!ex || !ok(ex.A1) || !ok(ex.A2)) return 'export {"A1": ..., "A2": ...} needs two 32 × 32 maps';
        const fix = (A) => A.map((r) => r.map((v) => (Number.isFinite(v) ? v : 0)));
        st.py = [fix(ex.A1), fix(ex.A2)]; render(); return 'both maps redrawn from Python ↑';
      },
    };
    onRun(() => { const r = run(); if (r && !r.done) st.k = null; render(); });
    relayouts.push(render);
    render();
  })();

  // ================= Demo 4: where the keys come from =================
  (function kcomp() {
    const box = $('#kcomp-strips');
    if (!box) return;
    const el = { seq: $('#kcomp-seq'), cut: $('#kcomp-cut'), reset: $('#kcomp-reset'), read: $('#kcomp-read') };
    const seq = seqFrom(IH.rng(31), (s) => { const f = firstCopy(s); return f >= 9 && f <= 13 && new Set(s.x.slice(0, f)).size === f; });
    const x = seq.x, letters = x.map((i) => ABC[i]);
    const defSel = Math.min(T - 1, firstCopy(seq) + 5);
    const st = { i: defSel, py: null };
    const cv = document.createElement('canvas'); cv.setAttribute('aria-label', 'Score parts for each earlier letter'); box.appendChild(cv);
    let cacheKey = '', cacheVal = null;
    function compute() {
      const m = S.model; if (!m) return null;
      const key = st.i + '|' + (S.modelRun && S.modelRun.seed) + '|' + (S.modelRun && S.modelRun.kind);
      if (key === cacheKey && !st.py) return cacheVal;
      const o = IH.forward(m, x), w = m.w, d = cfg.d, dh = cfg.dh, i = st.i, X0 = o.X[0], X1 = o.X[1];
      const q = new Float64Array(dh); for (let e = 0; e < dh; e++) { let s = 0; for (let k = 0; k < d; k++) s += X1[i * d + k] * w.Wq10[k * dh + e]; q[e] = s; }
      const part = (vec) => { let s = 0; for (let e = 0; e < dh; e++) { let k = 0; for (let c = 0; c < d; c++) k += vec(c) * w.Wk10[c * dh + e]; s += q[e] * k; } return s / Math.sqrt(dh); };
      const parts = [[], [], []];
      for (let j = 0; j <= i; j++) {
        parts[0].push(part((c) => w.E[x[j] * d + c]));
        parts[1].push(part((c) => w.P[j * d + c]));
        parts[2].push(part((c) => X1[j * d + c] - X0[j * d + c]));
      }
      cacheKey = key; cacheVal = { parts }; return cacheVal;
    }
    const softmax = (s) => { const mx = Math.max(...s), e = s.map((v) => Math.exp(v - mx)), z = e.reduce((a, b) => a + b, 0); return e.map((v) => v / z); };
    function derived() {
      const c = compute(); if (!c) return null;
      const parts = st.py || c.parts, cut = el.cut.checked;
      const total = parts[0].map((_, j) => parts[0][j] + parts[1][j] + (cut ? 0 : parts[2][j]));
      return { parts, total, a: softmax(total), cut };
    }
    function draw() {
      const D = derived(), w = widthOf(cv, 560), lab = 92, n = T, cw = (w - lab - 4) / n, rh = 24, rows = ['its letter', 'its position', 'layer 1 wrote', 'score (sum)', 'attention'], h = rows.length * (rh + 4) + 8;
      const ctx = setupW(cv, w, h); ctx.clearRect(0, 0, w, h);
      cv._lab = lab; cv._cw = cw;
      ctx.font = '11px JetBrains Mono, monospace'; ctx.textAlign = 'right';
      rows.forEach((r, k) => { ctx.fillStyle = k === 2 ? RED : FG; ctx.fillText(r, lab - 8, 4 + k * (rh + 4) + rh / 2 + 4); });
      if (!D) { ctx.textAlign = 'left'; ctx.fillStyle = MUTED; ctx.fillText('loading the model…', lab, 20); return; }
      const mx = Math.max(1e-6, ...D.parts.flat().map(Math.abs), ...D.total.map(Math.abs)), best = argmax(D.a);
      ctx.textAlign = 'center'; ctx.font = `${Math.min(10, cw * 0.36).toFixed(1)}px JetBrains Mono, monospace`;
      for (let j = 0; j < n; j++) {
        const X = lab + j * cw;
        for (let k = 0; k < 5; k++) {
          const Y = 4 + k * (rh + 4);
          if (j > st.i) { ctx.fillStyle = '#f4f1ee'; ctx.fillRect(X + 0.5, Y, cw - 1, rh); continue; }
          const v = k < 3 ? D.parts[k][j] : k === 3 ? D.total[j] : D.a[j];
          const faded = k === 2 && D.cut;
          ctx.fillStyle = '#fff'; ctx.fillRect(X + 0.5, Y, cw - 1, rh);
          ctx.fillStyle = k === 4 ? redA(Math.min(1, v) * 0.95) : signA(v, mx); if (faded) ctx.globalAlpha = 0.25;
          ctx.fillRect(X + 0.5, Y, cw - 1, rh); ctx.globalAlpha = 1;
          if (cw >= 22) { ctx.fillStyle = faded ? MUTED : FG; ctx.fillText(k === 4 ? (v >= 0.005 ? Math.round(v * 100) : '') : Math.abs(v) >= 0.05 ? (v < 0 ? '−' : '') + Math.abs(v).toFixed(1) : '', X + cw / 2, Y + rh / 2 + 3.5); }
        }
      }
      ctx.strokeStyle = FG; ctx.lineWidth = 2; ctx.strokeRect(lab + best * cw + 1, 3, cw - 2, 5 * (rh + 4) - 2);
    }
    function render() {
      const D = derived();
      const rings = new Set(); for (let j = 1; j <= st.i; j++) if (x[j - 1] === x[st.i]) rings.add(j);
      arcStrip(el.seq, letters, { sel: st.i, a2: D ? D.a : null, rings, label: 'pick a query letter', pick: (i) => { st.i = i; st.py = null; render(); } });
      draw();
      if (!D) { el.read.textContent = 'Loading the model…'; return; }
      const j = argmax(D.a), p = D.parts;
      let s = `Query: <b>${letters[st.i]}</b> at position ${st.i}. The layer-2 head attends most to <b>${letters[j]}</b> at position ${j} (${Math.round(D.a[j] * 100)}%)`;
      s += rings.size ? (rings.has(j) ? ', the letter right after an earlier ' + letters[st.i] + ': an induction match.' : `, not the letter after an earlier ${letters[st.i]} (position ${[...rings].join(', ')}).`) : `. This ${letters[st.i]} hasn't appeared before, so there is nothing to copy.`;
      s += ` Its score there: letter ${fmt(p[0][j], 1)}, position ${fmt(p[1][j], 1)}, layer-1 head <b class="red">${fmt(p[2][j], 1)}</b>${D.cut ? ' (cut)' : ''}.`;
      if (st.py) s += ' <b>Parts from 🐍 Python.</b>';
      s += ` <span class="small">Model: ${modelLabel()}.</span>`;
      el.read.innerHTML = s;
      mat(); math();
    }
    cv.addEventListener('pointerdown', (e) => { const [px] = evtPos(cv, e), j = Math.floor((px - cv._lab) / cv._cw); if (j >= 0 && j < T) { st.i = j; st.py = null; render(); } });
    el.cut.onchange = render;
    el.reset.onclick = () => { st.i = defSel; st.py = null; el.cut.checked = false; render(); };
    const mat = matUpdater('kcomp', () => {
      const D = derived(); if (!D) return '';
      const cols = letters.slice(0, st.i + 1).map((c, j) => c + sub(j));
      return mt('score parts', D.parts, { rows: ['letter', 'position', 'layer-1 head'], cols, d: 2 }) + mt('score and attention', [D.total, D.a], { rows: ['score', 'attention'], cols, d: 2 });
    });
    const math = mathUpdater('kcomp', () => {
      const D = derived(); if (!D) return;
      const j = argmax(D.a), p = D.parts;
      tex($('#kcomp-tex'), `\\text{query } ${letters[st.i]}_{${st.i}},\\ \\text{key } ${letters[j]}_{${j}}: \\quad ${num(p[0][j])} + ${num(p[1][j])} + ${D.cut ? '\\cancel{' + num(p[2][j]) + '}' : num(p[2][j])} = ${num(D.total[j])} \\qquad a = ${D.a[j].toFixed(3)}`);
    });
    PYHOOKS.kcomp = {
      inject: () => ({ W: pyW(S.model), letters: dec(x), i: st.i }),
      apply: (ex) => {
        const P = ex && ex.parts;
        if (!Array.isArray(P) || P.length !== 3 || !P.every((r) => Array.isArray(r) && r.length === st.i + 1 && r.every(Number.isFinite))) return `export {"parts": ...} needs 3 rows of ${st.i + 1} numbers`;
        st.py = P; render(); return 'strips redrawn from Python ↑';
      },
    };
    onRun(() => { cacheKey = ''; st.py = null; render(); });
    relayouts.push(draw);
    render();
  })();

  // ================= Demo 5: knock out a head =================
  (function knock() {
    const cv = $('#knock-cv');
    if (!cv) return;
    const el = { stats: $('#knock-stats'), seq: $('#knock-seq'), reset: $('#knock-reset') };
    const on = { layer1: true, layer2: true, q: true, k: true, v: true };
    const probes = IH.probeSet(cfg, 48, 777);
    const defSeq = () => seqFrom(IH.rng(5), (s) => { const f = firstCopy(s); return f >= 8 && f <= 13 && new Set(s.x.slice(0, f)).size === f; });
    const st = { seq: defSeq(), r: IH.rng(55), py: null };
    const opts = () => ({ knock: new Set([!on.layer1 && '0,0', !on.layer2 && '1,0'].filter(Boolean)), cut: { q: !on.q, k: !on.k, v: !on.v } });
    const mcache = new Map();
    function measure(o) {
      const key = [...o.knock].join() + JSON.stringify(o.cut) + '|' + (S.modelRun && S.modelRun.seed) + (S.modelRun && S.modelRun.kind);
      if (!mcache.has(key)) mcache.set(key, IH.measure(S.model, probes, o.knock, o.cut));
      return mcache.get(key);
    }
    function pRight() {
      if (st.py) return st.py;
      const o = opts(), f = IH.forward(S.model, st.seq.x, { knock: o.knock, cut: o.cut });
      return st.seq.y.map((c, t) => f.probs[t * V + c]);
    }
    function draw() {
      const w = widthOf(cv, 560), h = 190, f = frame(cv, w, h, T, 1, { yticks: [0, 0.5, 1], bottom: 22 });
      const { ctx, x, y } = f;
      ctx.setLineDash([4, 3]); ctx.strokeStyle = MUTED; ctx.beginPath(); ctx.moveTo(x(0), y(1 / 26)); ctx.lineTo(x(T), y(1 / 26)); ctx.stroke(); ctx.setLineDash([]);
      if (!S.model) { ctx.fillStyle = MUTED; ctx.textAlign = 'center'; ctx.fillText('loading the model…', w / 2, h / 2); return; }
      const p = pRight(), bw = (x(1) - x(0));
      ctx.font = `${Math.min(11, bw * 0.6).toFixed(1)}px JetBrains Mono, monospace`; ctx.textAlign = 'center';
      for (let t = 0; t < T; t++) {
        ctx.fillStyle = st.seq.rep[t] ? RED : '#b9b2ab';
        ctx.fillRect(x(t) + bw * 0.15, y(p[t]), bw * 0.7, y(0) - y(p[t]));
        ctx.fillStyle = st.seq.rep[t] ? RED : MUTED; ctx.fillText(ABC[st.seq.y[t]], x(t) + bw / 2, h - 7);
      }
    }
    function render() {
      for (const b of $$('#knock-heads .chip')) b.classList.toggle('on', on[b.dataset.h]);
      for (const b of $$('#knock-paths .chip')) { b.classList.toggle('on', on[b.dataset.p]); b.disabled = !on.layer1 || !on.layer2; }
      draw();
      if (!S.model) { el.stats.textContent = 'Loading the model…'; return; }
      const M = measure(opts()), p = pRight();
      let cs = 0, cn = 0; for (let t = 0; t < T; t++) if (st.seq.rep[t]) { cs += p[t]; cn++; }
      el.stats.innerHTML = `<span>copy accuracy <b>${(M.copyAcc * 100).toFixed(1)}%</b> <span class="small">(48 sequences; chance 3.8%)</span></span><span>loss on copyable letters <b>${M.lossCopy.toFixed(2)}</b></span><span>this row: mean p on copyable <b>${(cs / Math.max(1, cn)).toFixed(2)}</b>${st.py ? ' (🐍)' : ''}</span>`;
      mat(); math();
    }
    for (const b of $$('#knock-heads .chip')) b.onclick = () => { on[b.dataset.h] = !on[b.dataset.h]; st.py = null; render(); };
    for (const b of $$('#knock-paths .chip')) b.onclick = () => { on[b.dataset.p] = !on[b.dataset.p]; st.py = null; render(); };
    el.seq.onclick = () => { st.seq = seqFrom(st.r, (s) => firstCopy(s) <= 18); st.py = null; render(); };
    el.reset.onclick = () => { Object.assign(on, { layer1: true, layer2: true, q: true, k: true, v: true }); st.seq = defSeq(); st.r = IH.rng(55); st.py = null; render(); };
    const CASES = [['both heads on', {}, {}], ['layer-1 head off', { layer1: 0 }, {}], ['layer-2 head off', { layer2: 0 }, {}], ['both off', { layer1: 0, layer2: 0 }, {}], ['layer-1 head cut from keys', {}, { k: 1 }], ['… from queries', {}, { q: 1 }], ['… from values', {}, { v: 1 }]];
    const mat = matUpdater('knock', () => {
      if (!S.model) return '';
      const cur = opts(), curKey = [...cur.knock].join() + JSON.stringify(cur.cut);
      const rows = [], names = [];
      for (const [name, h, c] of CASES) {
        const o = { knock: new Set([h.layer1 === 0 && '0,0', h.layer2 === 0 && '1,0'].filter(Boolean)), cut: { q: !!c.q, k: !!c.k, v: !!c.v } };
        const M = measure(o); rows.push([M.copyAcc, M.lossCopy]); names.push((([...o.knock].join() + JSON.stringify(o.cut)) === curKey ? '▸ ' : '') + name);
      }
      return mt('all switches, 48 test sequences', rows, { rows: names, cols: ['copy accuracy', 'copy loss'], d: 3 });
    });
    const math = mathUpdater('knock', () => {
      const parts = [];
      parts.push(on.layer1 ? 'x^{(1)}_i = x^{(0)}_i + y^{(1)}_i W_O^{(1)}' : 'x^{(1)} = x^{(0)}');
      if (!on.layer2) parts.push('x^{(2)} = x^{(1)}');
      else if (on.layer1) for (const [k, n] of [['q', 'q_i = '], ['k', 'k_j = '], ['v', 'v_j = ']]) parts.push(n + (on[k] ? `x^{(1)} W_${k.toUpperCase()}` : `x^{(0)} W_${k.toUpperCase()}`));
      tex($('#knock-tex'), parts.join(' \\qquad '));
    });
    PYHOOKS.knock = {
      inject: () => ({ W: pyW(S.model), letters: dec(full(st.seq)), on: Object.fromEntries(Object.entries(on).map(([k, v]) => [k, !!v])) }),
      apply: (ex) => {
        const p = ex && ex.p;
        if (!Array.isArray(p) || p.length !== T || !p.every(Number.isFinite)) return 'export {"p": ...} needs 32 probabilities';
        st.py = p; render(); return 'bars redrawn from Python ↑';
      },
    };
    onRun(() => { mcache.clear(); st.py = null; render(); });
    relayouts.push(draw);
    render();
  })();

  // ================= Demo 6: your own sequence =================
  (function yours() {
    const inp = $('#yours-in');
    if (!inp) return;
    const el = { arcs: $('#yours-arcs'), read: $('#yours-read'), presets: $('#yours-presets') };
    const PRESETS = [['phở', 'PHOBACPHOBACPHOBACPHOBAC'], ['a name', 'ALICENGUYENALICENGUYEN'], ['a sentence', 'THEQUICKFOXTHEQUICKFOX'], ['no repeat', 'QWERTYUIOPASDFGHJKL']];
    const st = { sel: 15, py: null };
    const clean = () => inp.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, T);
    for (const [name, s] of PRESETS) { const b = document.createElement('button'); b.className = 'chip'; b.type = 'button'; b.textContent = name; b.onclick = () => { inp.value = s; st.sel = null; st.py = null; render(); }; el.presets.appendChild(b); }
    const rb = document.createElement('button'); rb.className = 'chip'; rb.type = 'button'; rb.textContent = 'random + repeat';
    rb.onclick = () => { inp.value = dec(IH.makeSeq(IH.rng((Math.random() * 2 ** 31) | 0), cfg).x); st.sel = null; st.py = null; render(); };
    el.presets.appendChild(rb);
    inp.value = PRESETS[0][1];
    function compute() {
      const s = clean(); if (!S.model || !s.length) return null;
      const x = enc(s), o = IH.forward(S.model, x);
      const guess = x.map((_, t) => argmax(o.probs, t * V, V)), conf = guess.map((g, t) => o.probs[t * V + g]);
      if (st.py) return { s, x, o, guess: st.py.guess, conf: st.py.conf };
      return { s, x, o, guess, conf };
    }
    function render() {
      const D = compute();
      if (!D) { el.arcs.innerHTML = ''; el.read.textContent = S.model ? 'Type some letters.' : 'Loading the model…'; mat(); return; }
      const n = D.x.length, sel = st.sel != null && st.sel < n ? st.sel : null;
      const under = D.guess.map((g, t) => ({ ch: ABC[g], color: D.conf[t] >= 0.5 ? RED : MUTED, bold: D.conf[t] >= 0.5 }));
      arcStrip(el.arcs, [...D.s], { sel, a1: sel != null ? attnRow(D.o, 0, sel) : null, a2: sel != null ? attnRow(D.o, 1, sel) : null, under, label: 'your letters with the guesses below', pick: (i) => { st.sel = i; render(); } });
      // how many copyable letters did it get?
      const c = copyRow(D.x); let ok = 0, tot = 0;
      for (let i = 2; i < n; i++) if (c[i]) { tot++; if (D.guess[i - 1] === D.x[i]) ok++; }
      let s = tot ? `Of the ${tot} letters that could be copied from earlier in your row, the model guessed <b class="red">${ok}</b> right.` : 'Nothing in your row can be copied yet: no letter pair repeats.';
      if (inp.value.toUpperCase().replace(/[^A-Z]/g, '').length > T) s += ` <span class="small">Only the first ${T} letters are read.</span>`;
      if (sel != null) { const a2 = attnRow(D.o, 1, sel), j = argmax(a2); s += `<br>After <b>${D.s[sel]}</b> (position ${sel}) it guesses <b>${ABC[D.guess[sel]]}</b> (${Math.round(D.conf[sel] * 100)}%); the layer-2 head looks at ${D.s[j]} (position ${j}, ${Math.round(a2[j] * 100)}%).`; }
      if (st.py) s += ' <b>Guesses from 🐍 Python.</b>';
      s += ` <span class="small">Model: ${modelLabel()}.</span>`;
      el.read.innerHTML = s;
      mat(); math();
    }
    inp.addEventListener('input', () => { st.py = null; render(); });
    const mat = matUpdater('yours', () => {
      const D = compute(); if (!D) return '';
      const rows = [], lab = [];
      for (let t = 0; t < D.x.length; t++) {
        const p = Array.from(D.o.probs.subarray(t * V, (t + 1) * V)), top = p.map((v, c) => [v, c]).sort((a, b) => b[0] - a[0]).slice(0, 3);
        rows.push(top.map(([v]) => v)); lab.push(`${D.s[t]}${sub(t)} → ${top.map(([, c]) => ABC[c]).join(' ')}`);
      }
      return mt('top 3 guesses (probabilities)', rows, { rows: lab, cols: ['1st', '2nd', '3rd'] });
    });
    const math = mathUpdater('yours', () => {
      const D = compute(); if (!D) return;
      const t = st.sel != null && st.sel < D.x.length ? st.sel : D.x.length - 1;
      const p = Array.from(D.o.probs.subarray(t * V, (t + 1) * V)), z = Array.from(D.o.logits.subarray(t * V, (t + 1) * V));
      const top = p.map((v, c) => [v, c]).sort((a, b) => b[0] - a[0]).slice(0, 3);
      tex($('#yours-tex'), `\\text{after } ${D.s[t]}_{${t}}: \\quad ${top.map(([v, c]) => `p[\\text{${ABC[c]}}] = \\frac{e^{${num(z[c])}}}{\\sum_c e^{z_c}} = ${v.toFixed(3)}`).join(' \\qquad ')}`);
    });
    PYHOOKS.yours = {
      inject: () => ({ W: pyW(S.model), letters: clean() }),
      apply: (ex) => {
        const D = compute(), g = ex && ex.guess, cf = ex && ex.conf;
        if (!D || typeof g !== 'string' || g.length !== D.x.length || !/^[A-Z]+$/.test(g) || !Array.isArray(cf) || cf.length !== D.x.length) return 'export {"guess": "...", "conf": [...]} needs one letter and one number per typed letter';
        st.py = { guess: enc(g), conf: cf }; render(); return 'guesses redrawn from Python ↑';
      },
    };
    onRun(() => { st.py = null; render(); });
    render();
  })();

  // ================= Demo 7: reading further helps =================
  (function icl() {
    const cv = $('#icl-cv');
    if (!cv) return;
    const el = { steps: $('#icl-steps'), stats: $('#icl-stats') };
    const probes = IH.probeSet(cfg, 48, 777), CHOICES = [0, 1000, 1300, 1500];
    const st = { step: 1000, py: null };
    for (const s of CHOICES) { const b = document.createElement('button'); b.className = 'chip'; b.type = 'button'; b.dataset.s = s; b.textContent = n0(s); b.onclick = () => { st.step = s; st.py = null; render(); }; el.steps.appendChild(b); }
    const cache = new Map();
    function curve(snap) {
      const key = snap.step + '|' + (S.modelRun && S.modelRun.seed) + (S.modelRun && S.modelRun.kind);
      if (!cache.has(key)) {
        const L = new Array(T).fill(0), m = modelOf(snap);
        for (const s of probes) { const o = IH.forward(m, s.x, { y: s.y }); for (let t = 0; t < T; t++) L[t] += o.losses[t] / probes.length; }
        cache.set(key, L);
      }
      return cache.get(key);
    }
    function curves() {
      const r = S.modelRun; if (!r) return null;
      const a = snapAt(r, st.step), b = lastSnap(r);
      const [ca, cb] = st.py || [curve(a), curve(b)];
      return { a, b, ca, cb };
    }
    const iclScore = (L) => L.slice(24).reduce((p, q) => p + q, 0) / 8 - L.slice(0, 8).reduce((p, q) => p + q, 0) / 8;
    function draw() {
      const w = widthOf(cv), h = 230, f = frame(cv, w, h, T - 1, 4, { yticks: [0, 1, 2, 3, 4], xticks: [0, 8, 16, 24, 31] });
      const { ctx, x, y } = f;
      ctx.fillStyle = MUTED; ctx.textAlign = 'right'; ctx.fillText('position in the row →', w - 12, h - 26);
      ctx.setLineDash([5, 4]); ctx.strokeStyle = MUTED; ctx.beginPath(); ctx.moveTo(x(0), y(LN26)); ctx.lineTo(x(T - 1), y(LN26)); ctx.stroke(); ctx.setLineDash([]);
      const C = curves(); if (!C) { ctx.textAlign = 'center'; ctx.fillText('loading the recorded run…', w / 2, h / 2); return; }
      const line = (L, col, lw) => { ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); L.forEach((v, t) => { const X = x(t), Y = y(Math.min(4, v)); t ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.stroke(); for (const [t, v] of L.entries()) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x(t), y(Math.min(4, v)), 2.2, 0, 7); ctx.fill(); } };
      line(C.ca, fgA(0.5), 1.8); line(C.cb, RED, 2.2);
    }
    function render() {
      for (const b of $$('#icl-steps .chip')) b.classList.toggle('on', +b.dataset.s === st.step);
      draw();
      const C = curves(); if (!C) { el.stats.textContent = ''; return; }
      el.stats.innerHTML = `<span>step ${n0(C.a.step)}: ICL score <b>${fmt(iclScore(C.ca), 2)}</b></span><span>step ${n0(C.b.step)}: ICL score <b>${fmt(iclScore(C.cb), 2)}</b></span>${st.py ? '<span>(curves from 🐍)</span>' : ''}`;
      mat(); math();
    }
    const mat = matUpdater('icl', () => {
      const C = curves(); if (!C) return '';
      return mt('loss by position', [C.ca, C.cb], { rows: [`step ${n0(C.a.step)}`, `step ${n0(C.b.step)}`], cols: C.ca.map((_, t) => t) });
    });
    const math = mathUpdater('icl', () => {
      const C = curves(); if (!C) return;
      const m = (L, a, b) => (L.slice(a, b).reduce((p, q) => p + q, 0) / (b - a)).toFixed(2);
      tex($('#icl-tex'), `\\text{step } ${C.a.step}: ${m(C.ca, 24, 32)} - ${m(C.ca, 0, 8)} = ${num(iclScore(C.ca))} \\qquad \\text{step } ${C.b.step}: ${m(C.cb, 24, 32)} - ${m(C.cb, 0, 8)} = ${num(iclScore(C.cb))}`);
    });
    PYHOOKS.icl = {
      inject: () => { const C = curves(); return { steps: [C.a.step, C.b.step], weights: [pyW(modelOf(C.a)), pyW(modelOf(C.b))], seqs: probes.map(full) }; },
      apply: (ex) => {
        const c = ex && ex.curves;
        if (!Array.isArray(c) || c.length !== 2 || !c.every((L) => Array.isArray(L) && L.length === T && L.every(Number.isFinite))) return 'export {"curves": [...]} needs two lists of 32 losses';
        st.py = c; render(); return 'both curves redrawn from Python ↑';
      },
    };
    onRun(() => { st.py = null; render(); });
    relayouts.push(draw);
    render();
  })();

  // ---------- start: load the recorded run, render the math ----------
  loadRecorded().then((run) => {
    S.recorded = run;
    if (!S.run) { S.run = run; useModelOf(run); }
    notify();
  }, (e) => {
    const s = $('#train-status'); if (s) s.textContent = `Couldn't load the recorded run (${e.message}). You can still press ▶ train it yourself.`;
  });
  const go = () => {
    if (window.renderMathInElement) window.renderMathInElement(document.body, {
      delimiters: [{ left: '$$', right: '$$', display: true }, { left: '\\(', right: '\\)', display: false }],
      ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'], throwOnError: false,
    });
    fitMathSoon();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
