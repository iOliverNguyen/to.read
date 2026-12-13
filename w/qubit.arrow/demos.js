// A qubit is an arrow: the circle demos (drag, measure, gates). Depends on /lib/ia/figure.js
// ($, $$, fmt, tex, mathUpdater, setup, evtPos, RED, TEAL, FG, MUTED, PYHOOKS, reduceMotion, nfmt).
(() => {
  const LINE = '#d8d2cc';
  const D2R = Math.PI / 180;
  const pct = (p, d = 0) => (p * 100).toFixed(d) + '%';
  const texn = (v, d = 3) => fmt(v, d).replace('−', '-');
  const norm360 = a => ((a % 360) + 360) % 360;

  function tween(ms, step, done) {
    if (reduceMotion()) { step(1); done && done(); return () => {}; }
    const t0 = performance.now(); let stop = false;
    const f = now => { if (stop) return; const u = Math.min(1, (now - t0) / ms); step(u < 1 ? 1 - Math.pow(1 - u, 3) : 1); if (u < 1) requestAnimationFrame(f); else done && done(); };
    requestAnimationFrame(f);
    return () => { stop = true; };
  }
  // canvas sized to its css width; aspect may depend on the width (taller on phones)
  function fitCanvas(cv, aspect, draw, maxH = 1e9) {
    const go = () => { const w = cv.clientWidth || cv.parentElement.clientWidth || 360; const h = Math.min(maxH, Math.round(w * (typeof aspect === 'function' ? aspect(w) : aspect))); setup(cv, w, h); draw(); };
    new ResizeObserver(() => go()).observe(cv);
    go();
  }
  window.QA = { tween, fitCanvas, pct, texn };   // shared with bloch.js

  // -------- the arrow on its circle --------
  // ang in degrees; o.mirror: angle of a dashed mirror line; o.full: label the negative half-axes too
  function geo(cv) { const W = cv._w, H = cv._h; return { cx: W / 2, cy: H / 2, R: Math.min(W, H) * 0.36 }; }
  function drawCircle(cv, ang, o = {}) {
    const ctx = cv.getContext('2d'), W = cv._w, H = cv._h, { cx, cy, R } = geo(cv);
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = LINE; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI); ctx.stroke();
    ctx.strokeStyle = MUTED; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(cx - R - 14, cy); ctx.lineTo(cx + R + 14, cy); ctx.moveTo(cx, cy + R + 14); ctx.lineTo(cx, cy - R - 14); ctx.stroke();
    ctx.font = '13px JetBrains Mono, monospace'; ctx.fillStyle = FG;
    ctx.textAlign = 'left'; ctx.fillText('|0⟩', cx + R + 4, cy - 6);
    ctx.textAlign = 'center'; ctx.fillText('|1⟩', cx + 18, cy - R - 6);
    if (o.full) { ctx.fillStyle = MUTED; ctx.textAlign = 'right'; ctx.fillText('−|0⟩', cx - R - 4, cy - 6); ctx.textAlign = 'center'; ctx.fillText('−|1⟩', cx + 22, cy + R + 16); }
    if (o.mirror != null) {
      const m = o.mirror * D2R, L = R + 22;
      ctx.setLineDash([6, 4]); ctx.strokeStyle = FG; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(cx - L * Math.cos(m), cy + L * Math.sin(m)); ctx.lineTo(cx + L * Math.cos(m), cy - L * Math.sin(m)); ctx.stroke(); ctx.setLineDash([]);
      ctx.font = '12px JetBrains Mono, monospace'; ctx.fillStyle = FG; ctx.textAlign = 'left';
      ctx.fillText(o.mirrorLabel || 'mirror', Math.min(W - 70, cx + L * Math.cos(m) + 4), Math.max(14, cy - L * Math.sin(m) - 4));
    }
    const a = ang * D2R, a0 = Math.cos(a), a1 = Math.sin(a), tx = cx + R * a0, ty = cy - R * a1;
    // shadows: dashed drop lines, then thick segments on the axes (red positive, teal negative)
    ctx.setLineDash([4, 3]); ctx.strokeStyle = FG; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx, cy); ctx.moveTo(tx, ty); ctx.lineTo(cx, ty); ctx.stroke(); ctx.setLineDash([]);
    ctx.lineWidth = 6; ctx.globalAlpha = 0.5;
    ctx.strokeStyle = a0 >= 0 ? RED : TEAL; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(tx, cy); ctx.stroke();
    ctx.strokeStyle = a1 >= 0 ? RED : TEAL; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx, ty); ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.font = '12px JetBrains Mono, monospace'; ctx.fillStyle = FG;
    if (Math.abs(a0) > 0.12) { ctx.textAlign = 'center'; ctx.fillText('a₀', (cx + tx) / 2, cy + (a1 >= 0 ? 18 : -10)); }
    if (Math.abs(a1) > 0.12) { ctx.textAlign = a0 >= 0 ? 'right' : 'left'; ctx.fillText('a₁', cx + (a0 >= 0 ? -8 : 8), (cy + ty) / 2 + 4); }
    // the arrow
    const ux = Math.cos(a), uy = -Math.sin(a);
    ctx.strokeStyle = RED; ctx.fillStyle = RED; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(tx - ux * 9, ty - uy * 9); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx - ux * 13 - uy * 6, ty - uy * 13 + ux * 6); ctx.lineTo(tx - ux * 13 + uy * 6, ty - uy * 13 - ux * 6); ctx.closePath(); ctx.fill();
    if (o.handle) { ctx.beginPath(); ctx.arc(tx, ty, 9, 0, 2 * Math.PI); ctx.globalAlpha = 0.15; ctx.fill(); ctx.globalAlpha = 1; }
    if (o.note) { ctx.font = '12px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.textAlign = 'left'; ctx.fillText(o.note, 8, H - 8); }
  }
  // drag the arrow (or turn it with the arrow keys); onSet(angle in degrees)
  function dragArrow(cv, get, onSet) {
    let on = false;
    const set = e => { const [x, y] = evtPos(cv, e), { cx, cy } = geo(cv); onSet(Math.round(norm360(Math.atan2(cy - y, x - cx) / D2R))); };
    cv.addEventListener('pointerdown', e => { on = true; cv.setPointerCapture(e.pointerId); set(e); });
    cv.addEventListener('pointermove', e => { if (on) set(e); });
    const end = () => { on = false; };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    cv.tabIndex = 0;
    cv.addEventListener('keydown', e => {
      const d = { ArrowLeft: 1, ArrowUp: 1, ArrowRight: -1, ArrowDown: -1 }[e.key];
      if (!d) return;
      e.preventDefault(); onSet(norm360(get() + d * (e.shiftKey ? 15 : 1)));
    });
  }
  const chipsOn = (btns, attr, v) => btns.forEach(b => b.classList.toggle('on', b.dataset[attr] === String(v)));

  // ===================================================================================
  // Demo 1 · drag the arrow
  // ===================================================================================
  (() => {
    const fig = $('#arrow'); if (!fig) return;
    const cv = $('#arrow-cv'), chips = $$('[data-a]', fig);
    let ang = 30;
    const upTex = mathUpdater('arrow', () => {
      const a0 = Math.cos(ang * D2R), a1 = Math.sin(ang * D2R);
      tex($('#arrow-tex'), `\\varphi = ${ang}^\\circ:\\quad a_0 = ${texn(a0)},\\ a_1 = ${texn(a1)},\\quad P(0) = ${(a0 * a0).toFixed(3)},\\ P(1) = ${(a1 * a1).toFixed(3)}`);
    });
    function draw() {
      drawCircle(cv, ang, { handle: true, full: true, note: 'drag the arrow' });
      const a0 = Math.cos(ang * D2R), a1 = Math.sin(ang * D2R);
      $('#arrow-out').innerHTML = `<span class="big">φ = ${ang}°</span><br>amplitudes: a₀ = ${fmt(a0, 3)}, a₁ = ${fmt(a1, 3)}<br>`
        + `chance of 0: <b>${pct(a0 * a0)}</b><div class="meter"><div style="width:${a0 * a0 * 100}%"></div></div>`
        + `chance of 1: <b>${(100 - +pct(a0 * a0).slice(0, -1)) + '%'}</b><div class="meter"><div style="width:${a1 * a1 * 100}%"></div></div>`;
      chipsOn(chips, 'a', ang);
      upTex();
    }
    const set = a => { ang = a; draw(); };
    dragArrow(cv, () => ang, set);
    chips.forEach(b => b.addEventListener('click', () => set(+b.dataset.a)));
    PYHOOKS.arrow = {
      inject: () => ({ phi: ang }),
      apply: ex => { const v = +ex.phi; if (isFinite(v)) { set(Math.round(norm360(v))); return `arrow set to ${ang}°`; } return 'expected export = {"phi": an angle in degrees}'; },
    };
    fitCanvas(cv, 1, draw, 360);
  })();

  // ===================================================================================
  // Demo 2 · a thousand photons (signature)
  // ===================================================================================
  (() => {
    const fig = $('#meas'); if (!fig) return;
    const cv = $('#meas-cv'), ch = $('#meas-chart');
    const MAX = 20000;
    let ang = 30, shown = 30, collapsed = null, n0 = 0, n1 = 0, hist = [], stopAnim = () => {}, batch = null, last = null;
    const p0 = () => Math.cos(ang * D2R) ** 2;
    const upTex = mathUpdater('meas', () => {
      const p = p0(), n = n0 + n1;
      tex($('#meas-tex'), n
        ? `p = \\cos^2 ${ang}^\\circ = ${p.toFixed(3)},\\quad n = ${n},\\quad \\hat p = ${(n0 / n).toFixed(3)},\\quad \\sigma = ${Math.sqrt(p * (1 - p) / n).toFixed(4)}`
        : `p = \\cos^2 ${ang}^\\circ = ${p.toFixed(3)},\\quad \\text{no shots yet}`);
    });
    function drawChart() {
      const ctx = ch.getContext('2d'), W = ch._w, H = ch._h;
      ctx.clearRect(0, 0, W, H);
      const stack = W < 520, n = n0 + n1, p = p0();
      // panel boxes
      const hb = stack ? { x: 10, y: 10, w: W - 20, h: H * 0.36 } : { x: 10, y: 10, w: W * 0.28, h: H - 20 };
      const cb = stack ? { x: 10, y: H * 0.36 + 24, w: W - 20, h: H * 0.64 - 34 } : { x: W * 0.28 + 30, y: 10, w: W * 0.72 - 40, h: H - 20 };
      // histogram: two bars, with dashed ticks at the true chances
      ctx.font = '12px JetBrains Mono, monospace'; ctx.textAlign = 'center';
      const bh = hb.h - 34, bw = Math.min(70, hb.w / 3), xs = [hb.x + hb.w * 0.3, hb.x + hb.w * 0.72], base = hb.y + 14 + bh;
      [[n0, p, '0'], [n1, 1 - p, '1']].forEach(([c, q, lab], i) => {
        const f = n ? c / n : 0, h = f * bh;
        ctx.fillStyle = FG; ctx.globalAlpha = 0.72; ctx.fillRect(xs[i] - bw / 2, base - h, bw, h); ctx.globalAlpha = 1;
        ctx.setLineDash([4, 3]); ctx.strokeStyle = RED; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(xs[i] - bw / 2 - 6, base - q * bh); ctx.lineTo(xs[i] + bw / 2 + 6, base - q * bh); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = FG; ctx.fillText(lab, xs[i], base + 15);
        ctx.fillStyle = MUTED; ctx.fillText(nfmt(c), xs[i], Math.max(hb.y + 10, base - h - 5));
      });
      ctx.strokeStyle = LINE; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(hb.x, base + 0.5); ctx.lineTo(hb.x + hb.w, base + 0.5); ctx.stroke();
      // convergence: fraction of 0s after each shot, log scale in n
      const L = 34, top = cb.y + 14, bot = cb.y + cb.h - 18, left = cb.x + L, right = cb.x + cb.w - 6;
      const maxN = Math.max(1000, n), lx = Math.log10(maxN);
      const X = k => left + Math.log10(k) / lx * (right - left), Y = f => bot - f * (bot - top);
      ctx.strokeStyle = LINE; ctx.beginPath(); ctx.moveTo(left, Y(0)); ctx.lineTo(right, Y(0)); ctx.moveTo(left, Y(1)); ctx.lineTo(right, Y(1)); ctx.moveTo(left, top); ctx.lineTo(left, bot); ctx.stroke();
      ctx.fillStyle = MUTED; ctx.font = '11px JetBrains Mono, monospace'; ctx.textAlign = 'right';
      ctx.fillText('100%', left - 4, Y(1) + 4); ctx.fillText('0', left - 4, Y(0) + 4);
      ctx.textAlign = 'center';
      for (let k = 1; k <= maxN; k *= 10) ctx.fillText(nfmt(k), Math.min(right - 12, X(k)), bot + 14);
      ctx.textAlign = 'left'; ctx.fillText('fraction of 0s after n shots', left + 4, cb.y + 8);
      ctx.setLineDash([5, 4]); ctx.strokeStyle = RED; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(left, Y(p)); ctx.lineTo(right, Y(p)); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = RED; ctx.textAlign = 'right'; ctx.fillText('cos²φ', right, Y(p) + (p > 0.85 ? 14 : -5));
      if (hist.length) {
        ctx.strokeStyle = FG; ctx.lineWidth = 1.4; ctx.beginPath();
        const step = Math.max(1, Math.floor(hist.length / 1500));
        for (let k = 1; k <= hist.length; k += (k < 200 ? 1 : step)) { const x = X(k), y = Y(hist[k - 1]); k === 1 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
        ctx.lineTo(X(hist.length), Y(hist[hist.length - 1]));
        ctx.stroke();
        ctx.beginPath(); ctx.arc(X(hist.length), Y(hist[hist.length - 1]), 3.5, 0, 2 * Math.PI); ctx.fillStyle = FG; ctx.fill();
      }
    }
    function draw() {
      drawCircle(cv, shown, { handle: collapsed == null, full: true, note: collapsed == null ? 'drag to prepare a new angle' : 'collapsed: measuring again changes nothing' });
      drawChart();
      const n = n0 + n1, p = p0();
      const lines = [];
      if (last) lines.push(`<span class="big">${last}</span>`);
      lines.push(`prepared at φ = ${ang}° · true chance of 0: ${pct(p)}`);
      if (n) lines.push(`${nfmt(n)} fresh shots: 0 came out ${pct(n0 / n, 1)} of the time`);
      $('#meas-out').innerHTML = lines.join('<br>');
      $('#meas-1000').disabled = $('#meas-10').disabled = n >= MAX;
      upTex();
    }
    const clearStats = () => { n0 = 0; n1 = 0; hist = []; };
    const shot = () => { if (Math.random() < p0()) n0++; else n1++; hist.push(n0 / (n0 + n1)); };
    function stopBatch() { if (batch) { cancelAnimationFrame(batch); batch = null; } }
    function runBatch(k) {
      stopBatch(); stopAnim(); collapsed = null; shown = ang; last = null;
      k = Math.min(k, MAX - (n0 + n1));
      if (reduceMotion() || k <= 10) { for (let i = 0; i < k; i++) shot(); last = `${k} fresh shot${k === 1 ? '' : 's'}`; draw(); return; }
      let left = k; const per = Math.max(1, Math.ceil(k / 70));
      const f = () => { for (let i = 0; i < per && left > 0; i++, left--) shot(); last = `measuring ${nfmt(k)} fresh photons…`; draw(); if (left > 0) batch = requestAnimationFrame(f); else { batch = null; last = `${nfmt(k)} fresh photons measured`; draw(); } };
      batch = requestAnimationFrame(f);
    }
    dragArrow(cv, () => ang, a => { stopBatch(); stopAnim(); ang = a; shown = a; collapsed = null; last = null; clearStats(); draw(); });
    $('#meas-one').onclick = () => {
      stopBatch();
      if (collapsed != null) { last = `measured again: ${collapsed} (the arrow already points there)`; draw(); return; }
      const out = Math.random() < p0() ? 0 : 1, from = shown, to = out ? 90 : 0;
      // snap along the shorter way round
      let d = to - norm360(from); if (d > 180) d -= 360; if (d < -180) d += 360;
      const start = norm360(from);
      collapsed = out; last = `measured: <b>${out}</b> · the arrow snaps to |${out}⟩`;
      stopAnim(); stopAnim = tween(420, u => { shown = start + d * u; draw(); }, () => { shown = to; draw(); });
    };
    $('#meas-again').onclick = () => { stopAnim(); collapsed = null; shown = ang; last = 'prepared again at the same angle'; draw(); };
    $('#meas-10').onclick = () => runBatch(10);
    $('#meas-1000').onclick = () => runBatch(1000);
    $('#meas-clear').onclick = () => { stopBatch(); clearStats(); last = null; draw(); };
    PYHOOKS.meas = { inject: () => ({ phi: ang }) };
    fitCanvas(cv, 1, draw, 360);
    fitCanvas(ch, w => (w < 520 ? 0.95 : 0.36), draw, 360);
  })();

  // ===================================================================================
  // Demo 3 · mirrors and turns
  // ===================================================================================
  (() => {
    const fig = $('#gates'); if (!fig) return;
    const cv = $('#gates-cv');
    const MIRROR = { X: 45, Z: 0, H: 22.5 };
    let ang = 0, shown = 0, mirror = null, label = null, history = [], stopAnim = () => {};
    const NAMES = { 0: '|0⟩', 90: '|1⟩', 180: '−|0⟩', 270: '−|1⟩', 45: '|+⟩', 315: '|−⟩', 135: '−|−⟩', 225: '−|+⟩' };
    const upTex = mathUpdater('gates', () => {
      const a0 = Math.cos(ang * D2R), a1 = Math.sin(ang * D2R);
      tex($('#gates-tex'), `${history.length ? history.join('\\to ') + ':\\quad' : ''} (a_0, a_1) = (${texn(a0)},\\ ${texn(a1)}),\\quad P(0) = ${(a0 * a0).toFixed(3)}`);
    });
    function draw() {
      drawCircle(cv, shown, { mirror, mirrorLabel: label, full: true });
      const a0 = Math.cos(ang * D2R), a1 = Math.sin(ang * D2R), k = Math.round(norm360(ang) * 2) / 2;
      const name = NAMES[k] ? ` = ${NAMES[k]}` : '';
      $('#gates-out').innerHTML = `<span class="big">${Math.round(norm360(ang) * 10) / 10}°${name}</span><br>a₀ = ${fmt(a0, 3)}, a₁ = ${fmt(a1, 3)} · chance of 0: ${pct(a0 * a0)}<br>gates: ${history.length ? history.slice(-14).join(' → ') : '(none yet)'}`;
      upTex();
    }
    function animateTo(to, viaMirror) {
      stopAnim();
      const from = shown;
      if (viaMirror) {
        // a mirror: slide the tip straight across the mirror line (shortest path), then renormalize
        const f = [Math.cos(from * D2R), Math.sin(from * D2R)], t = [Math.cos(to * D2R), Math.sin(to * D2R)];
        stopAnim = tween(460, u => { const x = f[0] + (t[0] - f[0]) * u, y = f[1] + (t[1] - f[1]) * u; shown = Math.hypot(x, y) > 1e-6 ? Math.atan2(y, x) / D2R : shown; draw(); }, () => { shown = to; draw(); });
      } else stopAnim = tween(300, u => { shown = from + (to - from) * u; draw(); }, () => { shown = to; draw(); });
    }
    const gate = g => { history.push(g); mirror = MIRROR[g]; label = g + ' mirror'; ang = norm360(2 * MIRROR[g] - ang); animateTo(ang, true); };
    // animate from wherever the arrow is drawn now (maybe mid-animation) to the true angle, the short way round
    const turn = d => { history.push(d > 0 ? '+15' : '-15'); mirror = null; label = null; ang = norm360(ang + d); animateTo(shown + (((ang - shown) % 360) + 540) % 360 - 180, false); };
    $('#g-x').onclick = () => gate('X');
    $('#g-z').onclick = () => gate('Z');
    $('#g-h').onclick = () => gate('H');
    $('#g-l').onclick = () => turn(15);
    $('#g-r').onclick = () => turn(-15);
    $('#g-reset').onclick = () => { stopAnim(); ang = 0; shown = 0; mirror = null; label = null; history = []; draw(); };
    PYHOOKS.gates = { inject: () => ({ history: history.slice() }) };
    fitCanvas(cv, 1, draw, 360);
  })();

  // ===================================================================================
  // Demo 4 · two boxes, one hidden sign (|+⟩ vs |−⟩ through a turnable filter)
  // ===================================================================================
  (() => {
    const fig = $('#hidden'); if (!fig) return;
    const cv = $('#hidden-cv'), sl = $('#hid-b'), chips = $$('[data-hb]', fig);
    // aPlus: does box A hold |+⟩ (45°)? the other box holds |−⟩ (−45°)
    // best: the largest |sin 2β| of any filter angle measured at since these boxes were shuffled
    let beta = 0, aPlus = Math.random() < 0.5, guessed = null, grow = 0, best = -1, stopAnim = () => {};
    const fresh = () => ({ A: [0, 0], B: [0, 0] });   // [passed, blocked]
    let cnt = fresh();
    const angOf = box => ((box === 'A') === aPlus ? 45 : -45);
    const pPass = box => Math.cos((angOf(box) - beta) * D2R) ** 2;
    const upTex = mathUpdater('hidden', () => {
      const s = Math.sin(2 * beta * D2R);
      tex($('#hidden-tex'), `\\beta = ${beta}^\\circ:\\quad \\sin 2\\beta = ${texn(s)},\\quad P_+(\\text{pass}) = ${((1 + s) / 2).toFixed(3)},\\quad P_-(\\text{pass}) = ${((1 - s) / 2).toFixed(3)}`);
    });
    function arrow(ctx, cx, cy, L, deg, color, label) {
      const a = deg * D2R, ux = Math.cos(a), uy = -Math.sin(a), tx = cx + L * ux, ty = cy + L * uy;
      ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(tx - ux * 9, ty - uy * 9); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx - ux * 13 - uy * 6, ty - uy * 13 + ux * 6); ctx.lineTo(tx - ux * 13 + uy * 6, ty - uy * 13 - ux * 6); ctx.closePath(); ctx.fill();
      if (label) { ctx.font = 'bold 13px JetBrains Mono, monospace'; ctx.textAlign = 'center'; ctx.fillText(label, tx + ux * 14, ty + uy * 14 + 4); }
    }
    function drawCv() {
      const ctx = cv.getContext('2d'), W = cv._w, H = cv._h, { cx, cy, R } = geo(cv);
      ctx.clearRect(0, 0, W, H);
      ctx.strokeStyle = LINE; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI); ctx.stroke();
      ctx.strokeStyle = MUTED; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(cx - R - 14, cy); ctx.lineTo(cx + R + 14, cy); ctx.moveTo(cx, cy + R + 14); ctx.lineTo(cx, cy - R - 14); ctx.stroke();
      ctx.font = '13px JetBrains Mono, monospace'; ctx.fillStyle = FG;
      ctx.textAlign = 'left'; ctx.fillText('|0⟩', cx + R + 4, cy - 6);
      ctx.textAlign = 'center'; ctx.fillText('|1⟩', cx + 18, cy - R - 6);
      // the filter: a thick bar along the pass direction, a dashed line along the blocked one
      const b = beta * D2R, L = R + 10, ux = Math.cos(b), uy = -Math.sin(b);
      ctx.setLineDash([5, 4]); ctx.strokeStyle = MUTED; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(cx + uy * L, cy - ux * L); ctx.lineTo(cx - uy * L, cy + ux * L); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = FG; ctx.globalAlpha = 0.28; ctx.lineWidth = 12; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx - ux * L, cy - uy * L); ctx.lineTo(cx + ux * L, cy + uy * L); ctx.stroke();
      ctx.globalAlpha = 1; ctx.lineCap = 'butt';
      ctx.font = '12px JetBrains Mono, monospace'; ctx.fillStyle = FG; ctx.textAlign = 'center';
      // at the bar's far end: the near end is where |0⟩ and the arrow labels sit
      const lx = Math.max(24, Math.min(W - 24, cx - ux * (L + 22))), ly = Math.max(14, Math.min(H - 22, cy - uy * (L + 22) + 4));
      ctx.fillText('pass', lx, ly);
      // the arrows appear only after a guess
      if (guessed != null && grow > 0) {
        // coloured by state (|+⟩ red, |−⟩ teal), labelled by box
        for (const box of ['A', 'B']) arrow(ctx, cx, cy, R * grow, angOf(box), angOf(box) > 0 ? RED : TEAL, grow > 0.9 ? box : null);
      } else {
        ctx.fillStyle = MUTED; ctx.font = '22px JetBrains Mono, monospace'; ctx.textAlign = 'center';
        ctx.fillText('?', cx - R * 0.45, cy - R * 0.45 + 8);
      }
      ctx.font = '12px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.textAlign = 'left';
      ctx.fillText(guessed == null ? 'drag to turn the filter' : 'red: |+⟩ · teal: |−⟩', 8, H - 8);
    }
    function draw() {
      drawCv();
      sl.value = beta; $('#hid-bv').textContent = beta + '°';
      chipsOn(chips, 'hb', beta);
      const rate = box => { const [ps, bl] = cnt[box]; return ps + bl ? ps / (ps + bl) : 0; };
      const row = box => {
        const [ps, bl] = cnt[box], n = ps + bl, f = rate(box);
        return `box ${box}: ${n ? `${nfmt(n)} photons, <b>${pct(f)}</b> passed` : 'not measured yet'}<div class="meter"><div style="width:${f * 100}%"></div></div>`;
      };
      let hint = '';
      if (cnt.A[0] + cnt.A[1]) {
        const d = Math.abs(rate('A') - rate('B'));
        hint = `<span class="small">${d < 0.15 ? 'about the same: at this angle the boxes look like twins' : d > 0.6 ? 'now they look nothing alike' : 'starting to differ'}</span>`;
      }
      const name = { 0: ' (H/V)', 45: ' (diagonal)', 90: ' (V/H)', 135: ' (antidiagonal)' }[beta] || '';
      $('#hidden-out').innerHTML = `<span class="big">filter at ${beta}°${name}</span><br>${row('A')}${row('B')}${hint}`;
      upTex();
    }
    // the filter is a line, so 0° to 179° covers every setting; a new angle starts a new count
    const setBeta = b => { b = ((Math.round(b) % 180) + 180) % 180; if (b === beta) return; beta = b; cnt = fresh(); draw(); };
    const measure = () => {
      for (const box of ['A', 'B']) { const p = pPass(box); for (let i = 0; i < 100; i++) cnt[box][Math.random() < p ? 0 : 1]++; }
      best = Math.max(best, Math.abs(Math.sin(2 * beta * D2R)));
      draw();
    };
    const guess = aIsPlus => {
      if (guessed != null) return;
      guessed = aIsPlus; guessBtns(true);
      const how = best < 0 ? ' You guessed before measuring any photons, so that was luck either way.'
        : best < 0.25 ? ' The filter angles you measured at couldn\'t tell the boxes apart, so that was a coin toss.' : '';
      $('#hidden-verdict').innerHTML = `<b>${aIsPlus === aPlus ? 'Right.' : 'Not this time.'}</b> Box A holds ${aPlus ? '|+⟩ (45°)' : '|−⟩ (−45°)'}, box B holds ${aPlus ? '|−⟩ (−45°)' : '|+⟩ (45°)'}.${how}`;
      stopAnim(); stopAnim = tween(500, u => { grow = u; drawCv(); }, () => { grow = 1; drawCv(); });
    };
    // one guess per pair of boxes: the guess buttons wait for new boxes after the reveal
    const guessBtns = off => { $('#hid-ga').disabled = off; $('#hid-gb').disabled = off; };
    $('#hid-ga').onclick = () => guess(true);
    $('#hid-gb').onclick = () => guess(false);
    $('#hid-new').onclick = () => { stopAnim(); aPlus = Math.random() < 0.5; guessed = null; grow = 0; best = -1; cnt = fresh(); guessBtns(false); $('#hidden-verdict').textContent = 'New boxes, freshly shuffled.'; draw(); };
    $('#hid-100').onclick = measure;
    $('#hid-clear').onclick = () => { cnt = fresh(); draw(); };
    sl.addEventListener('input', () => setBeta(+sl.value));
    chips.forEach(c => c.addEventListener('click', () => setBeta(+c.dataset.hb)));
    dragArrow(cv, () => beta, a => setBeta(a));
    PYHOOKS.hidden = { inject: () => ({ beta }) };
    fitCanvas(cv, 1, draw, 360);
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
