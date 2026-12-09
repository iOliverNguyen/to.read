// Interference: the 2D demos and shared helpers. Depends on /lib/ia/figure.js ($, $$, fmt, tex, mathUpdater, setup,
// evtPos, RED, TEAL, FG, MUTED, PYHOOKS, reduceMotion, nfmt). Every demo registers PYHOOKS[name] = {inject, apply}.
(() => {
  const LINE = '#d8d2cc';
  const MONO = '12px JetBrains Mono, monospace';
  const pc = (p, d = 0) => (p * 100).toFixed(d) + '%';

  // ---------- complex numbers as [re, im] ----------
  const cx = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1]],
    mul: (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]],
    scale: (a, s) => [a[0] * s, a[1] * s],
    expi: t => [Math.cos(t), Math.sin(t)],
    abs2: a => a[0] * a[0] + a[1] * a[1],
    tex: (a, d = 2) => {   // a + bi for KaTeX
      const r = Math.abs(a[0]) < 5e-4 ? 0 : a[0], i = Math.abs(a[1]) < 5e-4 ? 0 : a[1];
      const n = v => (v < 0 ? '-' : '') + Math.abs(v).toFixed(d);
      if (!i) return n(r);
      if (!r) return n(i) + 'i';
      return `${n(r)} ${i < 0 ? '-' : '+'} ${Math.abs(i).toFixed(d)}i`;
    },
  };

  // canvas sized to its css width; aspect may depend on the width (taller on phones)
  function fitCanvas(cv, aspect, draw, maxH = 1e9) {
    const go = () => {
      const w = cv.clientWidth || cv.parentElement.clientWidth || 360;
      const h = Math.min(maxH, Math.round(w * (typeof aspect === 'function' ? aspect(w) : aspect)));
      setup(cv, w, h); draw();
    };
    new ResizeObserver(go).observe(cv);
    go();
  }
  function tween(ms, step, done) {
    if (reduceMotion() || document.hidden) { step(1); done && done(); return () => {}; }
    const t0 = performance.now(); let stop = false;
    const f = now => { if (stop) return; const u = Math.min(1, (now - t0) / ms); step(u < 1 ? 1 - Math.pow(1 - u, 3) : 1); if (u < 1) requestAnimationFrame(f); else done && done(); };
    requestAnimationFrame(f);
    return () => { stop = true; };
  }
  function arrow(ctx, x0, y0, x1, y1, color, width = 2, dash = null) {
    const L = Math.hypot(x1 - x0, y1 - y0);
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width;
    if (L < 1) { ctx.beginPath(); ctx.arc(x0, y0, 3.5, 0, 2 * Math.PI); ctx.fill(); return; }
    const ux = (x1 - x0) / L, uy = (y1 - y0) / L, hl = Math.min(10, L * 0.45), hw = hl * 0.5;
    ctx.setLineDash(dash || []);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1 - ux * hl * 0.8, y1 - uy * hl * 0.8); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - ux * hl - uy * hw, y1 - uy * hl + ux * hw); ctx.lineTo(x1 - ux * hl * 0.75, y1 - uy * hl * 0.75); ctx.lineTo(x1 - ux * hl + uy * hw, y1 - uy * hl - ux * hw); ctx.closePath(); ctx.fill();
  }
  // a small arrow diagram: the unit circle, the route arrows head to tail, and their sum (dashed red)
  // arrows: [{a: [re, im], color}], R: radius of length 1
  function phasors(ctx, x, y, R, arrows, { label, hidden } = {}) {
    ctx.strokeStyle = LINE; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(x, y, R, 0, 2 * Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - R - 4, y); ctx.lineTo(x + R + 4, y); ctx.moveTo(x, y - R - 4); ctx.lineTo(x, y + R + 4); ctx.stroke();
    let sum = [0, 0];
    if (!hidden) {
      let px = x, py = y;
      arrows.forEach(({ a, color }) => { const nx = px + a[0] * R, ny = py - a[1] * R; arrow(ctx, px, py, nx, ny, color, 2.4); px = nx; py = ny; sum = cx.add(sum, a); });
      if (cx.abs2(sum) > 1e-6) arrow(ctx, x, y, x + sum[0] * R, y - sum[1] * R, RED, 2, [5, 4]);
      else { ctx.beginPath(); ctx.arc(x, y, 4.5, 0, 2 * Math.PI); ctx.fillStyle = RED; ctx.fill(); }
    } else {
      ctx.font = '22px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.textAlign = 'center'; ctx.fillText('?', x, y + 8);
    }
    if (label) { ctx.font = MONO; ctx.fillStyle = FG; ctx.textAlign = 'center'; ctx.fillText(label, x, y + R + 20); }
    return sum;
  }
  window.QI = { cx, fitCanvas, tween, arrow, phasors };

  // ===================================================================================
  // Demo 1 · two coins, flipped twice
  // ===================================================================================
  (() => {
    const fig = $('#flip'); if (!fig) return;
    const cv = $('#flip-cv');
    let k = 1, counts = null, shown = null, stop = () => {};
    const coin = n => (n === 0 ? [1, 0] : [0.5, 0.5]);
    const qubit = n => (n % 2 === 0 ? [1, 0] : [Math.SQRT1_2, Math.SQRT1_2]);
    const target = () => ({ c: coin(k), q: qubit(k) });
    shown = target();
    const upTex = mathUpdater('flip', () => {
      const c = coin(k), q = qubit(k);
      tex($('#flip-tex'), `\\text{${k} flip${k === 1 ? '' : 's'}:}\\quad \\text{coin} = (${c.map(v => v.toFixed(2)).join(',\\ ')}) \\qquad \\text{qubit} = (${q.map(v => v.toFixed(3)).join(',\\ ')}) \\to P = (${q.map(v => (v * v).toFixed(2)).join(',\\ ')})`);
    });
    function panel(ctx, x0, y0, w, h, title, vals, signed, cnt) {
      ctx.font = '600 13px JetBrains Mono, monospace'; ctx.fillStyle = FG; ctx.textAlign = 'left';
      ctx.fillText(title, x0, y0 + 14);
      ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED;
      ctx.fillText(signed ? 'bars: amplitudes' : 'bars: chances', x0, y0 + 30);
      const top = y0 + 44, bot = y0 + h - 34, zero = bot, s = bot - top;
      ctx.strokeStyle = LINE; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0, zero + 0.5); ctx.lineTo(x0 + w, zero + 0.5); ctx.stroke();
      const bw = Math.min(64, w / 4);
      vals.forEach((v, i) => {
        const x = x0 + w * (i === 0 ? 0.28 : 0.72) - bw / 2, hh = Math.abs(v) * s;
        ctx.fillStyle = signed ? (v >= 0 ? RED : TEAL) : MUTED;
        ctx.globalAlpha = signed ? 0.85 : 0.6;
        ctx.fillRect(x, v >= 0 ? zero - hh : zero, bw, hh);
        ctx.globalAlpha = 1;
        ctx.font = '13px JetBrains Mono, monospace'; ctx.fillStyle = FG; ctx.textAlign = 'center';
        ctx.fillText(String(i), x + bw / 2, zero + 16);
        ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED;
        const p = signed ? v * v : v;
        ctx.fillText(cnt ? `${cnt[i]} of 1,000` : `chance ${pc(p)}`, x + bw / 2, zero + 30);
      });
    }
    function draw() {
      const ctx = cv.getContext('2d'), W = cv._w, H = cv._h;
      ctx.clearRect(0, 0, W, H);
      const stack = W < 520;
      const pw = stack ? W : W / 2 - 12, ph = stack ? H / 2 : H;
      panel(ctx, 0, 0, pw, ph, '🪙 random coin', shown.c, false, counts && counts.c);
      panel(ctx, stack ? 0 : W / 2 + 12, stack ? H / 2 : 0, pw, ph, '⚛️ quantum coin (H)', shown.q, true, counts && counts.q);
      const out = [`<span class="big">${k} flip${k === 1 ? '' : 's'}</span>`];
      if (counts) out.push(`1,000 measurements · random coin: 0 ×${counts.c[0]}, 1 ×${counts.c[1]} · quantum coin: 0 ×${counts.q[0]}, 1 ×${counts.q[1]}`);
      $('#flip-out').innerHTML = out.join('<br>');
      upTex();
    }
    const bs = $$('[data-k]', fig);
    const mark = () => bs.forEach(b => b.classList.toggle('on', +b.dataset.k === k));
    function go(n) {
      k = n; counts = null; mark(); stop();
      const from = { c: shown.c.slice(), q: shown.q.slice() }, to = target();
      stop = tween(400, u => { shown = { c: from.c.map((v, i) => v + (to.c[i] - v) * u), q: from.q.map((v, i) => v + (to.q[i] - v) * u) }; draw(); });
    }
    bs.forEach(b => b.addEventListener('click', () => go(+b.dataset.k)));
    const sample = p => { let n = 0; for (let i = 0; i < 1000; i++) if (Math.random() < p) n++; return [1000 - n, n]; };
    $('#flip-meas').onclick = () => { const t = target(); counts = { c: sample(t.c[1]), q: sample(t.q[1] ** 2) }; draw(); };
    $('#flip-reset').onclick = () => go(1);
    PYHOOKS.flip = { inject: () => ({ flips: k }) };
    mark();
    fitCanvas(cv, w => (w < 520 ? 1.05 : 0.38), draw, 520);
  })();

  // ===================================================================================
  // Demo 2 · routes add as arrows
  // ===================================================================================
  (() => {
    const fig = $('#paths'); if (!fig) return;
    const cv = $('#paths-cv'), sl = $('#paths-phi');
    const deg = () => +sl.value, phi = () => deg() * Math.PI / 180;
    const routes = () => {
      const e = cx.expi(phi());
      return { o0: [[0.5, 0], cx.scale(e, 0.5)], o1: [[0.5, 0], cx.scale(e, -0.5)] };
    };
    const upTex = mathUpdater('paths', () => {
      const r = routes(), a0 = cx.add(...r.o0), a1 = cx.add(...r.o1);
      tex($('#paths-tex'), `\\varphi = ${deg()}^\\circ:\\quad a_0 = ${cx.tex(a0)},\\ \\ P(0) = ${cx.abs2(a0).toFixed(3)} \\qquad a_1 = ${cx.tex(a1)},\\ \\ P(1) = ${cx.abs2(a1).toFixed(3)}`);
    });
    function node(ctx, x, y, label, sub) {
      ctx.beginPath(); ctx.arc(x, y, 15, 0, 2 * Math.PI); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = FG; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.font = '600 13px JetBrains Mono, monospace'; ctx.fillStyle = FG; ctx.textAlign = 'center'; ctx.fillText(label, x, y + 4.5);
      if (sub) { ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.fillText(sub, x, y + 32); }
    }
    function edge(ctx, a, b, color, label, lift = -8) {
      ctx.strokeStyle = color; ctx.lineWidth = 2;
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
      arrow(ctx, a[0] + ux * 17, a[1] + uy * 17, b[0] - ux * 17, b[1] - uy * 17, color, 1.8);
      if (label) {
        const mx = (a[0] + b[0]) / 2 + ux * 6, my = (a[1] + b[1]) / 2;
        ctx.font = '11px JetBrains Mono, monospace'; const tw = ctx.measureText(label).width;
        ctx.fillStyle = '#f8f7f5'; ctx.fillRect(mx - tw / 2 - 3, my + lift - 10, tw + 6, 14);
        ctx.fillStyle = color === RED || color === TEAL ? color : FG; ctx.textAlign = 'center'; ctx.fillText(label, mx, my + lift);
      }
    }
    function draw() {
      const ctx = cv.getContext('2d'), W = cv._w, H = cv._h;
      ctx.clearRect(0, 0, W, H);
      const stack = W < 560;
      const mw = stack ? W : W * 0.56, mh = stack ? H * 0.52 : H;
      // the route map
      const x0 = 26, x1 = mw * 0.48, x2 = mw - 40, yc = mh / 2 + 4, d = Math.min(70, mh * 0.3);
      const S = [x0, yc], M0 = [x1, yc - d], M1 = [x1, yc + d], O0 = [x2, yc - d], O1 = [x2, yc + d];
      edge(ctx, S, M0, MUTED, '1/√2'); edge(ctx, S, M1, FG, '1/√2', 18);
      edge(ctx, M0, O0, MUTED, '1/√2'); edge(ctx, M0, O1, MUTED, '', 0);
      edge(ctx, M1, O0, FG, '', 0); edge(ctx, M1, O1, TEAL, '−1/√2', 18);
      {   // the crossing edges' shared label, on a card-coloured patch so the lines don't run through it
        ctx.font = '11px JetBrains Mono, monospace'; const t = '1/√2 on each', tw = ctx.measureText(t).width, lx = (x1 + x2) / 2;
        ctx.fillStyle = '#f8f7f5'; ctx.fillRect(lx - tw / 2 - 4, yc - 7, tw + 8, 15);
        ctx.fillStyle = MUTED; ctx.textAlign = 'center'; ctx.fillText(t, lx, yc + 4);
      }
      node(ctx, S[0], S[1], '0', 'start');
      node(ctx, M0[0], M0[1], '0'); node(ctx, M1[0], M1[1], '1');
      node(ctx, O0[0], O0[1], '0', 'outcome'); node(ctx, O1[0], O1[1], '1', 'outcome');
      // the phase dial on node 1
      const p = phi(), dx = M1[0], dy = M1[1] + 34;
      ctx.strokeStyle = LINE; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(dx, dy, 11, 0, 2 * Math.PI); ctx.stroke();
      arrow(ctx, dx, dy, dx + 11 * Math.cos(p), dy - 11 * Math.sin(p), RED, 1.6);
      ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = RED; ctx.textAlign = 'left'; ctx.fillText(`phase ${deg()}°`, dx + 16, dy + 4);
      ctx.fillStyle = MUTED; ctx.textAlign = 'left'; ctx.fillText('H', (x0 + x1) / 2 - 4, 16); ctx.fillText('H', (x1 + x2) / 2 - 4, 16);
      // the arrow diagrams
      const r = routes();
      const R = stack ? Math.min(W / 5.2, 58) : Math.min((W - mw) / 5, H / 3.2);
      const py = stack ? mh + (H - mh) / 2 - 6 : H / 2 - 8;
      const px0 = stack ? W * 0.27 : mw + (W - mw) * 0.27, px1 = stack ? W * 0.73 : mw + (W - mw) * 0.75;
      const s0 = phasors(ctx, px0, py, R, [{ a: r.o0[0], color: MUTED }, { a: r.o0[1], color: FG }], { label: `outcome 0 · ${pc(cx.abs2(cx.add(...r.o0)))}` });
      const s1 = phasors(ctx, px1, py, R, [{ a: r.o1[0], color: MUTED }, { a: r.o1[1], color: FG }], { label: `outcome 1 · ${pc(cx.abs2(cx.add(...r.o1)))}` });
      $('#paths-phiv').textContent = deg() + '°';
      const p0 = cx.abs2(s0), p1 = cx.abs2(s1);
      const verdict = p1 < 1e-6 ? 'the routes to 1 cancel: always 0' : p0 < 1e-6 ? 'the routes to 0 cancel: always 1' : Math.abs(p0 - 0.5) < 0.005 ? 'no cancelling: a fair 50/50' : p0 > p1 ? 'mostly 0' : 'mostly 1';
      $('#paths-out').innerHTML = `<span class="big">P(0) = ${pc(p0)} · P(1) = ${pc(p1)}</span><br>${verdict}`;
      $$('[data-p]', fig).forEach(b => b.classList.toggle('on', +b.dataset.p === deg()));
      upTex();
    }
    sl.oninput = draw;
    let stopTw = () => {};
    $$('[data-p]', fig).forEach(b => b.addEventListener('click', () => {
      const from = deg(), to = +b.dataset.p, dd = ((to - from) % 360 + 540) % 360 - 180;   // the short way round
      stopTw(); stopTw = tween(450, u => { sl.value = ((Math.round(from + dd * u) % 360) + 360) % 360; draw(); });
    }));
    PYHOOKS.paths = {
      inject: () => ({ phi: deg() }),
      apply: ex => { const v = Math.round(+ex.phi); if (isFinite(v)) { sl.value = ((v % 360) + 360) % 360; draw(); return `phase set to ${sl.value}°`; } return 'expected export = {"phi": degrees}'; },
    };
    fitCanvas(cv, w => (w < 560 ? 1.15 : 0.42), draw, 560);
  })();

  // ===================================================================================
  // Demo 4 · same answer twice? ask once (Deutsch)
  // ===================================================================================
  (() => {
    const fig = $('#deu'); if (!fig) return;
    const cv = $('#deu-cv');
    let f = [0, 1], hidden = false, ran = false, outcome = null, flash = 0;
    const amps = () => { const s0 = f[0] ? -1 : 1, s1 = f[1] ? -1 : 1; return { o0: [[s0 / 2, 0], [s1 / 2, 0]], o1: [[s0 / 2, 0], [-s1 / 2, 0]] }; };
    const upTex = mathUpdater('deu', () => {
      if (hidden) { tex($('#deu-tex'), `\\text{hidden machine: } f(0) = {?},\\ f(1) = {?}${ran ? `\\qquad \\text{outcome } ${outcome}` : ''}`); return; }
      const a0 = (Math.pow(-1, f[0]) + Math.pow(-1, f[1])) / 2, a1 = (Math.pow(-1, f[0]) - Math.pow(-1, f[1])) / 2;
      tex($('#deu-tex'), `f(0) = ${f[0]},\\ f(1) = ${f[1]}:\\quad a_0 = \\frac{${f[0] ? '-1' : '1'} ${f[1] ? '-' : '+'} 1}{2} = ${a0},\\qquad a_1 = \\frac{${f[0] ? '-1' : '1'} ${f[1] ? '+' : '-'} 1}{2} = ${a1}`);
    });
    function draw() {
      const ctx = cv.getContext('2d'), W = cv._w, H = cv._h;
      ctx.clearRect(0, 0, W, H);
      const a = amps(), R = Math.min(W / 9, H / 3.4, 64);
      // two outcome lamps
      const lx = [W * 0.14, W * 0.36], ly = H / 2 - 10;
      [0, 1].forEach(i => {
        const on = ran && outcome === i;
        ctx.beginPath(); ctx.arc(lx[i], ly, 22, 0, 2 * Math.PI);
        ctx.fillStyle = on ? RED : '#fff'; ctx.globalAlpha = on ? 0.35 + 0.65 * Math.min(1, flash) : 1; ctx.fill(); ctx.globalAlpha = 1;
        ctx.strokeStyle = FG; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.font = '600 14px JetBrains Mono, monospace'; ctx.fillStyle = on ? '#fff' : FG; ctx.textAlign = 'center'; ctx.fillText(String(i), lx[i], ly + 5);
        ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.fillText(i ? 'different' : 'same', lx[i], ly + 42);
      });
      ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.textAlign = 'center'; ctx.fillText('outcome of one run', W * 0.25, ly - 36);
      // the route arrows
      const show = !hidden;
      phasors(ctx, W * 0.6, H / 2 - 12, R, [{ a: a.o0[0], color: MUTED }, { a: a.o0[1], color: FG }], { label: 'outcome 0', hidden: !show });
      phasors(ctx, W * 0.85, H / 2 - 12, R, [{ a: a.o1[0], color: MUTED }, { a: a.o1[1], color: FG }], { label: 'outcome 1', hidden: !show });
      const name = { '00': 'always 0', '11': 'always 1', '01': 'copy', '10': 'flip' }[f.join('')];
      const out = [];
      if (ran) out.push(`<span class="big">outcome ${outcome}: the two answers are ${outcome ? 'different' : 'the same'}</span> · one question asked`);
      out.push(hidden ? 'the machine is hidden' : `machine: <b>${name}</b> · f(0) = ${f[0]}, f(1) = ${f[1]}`);
      $('#deu-out').innerHTML = out.join('<br>');
      $$('[data-f]', fig).forEach(b => b.classList.toggle('on', !hidden && b.dataset.f === f.join('')));
      upTex();
    }
    $$('[data-f]', fig).forEach(b => b.addEventListener('click', () => { f = b.dataset.f.split('').map(Number); hidden = false; ran = false; draw(); }));
    $('#deu-hide').onclick = () => { const all = ['00', '11', '01', '10']; f = all[Math.floor(Math.random() * 4)].split('').map(Number); hidden = true; ran = false; draw(); };
    $('#deu-run').onclick = () => {
      const a = amps(), p0 = cx.abs2(cx.add(...a.o0));
      outcome = Math.random() < p0 ? 0 : 1; ran = true;
      tween(600, u => { flash = u; draw(); });
    };
    $('#deu-show').onclick = () => { hidden = false; draw(); };
    PYHOOKS.deu = { inject: () => ({}) };
    fitCanvas(cv, w => (w < 520 ? 0.62 : 0.34), draw, 300);
  })();

  // ===================================================================================
  // Demo 5 · guess the hidden machine: you (classical questions) against one photon
  // ===================================================================================
  (() => {
    const fig = $('#guess'); if (!fig) return;
    const cv = $('#guess-cv');
    const ALL = ['00', '11', '01', '10'];
    const NAME = { '00': 'always 0', '11': 'always 1', '01': 'copy', '10': 'flip' };
    let f, asked, cAns, qOut, scored, fly = 0, stopTw = () => {};
    let score = { rounds: 0, cQ: 0, cRight: 0, qQ: 0, qRight: 0 };
    const same = () => f[0] === f[1];
    // the photon fires only after you've answered, and its click counts once it has landed, so it can't give you the answer
    const done = () => cAns !== null && qOut !== null && fly >= 1;
    function newRound() {
      stopTw();
      f = ALL[Math.floor(Math.random() * 4)].split('').map(Number);
      asked = [false, false]; cAns = null; qOut = null; scored = false; fly = 0;
      draw();
    }
    function settle() {
      if (!done() || scored) return;
      scored = true;
      score.rounds++;
      score.cQ += asked.filter(Boolean).length; score.cRight += (cAns === 'same') === same() ? 1 : 0;
      score.qQ += 1; score.qRight += (qOut === 0) === same() ? 1 : 0;
    }
    const upTex = mathUpdater('guess', () => {
      const sg = v => (v ? '-1' : '+1');
      if (!done()) {
        const known = i => (asked[i] ? sg(f[i]) : '?');
        tex($('#guess-tex'), `(-1)^{f(0)} = ${known(0)},\\quad (-1)^{f(1)} = ${known(1)}`);
        return;
      }
      const s0 = f[0] ? -1 : 1, s1 = f[1] ? -1 : 1;
      tex($('#guess-tex'), `f = \\text{${NAME[f.join('')]}}:\\quad (-1)^{f(0)} = ${sg(f[0])},\\ (-1)^{f(1)} = ${sg(f[1])} \\quad\\Rightarrow\\quad a_0 = \\tfrac{${s0} ${s1 < 0 ? '-' : '+'} 1}{2} = ${(s0 + s1) / 2},\\ \\ a_1 = \\tfrac{${s0} ${s1 < 0 ? '+' : '-'} 1}{2} = ${(s0 - s1) / 2}`);
    });

    function cell(ctx, x, y, w, h, label, val, hot) {
      ctx.fillStyle = '#fff'; ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = hot ? RED : LINE; ctx.lineWidth = hot ? 1.6 : 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      ctx.font = '13px JetBrains Mono, monospace'; ctx.textAlign = 'center';
      ctx.fillStyle = MUTED; ctx.fillText(label, x + w / 2, y + h / 2 - 4);
      ctx.font = '600 16px JetBrains Mono, monospace'; ctx.fillStyle = val === '?' ? MUTED : FG;
      ctx.fillText(val, x + w / 2, y + h / 2 + 16);
    }
    function classical(ctx, x0, y0, w, h) {
      ctx.font = '600 13px JetBrains Mono, monospace'; ctx.fillStyle = FG; ctx.textAlign = 'left';
      ctx.fillText('🧮 you: ask the machine', x0, y0 + 14);
      const cw = Math.min(96, (w - 30) / 2), ch = 54, cy = y0 + 34 + Math.max(0, (h - 34 - ch - 56) / 2);
      const cx0 = x0 + w / 2 - cw - 8, cx1 = x0 + w / 2 + 8;
      cell(ctx, cx0, cy, cw, ch, 'f(0)', asked[0] || done() ? String(f[0]) : '?', asked[0]);
      cell(ctx, cx1, cy, cw, ch, 'f(1)', asked[1] || done() ? String(f[1]) : '?', asked[1]);
      const n = asked.filter(Boolean).length;
      ctx.font = '13px JetBrains Mono, monospace'; ctx.textAlign = 'center'; ctx.fillStyle = FG;
      ctx.fillText(`questions asked: ${n}`, x0 + w / 2, cy + ch + 24);
      ctx.fillStyle = MUTED; ctx.font = '12px JetBrains Mono, monospace';
      const say = cAns === null ? (n === 2 ? 'now you know: say it' : 'not answered yet')
        : `you said ${cAns}${done() ? ((cAns === 'same') === same() ? ' ✓' : ' ✗') : ''}`;
      ctx.fillText(say, x0 + w / 2, cy + ch + 44);
    }
    function quantum(ctx, x0, y0, w, h) {
      ctx.font = '600 13px JetBrains Mono, monospace'; ctx.fillStyle = FG; ctx.textAlign = 'left';
      ctx.fillText('⚛️ one photon, one question', x0, y0 + 14);
      ctx.font = '13px JetBrains Mono, monospace'; ctx.fillStyle = FG;
      ctx.fillText(`questions asked: ${qOut === null ? 0 : 1}`, x0, y0 + 34);
      // a diamond: source -> splitter -> two arms (signs) -> splitter -> D0 (right) / D1 (below)
      const top = y0 + 50, bot = y0 + h - 26, yc = (top + bot) / 2, d = Math.min((bot - top) / 2 - 6, w * 0.2);
      const sx = x0 + 10, b1 = x0 + w * 0.2, mx = b1 + d * 1.4, b2 = mx + d * 1.4;
      const P = { S: [sx, yc], B1: [b1, yc], U: [mx, yc - d], L: [mx, yc + d], B2: [b2, yc], D0: [Math.min(x0 + w - 22, b2 + d * 0.9), yc], D1: [b2, Math.min(bot - 4, yc + d * 0.9)] };
      const line = (a, b, c = MUTED, wd = 1.5) => { ctx.strokeStyle = c; ctx.lineWidth = wd; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); };
      line(P.S, P.B1); line(P.B1, P.U); line(P.B1, P.L); line(P.U, P.B2); line(P.L, P.B2); line(P.B2, P.D0); line(P.B2, P.D1);
      [P.B1, P.B2].forEach(([x, y]) => { ctx.strokeStyle = FG; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x - 9, y - 9); ctx.lineTo(x + 9, y + 9); ctx.stroke(); });
      // the machine's sign plates on the arms
      const reveal = done();
      [[P.U, 0], [P.L, 1]].forEach(([[x, y], i]) => {
        ctx.fillStyle = '#fff'; ctx.fillRect(x - 17, y - 11, 34, 22);
        ctx.strokeStyle = FG; ctx.lineWidth = 1.2; ctx.strokeRect(x - 17, y - 11, 34, 22);
        ctx.font = '600 13px JetBrains Mono, monospace'; ctx.textAlign = 'center';
        ctx.fillStyle = reveal ? (f[i] ? TEAL : RED) : MUTED;
        ctx.fillText(reveal ? (f[i] ? '−1' : '+1') : '?', x, y + 5);
        ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.textAlign = 'left';
        ctx.fillText(`arm ${i}`, x + 22, y + 4);
      });
      // the photon: half an amplitude on each arm, then one click
      if (fly > 0) {
        const lerp = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
        const dot = (p, a) => { ctx.globalAlpha = a; ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(p[0], p[1], 5, 0, 2 * Math.PI); ctx.fill(); ctx.globalAlpha = 1; };
        const u = fly * 4, k = Math.floor(u), t = u - k;
        if (fly >= 1) { /* landed: the detector lights up below */ }
        else if (k === 0) dot(lerp(P.S, P.B1, t), 1);
        else if (k === 1) { dot(lerp(P.B1, P.U, t), 0.55); dot(lerp(P.B1, P.L, t), 0.55); }
        else if (k === 2) { dot(lerp(P.U, P.B2, t), 0.55); dot(lerp(P.L, P.B2, t), 0.55); }
        else dot(lerp(P.B2, qOut === 0 ? P.D0 : P.D1, t), 1);
      }
      // detectors
      [[P.D0, 0, 'same'], [P.D1, 1, 'different']].forEach(([[x, y], i, word]) => {
        const on = qOut === i && fly >= 1;
        ctx.beginPath(); ctx.arc(x, y, 14, 0, 2 * Math.PI); ctx.fillStyle = on ? RED : '#fff'; ctx.fill();
        ctx.strokeStyle = FG; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.font = '600 11px JetBrains Mono, monospace'; ctx.fillStyle = on ? '#fff' : FG; ctx.textAlign = 'center'; ctx.fillText(`D${i}`, x, y + 4);
        ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED;
        if (i === 0) { ctx.textAlign = 'right'; ctx.fillText(word, x + 14, y - 20); }
        else ctx.fillText(word, x, y + 30);
      });
    }
    function draw() {
      const ctx = cv.getContext('2d'), W = cv._w, H = cv._h;
      ctx.clearRect(0, 0, W, H);
      const stack = W < 560;
      if (stack) { classical(ctx, 0, 0, W, H * 0.42); quantum(ctx, 0, H * 0.42 + 6, W, H * 0.58 - 6); }
      else {
        classical(ctx, 0, 0, W * 0.42, H);
        ctx.strokeStyle = LINE; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(W * 0.45 + 0.5, 8); ctx.lineTo(W * 0.45 + 0.5, H - 8); ctx.stroke();
        quantum(ctx, W * 0.48, 0, W * 0.52, H);
      }
      const out = [];
      if (done()) out.push(`<span class="big">the machine was <b>${NAME[f.join('')]}</b>: f(0) = ${f[0]}, f(1) = ${f[1]}, ${same() ? 'same answers' : 'different answers'}</span>`);
      else if (qOut !== null) out.push(`<span class="big">you said ${cAns}</span> · the photon is on its way`);
      else if (cAns !== null) out.push(`<span class="big">you said ${cAns}</span> · now fire the photon`);
      else out.push('<span class="big">a machine is hidden</span> · ask it, say same or different, then fire the photon');
      out.push(score.rounds
        ? `${score.rounds} round${score.rounds === 1 ? '' : 's'} · 🧮 you: ${score.cQ} question${score.cQ === 1 ? '' : 's'}, ${score.cRight} of ${score.rounds} right · ⚛️ photon: ${score.qQ} question${score.qQ === 1 ? '' : 's'}, ${score.qRight} of ${score.rounds} right`
        : 'score: no rounds finished yet');
      $('#guess-out').innerHTML = out.join('<br>');
      $('#guess-a0').disabled = asked[0] || cAns !== null; $('#guess-a1').disabled = asked[1] || cAns !== null;
      $('#guess-same').disabled = $('#guess-diff').disabled = cAns !== null;
      $('#guess-fire').disabled = qOut !== null || cAns === null;
      upTex();
    }
    const ask = i => { asked[i] = true; draw(); };
    const say = a => { cAns = a; settle(); draw(); };
    $('#guess-a0').onclick = () => ask(0);
    $('#guess-a1').onclick = () => ask(1);
    $('#guess-same').onclick = () => say('same');
    $('#guess-diff').onclick = () => say('different');
    $('#guess-fire').onclick = () => {
      const s0 = f[0] ? -1 : 1, s1 = f[1] ? -1 : 1, p0 = ((s0 + s1) / 2) ** 2;
      qOut = Math.random() < p0 ? 0 : 1;
      stopTw(); stopTw = tween(1100, u => { fly = u; draw(); }, () => { fly = 1; settle(); draw(); });
    };
    $('#guess-new').onclick = newRound;
    $('#guess-reset').onclick = () => { score = { rounds: 0, cQ: 0, cRight: 0, qQ: 0, qRight: 0 }; newRound(); };
    PYHOOKS.guess = { inject: () => ({}) };
    f = ALL[Math.floor(Math.random() * 4)].split('').map(Number); asked = [false, false]; cAns = null; qOut = null; scored = false;
    fitCanvas(cv, w => (w < 560 ? 1.2 : 0.4), draw, 560);
  })();

  // typeset the page's static math (prose, captions, drawers, cheat sheet) once, after the scripts have run
  document.addEventListener('DOMContentLoaded', () => {
    if (window.renderMathInElement) window.renderMathInElement(document.body, {
      delimiters: [{ left: '$$', right: '$$', display: true }, { left: '\\(', right: '\\)', display: false }],
      ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'], throwOnError: false,
    });
    if (typeof fitMathSoon === 'function') fitMathSoon();
  });
})();
