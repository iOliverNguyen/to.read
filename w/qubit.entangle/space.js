// Entanglement and circuits: Demo 3, two Bloch spheres in 3D. Plain canvas 2D with a small orbit camera:
// project, then paint back to front. Depends on figure.js and demos.js (window.QE).
(() => {
  const { tween, fitCanvas, reduced, LINE, pc, texNum } = window.QE;
  const fig = $('#pair'); if (!fig) return;
  const cv = $('#pair-cv'), sl = $('#pair-t');

  // orbit camera: yaw around the vertical axis, pitch (looking down); mild perspective
  const view = { yaw: 0.45, pitch: 0.32, D: 9, k: 100, ox: 0, oy: 0 };
  function camera(v) {
    const cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), cp = Math.cos(v.pitch), sp = Math.sin(v.pitch);
    return ([x, y, z]) => {
      const x1 = x * cy - z * sy, z1 = x * sy + z * cy;
      const y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
      const f = v.D / (v.D - z2);
      return [v.ox + x1 * v.k * f, v.oy - y2 * v.k * f, z2, f];
    };
  }
  let last = null;
  cv.addEventListener('pointerdown', e => { last = [e.clientX, e.clientY]; try { cv.setPointerCapture(e.pointerId); } catch (_) {} });
  cv.addEventListener('pointermove', e => {
    if (!last) return;
    view.yaw += (e.clientX - last[0]) * 0.01;
    view.pitch = Math.max(-1.3, Math.min(1.3, view.pitch + (e.clientY - last[1]) * 0.01));
    last = [e.clientX, e.clientY]; draw();
  });
  const end = () => { last = null; };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  cv.tabIndex = 0;
  cv.addEventListener('keydown', e => {
    const d = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.08], ArrowDown: [0, 0.08] }[e.key];
    if (!d) return;
    e.preventDefault(); view.yaw += d[0]; view.pitch = Math.max(-1.3, Math.min(1.3, view.pitch + d[1])); draw();
  });

  // the state: H on Linh's qubit, then a rotation by theta on Minh's, controlled by Linh's
  const stateAt = th => [Math.SQRT1_2, 0, Math.SQRT1_2 * Math.cos(th / 2), Math.SQRT1_2 * Math.sin(th / 2)];
  let a, shown = [[1, 0], [0, 1]], measured = '', tally = null, stop = () => {};
  const arrows = s => [reduced(s, 2, 0), reduced(s, 2, 1)];
  const theta = () => (+sl.value / 100) * Math.PI;
  const conc = s => Math.abs(2 * (s[0] * s[3] - s[1] * s[2]));
  function setState(next, animate) {
    stop();
    const from = shown.map(v => v.slice()), to = arrows(next);
    a = next;
    if (!animate) { shown = to; draw(); return; }
    stop = tween(420, u => { shown = from.map((v, q) => v.map((x, i) => x + (to[q][i] - x) * u)); draw(); }, () => { shown = to; draw(); });
  }
  function collapse(q) {
    // measure one qubit: keep the amplitudes that agree with the result, then rescale
    const m = q === 0 ? 2 : 1, p0 = a.reduce((s, v, i) => s + (i & m ? 0 : v * v), 0);
    const bit = Math.random() < p0 ? 0 : 1, keep = a.map((v, i) => (((i & m) ? 1 : 0) === bit ? v : 0));
    const L = Math.hypot(...keep);
    measured = `${q ? 'Minh' : 'Linh'} measured ${bit}`;
    setState(keep.map(v => v / L), true);
  }

  const upTex = mathUpdater('pair', () => {
    const [L, M] = arrows(a), C = conc(a);
    const head = measured ? `\\text{after measuring (${measured.split(' ')[0]} got ${measured.slice(-1)})}` : `\\theta = ${(theta() * 180 / Math.PI).toFixed(0)}^\\circ`;
    tex($('#pair-tex'), `${head}:\\quad \\text{Linh} = (${texNum(L[0])},\\ ${texNum(L[1])}),\\ \\ \\text{Minh} = (${texNum(M[0])},\\ ${texNum(M[1])}),\\ \\ C = ${C.toFixed(3)},\\ \\ \\sqrt{1 - C^2} = ${Math.sqrt(Math.max(0, 1 - C * C)).toFixed(3)}`);
  });

  function draw() {
    const ctx = cv.getContext('2d'), W = cv._w, H = cv._h;
    if (!W) return;
    ctx.clearRect(0, 0, W, H);
    const narrow = W < 520;
    // each sphere turns about its own centre, so both stay the same size and side by side on screen
    view.k = narrow ? Math.min(W / 5.6, H / 3.4) : Math.min(W / 6.4, H / 3.3);
    const k = view.k, oy = H / 2 + 0.12 * k, sx = [W / 2 - 1.5 * k, W / 2 + 1.5 * k];
    const C = conc(a);
    // the link: how entangled the two are
    if (C > 0.01) {
      const y0 = oy - 1.0 * k, x0 = sx[0] + 0.4 * k, x1 = sx[1] - 0.4 * k, yc = Math.max(14, oy - 1.5 * k);
      ctx.setLineDash([5, 4]); ctx.strokeStyle = RED; ctx.lineWidth = 1.6; ctx.globalAlpha = C;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(W / 2, yc, x1, y0); ctx.stroke(); ctx.setLineDash([]);
      ctx.font = '12px JetBrains Mono, monospace'; ctx.textAlign = 'center'; ctx.fillStyle = RED;
      ctx.fillText('entangled', W / 2, (y0 + yc) / 2 - 6);
      ctx.globalAlpha = 1;
    }
    const curve = (pts, color, width, alpha = 1) => {
      for (let i = 1; i < pts.length; i++) {
        const back = (pts[i][2] + pts[i - 1][2]) / 2 < 0;
        ctx.strokeStyle = color; ctx.lineWidth = width; ctx.globalAlpha = alpha * (back ? 0.35 : 1);
        ctx.setLineDash(back ? [3, 4] : []);
        ctx.beginPath(); ctx.moveTo(pts[i - 1][0], pts[i - 1][1]); ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke();
      }
      ctx.globalAlpha = 1; ctx.setLineDash([]);
    };
    ["Linh's qubit", "Minh's qubit"].forEach((name, q) => {
      const P = camera({ ...view, ox: sx[q], oy }), pc0 = P([0, 0, 0]);
      const ring = (u, w, n = 90) => { const pts = []; for (let i = 0; i <= n; i++) { const t = i / n * 2 * Math.PI; pts.push(P(u.map((x, j) => x * Math.cos(t) + w[j] * Math.sin(t)))); } return pts; };
      // silhouette, equator and the great circle the arrows live on
      ctx.strokeStyle = LINE; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(pc0[0], pc0[1], k * pc0[3], 0, 2 * Math.PI); ctx.stroke();
      curve(ring([1, 0, 0], [0, 0, 1]), '#bdb6ae', 1);
      curve(ring([1, 0, 0], [0, 1, 0]), '#d8d2cc', 1);
      // axes: |0> up, |1> down, |+> along x
      const ax = (d, len) => { const p = P(d.map(x => x * len)); ctx.strokeStyle = MUTED; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(pc0[0], pc0[1]); ctx.lineTo(p[0], p[1]); ctx.stroke(); return p; };
      const top = ax([0, 1, 0], 1.15), bot = ax([0, -1, 0], 1.15), px = ax([1, 0, 0], 1.12);
      ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.textAlign = 'center';
      ctx.fillText('|0⟩', top[0], top[1] - 5); ctx.fillText('|1⟩', bot[0], bot[1] + 13); ctx.fillText('+', px[0] + 7, px[1] + 4);
      // the qubit's own arrow
      const [rx, rz] = shown[q], tip = P([rx, rz, 0]), L = Math.hypot(rx, rz);
      ctx.strokeStyle = RED; ctx.fillStyle = RED; ctx.lineWidth = 2.8;
      ctx.beginPath(); ctx.moveTo(pc0[0], pc0[1]); ctx.lineTo(tip[0], tip[1]); ctx.stroke();
      ctx.beginPath(); ctx.arc(tip[0], tip[1], L < 0.03 ? 3 : 5, 0, 2 * Math.PI); ctx.fill();
      if (L < 0.03) { ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(pc0[0], pc0[1], 8, 0, 2 * Math.PI); ctx.stroke(); }
      ctx.font = '12px JetBrains Mono, monospace'; ctx.fillStyle = FG;
      ctx.fillText(name, pc0[0], Math.min(H - 6, Math.max(bot[1] + 30, pc0[1] + k + 22)));
    });
    ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.textAlign = 'left'; ctx.fillText('drag to turn', 6, 14);

    $('#pair-tv').textContent = pc(+sl.value / 100);
    const len = Math.hypot(...arrows(a)[0]);
    const lines = [`<span class="big">${measured || (C < 0.005 ? 'two separate arrows' : C > 0.995 ? 'a Bell pair: neither qubit has a direction' : 'partly entangled')}</span> · each arrow's length ${len.toFixed(2)}`];
    if (tally) {
      const t = tally;
      lines.push(`1,000 fresh pairs, Linh measures first, then Minh: 00 ×${t[0]} · 01 ×${t[1]} · 10 ×${t[2]} · 11 ×${t[3]} · results agree ${pc((t[0] + t[3]) / 1000)}`);
      lines.push(`Linh alone: 0 ${pc((t[0] + t[1]) / 1000)} · Minh alone: 0 ${pc((t[0] + t[2]) / 1000)}`);
    }
    $('#pair-out').innerHTML = lines.join('<br>');
    upTex();
  }

  sl.oninput = () => { measured = ''; tally = null; setState(stateAt(theta()), false); };
  $('#pair-ma').onclick = () => { tally = null; collapse(0); };
  $('#pair-mb').onclick = () => { tally = null; collapse(1); };
  // a thousand fresh pairs from the slider's state (not the collapsed one): Linh measures her qubit first, then Minh his
  function linhThenMinh(s) {
    const pL0 = s[0] * s[0] + s[1] * s[1], l = Math.random() < pL0 ? 0 : 1;
    const p0 = s[2 * l] ** 2, p1 = s[2 * l + 1] ** 2, m = Math.random() * (p0 + p1) < p0 ? 0 : 1;
    return 2 * l + m;
  }
  $('#pair-many').onclick = () => {
    const s = stateAt(theta()), t = [0, 0, 0, 0];
    for (let r = 0; r < 1000; r++) t[linhThenMinh(s)]++;
    measured = ''; tally = t;
    setState(s, true);
  };
  $('#pair-reset').onclick = () => { measured = ''; tally = null; sl.value = 0; view.yaw = 0.45; view.pitch = 0.32; setState(stateAt(theta()), true); };
  PYHOOKS.pair = { inject: () => ({ amps: a.slice() }) };
  a = stateAt(theta()); shown = arrows(a);
  fitCanvas(cv, w => (w < 520 ? 0.72 : 0.5), draw, 440);
})();
