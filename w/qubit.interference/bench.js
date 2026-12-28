// Interference: Demo 3, a Mach-Zehnder interferometer on a 3D optics table. Plain canvas 2D with a small orbit
// camera (project, sort back to front, paint). Depends on figure.js and demos.js (window.QI).
(() => {
  const fig = $('#bench'); if (!fig) return;
  const { cx, fitCanvas, tween, arrow, phasors } = window.QI;
  const cv = $('#bench-cv'), sl = $('#bench-phi'), blk = $('#bench-block');
  const LINE = '#d8d2cc';
  const pc = (p, d = 0) => (p * 100).toFixed(d) + '%';

  // ---------- camera ----------
  const view = { yaw: -0.55, pitch: 0.78, D: 14, k: 60, ox: 0, oy: 0 };
  const CENTER = [0.2, 0, 0.55];
  function camera() {
    const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
    return ([x, y, z]) => {
      x -= CENTER[0]; y -= CENTER[1]; z -= CENTER[2];
      const x1 = x * cy - z * sy, z1 = x * sy + z * cy;
      const y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
      const f = view.D / (view.D - z2);
      return [view.ox + x1 * view.k * f, view.oy - y2 * view.k * f, z2];
    };
  }
  (() => {   // orbit: drag or arrow keys
    let last = null;
    cv.addEventListener('pointerdown', e => { last = [e.clientX, e.clientY]; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', e => {
      if (!last) return;
      view.yaw += (e.clientX - last[0]) * 0.01;
      view.pitch = Math.max(0.15, Math.min(1.5, view.pitch + (e.clientY - last[1]) * 0.01));
      last = [e.clientX, e.clientY]; draw();
    });
    const end = () => { last = null; };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    cv.tabIndex = 0;
    cv.addEventListener('keydown', e => {
      const d = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.08], ArrowDown: [0, 0.08] }[e.key];
      if (!d) return;
      e.preventDefault(); view.yaw += d[0]; view.pitch = Math.max(0.15, Math.min(1.5, view.pitch + d[1])); draw();
    });
  })();
  const poly = (ctx, pts) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };

  // ---------- the bench layout (x, z on the table; beams at height BY) ----------
  const BY = 0.28;
  const SRC = [-2.4, -1], BS1 = [-1, -1], MA = [1, -1], MB = [-1, 1], BS2 = [1, 1], D0 = [2.4, 1], D1 = [1, 2.4];
  const PH = [-1, 0], BLK = [-1, 0.55];
  const P3 = ([x, z], y = BY) => [x, y, z];
  const lerp2 = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];

  // ---------- physics ----------
  const phi = () => +sl.value * Math.PI / 180;
  function amps() {
    const a0 = [Math.SQRT1_2, 0], a1 = blk.checked ? [0, 0] : cx.scale(cx.expi(phi()), Math.SQRT1_2);
    const d0 = [cx.scale(a0, Math.SQRT1_2), cx.scale(a1, Math.SQRT1_2)], d1 = [cx.scale(a0, Math.SQRT1_2), cx.scale(a1, -Math.SQRT1_2)];
    const p0 = cx.abs2(cx.add(...d0)), p1 = cx.abs2(cx.add(...d1));
    return { d0, d1, p0, p1, lost: Math.max(0, 1 - p0 - p1) };
  }
  let counts = { d0: 0, d1: 0, lost: 0 }, pulses = [], streaming = null, raf = null, flash = { d0: -1e9, d1: -1e9, blk: -1e9 };
  const pick = () => { const a = amps(), u = Math.random(); return u < a.p0 ? 'd0' : u < a.p0 + a.p1 ? 'd1' : 'lost'; };

  // a pulse runs: source -> BS1 (1.4), both arms (4), BS2 -> detector (1.4)
  const T_IN = 1.4, T_ARM = 4, T_OUT = 1.4, T_ALL = T_IN + T_ARM + T_OUT, MS = 1300;
  function armPos(arm, s) {   // s in [0, 4] along an arm
    const [a, m] = arm === 0 ? [BS1, MA] : [BS1, MB];
    return s < 2 ? lerp2(a, m, s / 2) : lerp2(m, BS2, (s - 2) / 2);
  }
  function fire() {
    if (reduceMotion()) { const o = pick(); counts[o]++; draw(); return; }   // no flights: just count the click
    pulses.push({ t0: performance.now(), out: pick(), done: false }); loop();
  }
  // streaming pauses while the bench is off-screen or the tab is hidden
  let onScreen = true;
  new IntersectionObserver(es => { onScreen = es[es.length - 1].isIntersecting; if (onScreen && streaming) loop(); }).observe(fig);
  const streamFire = () => { if (onScreen && !document.hidden) fire(); };
  function loop() { if (!raf) raf = requestAnimationFrame(tick); }
  function tick(now) {
    raf = null;
    pulses.forEach(p => {
      const s = (now - p.t0) / MS * T_ALL;
      if (!p.done && ((p.out === 'lost' && s >= T_IN + 1.55) || s >= T_ALL)) { p.done = true; counts[p.out]++; flash[p.out === 'lost' ? 'blk' : p.out] = now; }
    });
    pulses = pulses.filter(p => (now - p.t0) < MS + 200);
    draw(now);
    if (pulses.length || (streaming && onScreen) || Object.values(flash).some(t => now - t < 400)) loop();
  }

  // ---------- drawing ----------
  function box(ctx, P, [x0, y0, z0], [x1, y1, z1], rgb) {
    const c = (i, j, k) => P([i ? x1 : x0, j ? y1 : y0, k ? z1 : z0]);
    const faces = [
      [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1], 0.78], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0], 0.78],
      [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0], 1], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1], 0.6],
      [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1], 0.9], [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0], 0.9],
    ].map(f => { const pts = f.slice(0, 4).map(v => c(...v)); return { pts, shade: f[4], d: pts.reduce((s, p) => s + p[2], 0) / 4 }; });
    faces.sort((a, b) => a.d - b.d).forEach(f => { poly(ctx, f.pts); ctx.fillStyle = `rgb(${rgb.map(v => Math.round(v * f.shade)).join(',')})`; ctx.fill(); });
  }
  function plate(ctx, P, [x, z], fill, stroke) {   // a 45° glass plate standing on the beam line
    const t = 0.3 * Math.SQRT1_2, pts = [[x - t, BY - 0.24, z - t], [x + t, BY - 0.24, z + t], [x + t, BY + 0.24, z + t], [x - t, BY + 0.24, z - t]].map(P);
    poly(ctx, pts); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = stroke; ctx.lineWidth = 1.2; ctx.stroke();
  }
  function draw(now = performance.now()) {
    const ctx = cv.getContext('2d'), W = cv._w, H = cv._h;
    ctx.clearRect(0, 0, W, H);
    const narrow = W < 560;
    view.k = Math.min(W / (narrow ? 7.8 : 9), H / (narrow ? 8 : 5.7)); view.ox = narrow ? W / 2 : W * 0.47; view.oy = (narrow ? 20 : 14) + 2.25 * view.k;
    const P = camera(), a = amps();

    // the table: a breadboard with a grid of holes
    const TX = [-2.9, 2.9], TZ = [-1.6, 2.9];
    poly(ctx, [[TX[0], 0, TZ[0]], [TX[1], 0, TZ[0]], [TX[1], 0, TZ[1]], [TX[0], 0, TZ[1]]].map(P));
    ctx.fillStyle = '#ece8e3'; ctx.fill(); ctx.strokeStyle = LINE; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#d6d0c9';
    for (let x = TX[0] + 0.25; x < TX[1]; x += 0.4) for (let z = TZ[0] + 0.25; z < TZ[1]; z += 0.4) { const q = P([x, 0, z]); ctx.fillRect(q[0] - 1, q[1] - 1, 2, 2); }

    // beams: width and strength follow the chance of finding the photon there
    const beam = (pts, I) => {
      if (I < 0.003) return;
      ctx.strokeStyle = RED; ctx.globalAlpha = 0.18 + 0.7 * I; ctx.lineWidth = 1 + 4 * I; ctx.lineCap = 'round';
      ctx.beginPath(); pts.map(p => P(P3(p))).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
      ctx.globalAlpha = 1; ctx.lineCap = 'butt';
    };
    beam([SRC, BS1], 1);
    beam([BS1, MA, BS2], 0.5);
    beam(blk.checked ? [BS1, BLK] : [BS1, MB, BS2], 0.5);
    beam([BS2, D0], a.p0); beam([BS2, D1], a.p1);

    // objects, back to front
    const objs = [];
    const add = (pos, fn) => objs.push({ d: P(P3(pos, 0.2))[2], fn });
    add(SRC, () => box(ctx, P, [SRC[0] - 0.35, 0, SRC[1] - 0.17], [SRC[0] + 0.2, 0.42, SRC[1] + 0.17], [60, 66, 70]));
    add(BS1, () => plate(ctx, P, BS1, 'rgba(86,124,119,0.30)', TEAL));
    add(BS2, () => plate(ctx, P, BS2, 'rgba(86,124,119,0.30)', TEAL));
    add(MA, () => plate(ctx, P, MA, 'rgba(34,39,42,0.75)', FG));
    add(MB, () => plate(ctx, P, MB, 'rgba(34,39,42,0.75)', FG));
    add(PH, () => {   // the phase plate: a thin slab across the beam
      const pts = [[PH[0] - 0.22, 0.04, PH[1]], [PH[0] + 0.22, 0.04, PH[1]], [PH[0] + 0.22, 0.5, PH[1]], [PH[0] - 0.22, 0.5, PH[1]]].map(P);
      poly(ctx, pts); ctx.fillStyle = 'rgba(204,42,65,0.22)'; ctx.fill(); ctx.strokeStyle = RED; ctx.lineWidth = 1.2; ctx.stroke();
    });
    if (blk.checked) add(BLK, () => box(ctx, P, [BLK[0] - 0.2, 0, BLK[1] - 0.08], [BLK[0] + 0.2, 0.5, BLK[1] + 0.08], [34, 39, 42]));
    const tot = Math.max(1, counts.d0 + counts.d1 + counts.lost);
    [['d0', D0, [1, 0]], ['d1', D1, [0, 1]]].forEach(([key, p, dir]) => {
      add(p, () => box(ctx, P, [p[0] - 0.2, 0, p[1] - 0.2], [p[0] + 0.2, 0.45, p[1] + 0.2], [70, 76, 80]));
      const h = 1.3 * counts[key] / tot, tp = [p[0] + dir[0] * 0.5, p[1] + dir[1] * 0.5];
      if (h > 0.002) add(tp, () => box(ctx, P, [tp[0] - 0.13, 0, tp[1] - 0.13], [tp[0] + 0.13, h, tp[1] + 0.13], [204, 42, 65]));
    });
    objs.sort((u, v) => u.d - v.d).forEach(o => o.fn());

    // the photon pulses: amplitude on both arms, then one click
    pulses.forEach(p => {
      const s = (now - p.t0) / MS * T_ALL;
      const dot = (q, r, alpha) => { const w = P(P3(q)); ctx.beginPath(); ctx.arc(w[0], w[1], r, 0, 2 * Math.PI); ctx.fillStyle = RED; ctx.globalAlpha = alpha; ctx.fill(); ctx.globalAlpha = 1; };
      if (s < T_IN) dot(lerp2(SRC, BS1, s / T_IN), 5, 1);
      else if (s < T_IN + T_ARM) {
        const u = s - T_IN;
        if (p.out === 'lost' && u > 1.55) return;
        dot(armPos(0, u), 4.5, 0.55);
        if (!blk.checked || u < 1.55) dot(armPos(1, u), 4.5, 0.55);
      } else if (s < T_ALL && p.out !== 'lost') dot(lerp2(BS2, p.out === 'd0' ? D0 : D1, (s - T_IN - T_ARM) / T_OUT), 5, 1);
    });
    // clicks
    [['d0', D0], ['d1', D1], ['blk', BLK]].forEach(([key, p]) => {
      const t = now - flash[key]; if (!(t >= 0 && t < 400)) return;
      const w = P(P3(p, 0.5)); ctx.beginPath(); ctx.arc(w[0], w[1], 8 + t / 25, 0, 2 * Math.PI);
      ctx.strokeStyle = key === 'blk' ? FG : RED; ctx.globalAlpha = 1 - t / 400; ctx.lineWidth = 2; ctx.stroke(); ctx.globalAlpha = 1;
    });

    // labels
    ctx.font = '12px JetBrains Mono, monospace'; ctx.textAlign = 'center';
    const lab = (p, y, text, color = MUTED) => { const w = P(P3(p, y)); ctx.fillStyle = color; ctx.fillText(text, w[0], w[1]); };
    lab(SRC, 0.62, 'source'); lab(BS1, 0.72, 'splitter'); lab(BS2, 0.72, 'splitter');
    lab(MA, 0.72, 'mirror'); lab(MB, 0.72, 'mirror'); { const w = P(P3([PH[0] - 0.3, PH[1]], 0.3)); ctx.textAlign = 'right'; ctx.fillStyle = RED; ctx.fillText(narrow ? `φ ${sl.value}°` : `plate φ = ${sl.value}°`, w[0], w[1]); ctx.textAlign = 'center'; }
    const top = k => Math.max(1.05, 1.3 * counts[k] / tot + 0.22);
    // above each count tower, which stands half a unit past its detector
    lab([D0[0] + 0.5, D0[1]], top('d0'), `D0 · ${counts.d0}`, FG); lab([D1[0], D1[1] + 0.5], top('d1'), `D1 · ${counts.d1}`, FG);

    // the two arms' arrows at each detector, in a corner, with leader lines
    const R = narrow ? 30 : 42, gx = narrow ? [W * 0.3, W * 0.7] : [W - 3.4 * R - 28, W - R - 14], gy = narrow ? H - R - 30 : R + 24;
    [['d0', D0, a.d0, 'at D0'], ['d1', D1, a.d1, 'at D1']].forEach(([key, p, arr], i) => {
      const w = P(P3(p, 0.5));
      ctx.setLineDash([2, 4]); ctx.strokeStyle = LINE; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(gx[i], narrow ? gy - R - 8 : gy + R + 6); ctx.lineTo(w[0], w[1]); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(248,247,245,0.92)'; ctx.fillRect(gx[i] - R - 8, gy - R - 8, 2 * R + 16, 2 * R + 30);
      phasors(ctx, gx[i], gy, R, [{ a: arr[0], color: MUTED }, { a: arr[1], color: FG }], { label: arr && `${i ? 'D1' : 'D0'} ${pc(i ? a.p1 : a.p0)}` });
    });
    ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.textAlign = 'left'; ctx.fillText('drag to turn the table', 6, narrow ? 14 : H - 8);

    $('#bench-phiv').textContent = sl.value + '°';
    const n = counts.d0 + counts.d1 + counts.lost;
    const html = `<span class="big">P(D0) = ${pc(a.p0)} · P(D1) = ${pc(a.p1)}${blk.checked ? ` · absorbed ${pc(a.lost)}` : ''}</span><br>` +
      (n ? `${nfmt(n)} photon${n === 1 ? '' : 's'}: D0 ×${nfmt(counts.d0)}, D1 ×${nfmt(counts.d1)}${counts.lost ? `, absorbed ×${nfmt(counts.lost)}` : ''}` : 'no photons yet');
    if (html !== lastOut) { lastOut = html; $('#bench-out').innerHTML = html; }   // aria-live: write only on change
    const key = sl.value + '|' + blk.checked;   // the TeX depends only on φ and the block
    if (key !== lastTex) { lastTex = key; upTex(); }
  }
  let lastOut = '', lastTex = '';
  const upTex = mathUpdater('bench', () => {
    const a = amps();
    tex($('#bench-tex'), `\\varphi = ${sl.value}^\\circ${blk.checked ? ',\\ \\text{arm 1 blocked}' : ''}:\\quad a_{D0} = ${cx.tex(cx.add(...a.d0))},\\ \\ a_{D1} = ${cx.tex(cx.add(...a.d1))},\\quad P(D0) = ${a.p0.toFixed(3)},\\ P(D1) = ${a.p1.toFixed(3)}`);
  });

  // ---------- controls ----------
  const stopStream = () => { if (streaming) { clearInterval(streaming); streaming = null; $('#bench-stream').textContent = '▶ stream'; $('#bench-stream').classList.remove('on'); } };
  $('#bench-one').onclick = fire;
  $('#bench-stream').onclick = () => {
    if (streaming) { stopStream(); return; }
    $('#bench-stream').textContent = '⏸ pause'; $('#bench-stream').classList.add('on');
    fire(); streaming = setInterval(streamFire, 110); loop();
  };
  $('#bench-many').onclick = () => { for (let i = 0; i < 1000; i++) counts[pick()]++; draw(); };
  $('#bench-clear').onclick = () => { counts = { d0: 0, d1: 0, lost: 0 }; draw(); };
  $('#bench-reset').onclick = () => { stopStream(); pulses = []; counts = { d0: 0, d1: 0, lost: 0 }; sl.value = 0; blk.checked = false; view.yaw = -0.55; view.pitch = 0.78; draw(); };
  sl.oninput = () => { if (!raf) draw(); };
  blk.onchange = () => { if (!raf) draw(); };
  PYHOOKS.bench = { inject: () => ({ phi: +sl.value, blocked: blk.checked }) };
  void tween; void arrow;
  fitCanvas(cv, w => (w < 560 ? 1.1 : 0.56), () => draw(), 600);
})();
