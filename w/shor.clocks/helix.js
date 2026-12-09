// Shor's algorithm: Demo 4, the corkscrew. Plain canvas 2D with a small orbit camera, like the Grover page.
// Depends on figure.js and demos.js (window.SH = {fitCanvas, chips, hand, arrow}).
(() => {
  const fig = $('#helix'); if (!fig) return;
  const { fitCanvas, chips } = window.SH;
  const TAU = 2 * Math.PI, LINE = '#d8d2cc';
  const cv = $('#helix-cv'), sl = $('#helix-k');
  const Q = 32, SPAN = 5.2;                       // world length of the line
  const SIDE = { yaw: 0.42, pitch: 0.32 }, END = { yaw: Math.PI / 2, pitch: 0 };
  const view = { yaw: SIDE.yaw, pitch: SIDE.pitch, D: 9, k: 60, ox: 0, oy: 0 };
  let r = 4, k = 3, wind = null, move = null;

  function camera(v) {
    const cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), cp = Math.cos(v.pitch), sp = Math.sin(v.pitch);
    return ([x, y, z]) => {
      const x1 = x * cy - z * sy, z1 = x * sy + z * cy;
      const y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
      const f = v.D / (v.D - z2);
      return [v.ox + x1 * v.k * f, v.oy - y2 * v.k * f, z2];
    };
  }
  // slot x on the corkscrew: along the line, turned by x·k/Q (clockwise from 12 o'clock, seen from the far end)
  const X = x => (x / (Q - 1) - 0.5) * SPAN;
  const pt = (x, kk) => { const t = TAU * x * kk / Q; return [X(x), Math.cos(t), -Math.sin(t)]; };

  const upTex = mathUpdater('helix', () => {
    const t = r * k / Q;
    tex($('#helix-tex'), `k = ${fmt(k, Number.isInteger(k) ? 0 : 2)}: \\quad \\text{one turn every } \\tfrac{Q}{k} = ${k ? fmt(Q / k, 2) : '\\infty'} \\text{ slots}, \\qquad \\tfrac{rk}{Q} = \\tfrac{${r}\\cdot ${fmt(k, Number.isInteger(k) ? 0 : 2)}}{${Q}} = ${fmt(t, 3)} \\text{ turns}`);
  });

  function draw() {
    const ctx = cv.getContext('2d'), W = cv._w, H = cv._h;
    ctx.clearRect(0, 0, W, H);
    view.ox = W / 2; view.oy = H / 2;
    // the end view only needs the radius to fit, the side view the whole line
    const endness = 1 - Math.min(1, Math.abs(view.yaw - END.yaw) / 0.9);
    view.k = Math.min(W / (6.2 - 2.6 * endness), H / 3.3);
    const P = camera(view);
    // the line
    const a = P([X(-0.8), 0, 0]), b = P([X(Q - 0.2), 0, 0]);
    ctx.strokeStyle = LINE; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    // the corkscrew, as short segments shaded by depth
    const steps = Math.max(200, Math.ceil(k * 28));
    let prev = P(pt(0, k));
    for (let i = 1; i <= steps; i++) {
      const cur = P(pt(i / steps * (Q - 1), k));
      const z = (prev[2] + cur[2]) / 2;
      ctx.strokeStyle = `rgba(34,39,42,${(0.2 + 0.4 * (z + 1) / 2).toFixed(3)})`; ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.moveTo(prev[0], prev[1]); ctx.lineTo(cur[0], cur[1]); ctx.stroke();
      prev = cur;
    }
    // slots: grey dots; lit slots: red stems from the line, painted back to front
    const lit = new Set(); for (let x = 0; x < Q; x += r) lit.add(x);
    const items = [];
    for (let x = 0; x < Q; x++) { const p = P(pt(x, k)), c = P([X(x), 0, 0]); items.push({ x, p, c, z: p[2] }); }
    items.sort((u, v) => u.z - v.z);
    items.forEach(({ x, p, c }) => {
      if (lit.has(x)) {
        ctx.strokeStyle = RED; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(p[0], p[1]); ctx.stroke();
        ctx.beginPath(); ctx.arc(p[0], p[1], 4.2, 0, TAU); ctx.fillStyle = RED; ctx.fill();
      } else {
        ctx.beginPath(); ctx.arc(p[0], p[1], 2.2, 0, TAU); ctx.fillStyle = '#9a9692'; ctx.fill();
      }
    });
    // label the first and last slot along the line (side view only)
    if (endness < 0.5) {
      const s = P([X(0), -1.35, 0]), e = P([X(Q - 1), -1.35, 0]);
      ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.textAlign = 'center';
      ctx.fillText('x = 0', s[0], s[1]); ctx.fillText(`x = ${Q - 1}`, e[0], e[1]);
    }
    const t = r * k / Q, whole = Math.abs(t - Math.round(t)) < 1e-9;
    const kTxt = Number.isInteger(k) ? String(k) : k.toFixed(1);
    $('#helix-kv').textContent = kTxt;
    $('#helix-out').innerHTML = `<span class="big">k = ${kTxt}: one turn every ${k ? (Q / k).toFixed(Number.isInteger(Q / k) ? 0 : 2) : '∞'} slots</span><br>`
      + `red stems are r = ${r} slots apart, so each is turned ${t.toFixed(t % 1 ? 3 : 0)} turn${t === 1 ? '' : 's'} past the one before`
      + (whole ? ` · <b>whole turns: they stack up</b>` : ` · they fan out`);
    upTex();
  }

  // camera moves and the slow wind
  function goTo(target) {
    if (move) cancelAnimationFrame(move);
    if (reduceMotion()) { view.yaw = target.yaw; view.pitch = target.pitch; draw(); return; }
    const from = { yaw: view.yaw, pitch: view.pitch }, t0 = performance.now();
    const f = now => {
      const u = Math.min(1, (now - t0) / 700), e = 1 - Math.pow(1 - u, 3);
      view.yaw = from.yaw + (target.yaw - from.yaw) * e; view.pitch = from.pitch + (target.pitch - from.pitch) * e;
      draw(); move = u < 1 ? requestAnimationFrame(f) : null;
    };
    move = requestAnimationFrame(f);
  }
  function stopWind() { if (wind) { cancelAnimationFrame(wind); wind = null; $('#helix-play').textContent = '▶ wind'; } }
  $('#helix-play').onclick = () => {
    if (wind) { stopWind(); k = Math.round(k); sl.value = k; draw(); return; }
    if (reduceMotion()) { k = (Math.round(k) + 1) % Q; sl.value = k; draw(); return; }
    $('#helix-play').textContent = '❚❚ pause';
    let last = performance.now();
    if (k >= Q - 1) k = 0;
    const f = now => {
      k += (now - last) / 1000 * 1.2; last = now;
      if (k >= Q / 2) { k = Q / 2; sl.value = k; draw(); stopWind(); return; }
      sl.value = Math.round(k); draw(); wind = requestAnimationFrame(f);
    };
    wind = requestAnimationFrame(f);
  };
  $('#helix-end').onclick = () => goTo(END);
  $('#helix-side').onclick = () => goTo(SIDE);
  sl.addEventListener('input', () => { stopWind(); k = +sl.value; draw(); });
  chips(fig, '[data-r]', 'r', r, v => { r = +v; draw(); });

  // orbit: drag or arrow keys
  let last = null;
  cv.addEventListener('pointerdown', e => { last = [e.clientX, e.clientY]; cv.setPointerCapture(e.pointerId); if (move) { cancelAnimationFrame(move); move = null; } });
  cv.addEventListener('pointermove', e => {
    if (!last) return;
    view.yaw += (e.clientX - last[0]) * 0.01;
    view.pitch = Math.max(-1.2, Math.min(1.2, view.pitch + (e.clientY - last[1]) * 0.01));
    last = [e.clientX, e.clientY]; draw();
  });
  const end = () => { last = null; };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  cv.tabIndex = 0;
  cv.addEventListener('keydown', e => {
    const d = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.08], ArrowDown: [0, 0.08] }[e.key];
    if (!d) return;
    e.preventDefault(); view.yaw += d[0]; view.pitch = Math.max(-1.2, Math.min(1.2, view.pitch + d[1])); draw();
  });

  fitCanvas(cv, w => (w < 520 ? 0.85 : 0.46), draw, 420);
})();
