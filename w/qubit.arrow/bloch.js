// A qubit is an arrow: the Bloch sphere. Plain canvas 2D with a small orbit camera (project, then paint),
// no 3D library. Depends on figure.js and demos.js (window.QA = {tween, fitCanvas, pct, texn}).
(() => {
  const fig = $('#bloch'); if (!fig) return;
  const { tween, fitCanvas, pct, texn } = window.QA;
  const LINE = '#d8d2cc', D2R = Math.PI / 180;
  const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const unit = p => { const l = Math.hypot(...p) || 1; return p.map(x => x / l); };
  // rotate v around the unit axis u by angle t (Rodrigues)
  const rot = (v, u, t) => { const c = Math.cos(t), s = Math.sin(t), d = dot(u, v), x = cross(u, v); return v.map((vi, i) => vi * c + x[i] * s + u[i] * d * (1 - c)); };
  // Bloch (x, y, z) to world (right, up, towards the viewer): a cyclic swap, so handedness is kept
  const W3 = b => [b[1], b[2], b[0]];

  const view = { yaw: -0.62, pitch: 0.34, D: 9, k: 100, ox: 0, oy: 0 };
  function camera() {
    const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
    return ([x, y, z]) => {
      const x1 = x * cy - z * sy, z1 = x * sy + z * cy;
      const y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp, f = view.D / (view.D - z2);
      return [view.ox + x1 * view.k * f, view.oy - y2 * view.k * f, z2];
    };
  }

  const AX = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
  const OUT = { z: ['|0⟩', '|1⟩'], x: ['|+⟩', '|−⟩'], y: ['|i⟩', '|−i⟩'] };
  // each gate is a rotation of the sphere (equal to the gate up to a global phase)
  const GATE = { X: [[1, 0, 0], Math.PI], Y: [[0, 1, 0], Math.PI], Z: [[0, 0, 1], Math.PI], H: [unit([1, 0, 1]), Math.PI], S: [[0, 0, 1], Math.PI / 2] };
  const PRESET = { 0: [0, 0], 1: [180, 0], '+': [90, 0], '-': [90, 180], i: [90, 90], '-i': [90, 270] };

  const cv = $('#bloch-cv'), sTh = $('#b-th'), sPh = $('#b-ph');
  let r, shown, axis = 'z', counts = null, last = null, gateAxis = null, stopAnim = () => {};
  const fromAngles = (th, ph) => [Math.sin(th * D2R) * Math.cos(ph * D2R), Math.sin(th * D2R) * Math.sin(ph * D2R), Math.cos(th * D2R)];
  const angles = v => { const th = Math.acos(Math.max(-1, Math.min(1, v[2]))) / D2R; let ph = Math.atan2(v[1], v[0]) / D2R; if (ph < 0) ph += 360; return [th, ph]; };
  const pPlus = () => (1 + dot(r, AX[axis])) / 2;
  // like angles(r), but at the poles (where φ means nothing) report the slider's φ so every readout agrees
  const shownAngles = () => { const [th, ph] = angles(r); return [th, th > 0.5 && th < 179.5 ? ph : +sPh.value]; };
  function syncSliders() {
    const [th, ph] = angles(r);
    sTh.value = Math.round(th);
    if (th > 0.5 && th < 179.5) sPh.value = Math.round(ph) % 360;   // at the poles φ means nothing: keep it
    $('#b-thv').textContent = Math.round(th) + '°'; $('#b-phv').textContent = sPh.value + '°';
  }
  const nameOf = v => { for (const [k, [th, ph]] of Object.entries(PRESET)) { const p = fromAngles(th, ph); if (dot(p, v) > 0.9995) return { 0: '|0⟩', 1: '|1⟩', '+': '|+⟩', '-': '|−⟩', i: '|i⟩', '-i': '|−i⟩' }[k]; } return null; };

  const upTex = mathUpdater('bloch', () => {
    const [th, ph] = shownAngles(), a0 = Math.cos(th * D2R / 2), a1 = Math.sin(th * D2R / 2);
    tex($('#bloch-tex'), `\\theta = ${th.toFixed(1)}^\\circ,\\ \\varphi = ${ph.toFixed(1)}^\\circ:\\quad |\\psi\\rangle = ${a0.toFixed(3)}\\,|0\\rangle + ${a1.toFixed(3)}\\,e^{i\\,${ph.toFixed(0)}^\\circ}|1\\rangle,\\quad \\vec r = (${r.map(x => texn(x, 2)).join(',\\,')}),\\quad P(+_{${axis}}) = ${pPlus().toFixed(3)}`);
  });

  function draw() {
    const ctx = cv.getContext('2d'), Wd = cv._w, Hd = cv._h;
    ctx.clearRect(0, 0, Wd, Hd);
    view.k = Math.min(Wd, Hd) * 0.33; view.ox = Wd / 2; view.oy = Hd / 2 + 4;
    const P = camera();
    const circle = (u, w, n = 120) => { const pts = []; for (let i = 0; i <= n; i++) { const t = i / n * 2 * Math.PI; pts.push(P(u.map((x, j) => x * Math.cos(t) + w[j] * Math.sin(t)))); } return pts; };
    const curve = (pts, color, width) => {
      for (let i = 1; i < pts.length; i++) {
        const back = (pts[i][2] + pts[i - 1][2]) / 2 < 0;
        ctx.strokeStyle = color; ctx.lineWidth = width; ctx.globalAlpha = back ? 0.35 : 1; ctx.setLineDash(back ? [3, 4] : []);
        ctx.beginPath(); ctx.moveTo(pts[i - 1][0], pts[i - 1][1]); ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke();
      }
      ctx.globalAlpha = 1; ctx.setLineDash([]);
    };
    const seg = (a, b, color, width, dash) => { const p = P(a), q = P(b); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash || []); ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); ctx.setLineDash([]); };
    ctx.font = '13px JetBrains Mono, monospace'; ctx.textAlign = 'center';
    const label = (text, x, y, color) => { const h = ctx.measureText(text).width / 2 + 4; ctx.fillStyle = color; ctx.fillText(text, Math.max(h, Math.min(Wd - h, x)), Math.max(14, Math.min(Hd - 8, y))); };

    // sphere, equator (filled) and one meridian
    ctx.strokeStyle = LINE; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(view.ox, view.oy, view.k, 0, 2 * Math.PI); ctx.stroke();
    const eq = circle(W3([1, 0, 0]), W3([0, 1, 0]));
    ctx.beginPath(); eq.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fillStyle = 'rgba(86,124,119,0.08)'; ctx.fill();
    curve(eq, TEAL, 1.1);
    curve(circle(W3([1, 0, 0]), W3([0, 0, 1])), LINE, 1);
    // axes: the chosen measurement axis is thick
    for (const [k, e] of Object.entries(AX)) {
      const on = k === axis;
      seg(W3(e.map(x => -x * 1.18)), W3(e.map(x => x * 1.18)), on ? FG : MUTED, on ? 2.4 : 1, on ? [] : [2, 3]);
      const [pl, mi] = OUT[k];
      const lp = P(W3(e.map(x => x * 1.34))), lm = P(W3(e.map(x => -x * 1.34)));
      label(pl, lp[0], lp[1] + 5, on ? FG : MUTED); label(mi, lm[0], lm[1] + 5, on ? FG : MUTED);
    }
    // the axis of the gate being applied
    if (gateAxis) {
      seg(W3(gateAxis.n.map(x => -x * 1.3)), W3(gateAxis.n.map(x => x * 1.3)), RED, 1.4, [6, 4]);
      const lp = P(W3(gateAxis.n.map(x => x * 1.42))); ctx.font = '12px JetBrains Mono, monospace'; label(gateAxis.name + ' axis', lp[0], lp[1], RED);
    }
    // the state: arrow, tip, and a drop line to the equator plane
    const o = P([0, 0, 0]), tip = P(W3(shown)), foot = P(W3([shown[0], shown[1], 0]));
    ctx.setLineDash([2, 3]); ctx.strokeStyle = RED; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(tip[0], tip[1]); ctx.lineTo(foot[0], foot[1]); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = RED; ctx.lineWidth = 2.8; ctx.beginPath(); ctx.moveTo(o[0], o[1]); ctx.lineTo(tip[0], tip[1]); ctx.stroke();
    ctx.beginPath(); ctx.arc(tip[0], tip[1], 6.5, 0, 2 * Math.PI); ctx.fillStyle = RED; ctx.fill();
    ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.textAlign = 'left'; ctx.fillText('drag to turn', 6, Hd - 8);

    // readout
    const p = pPlus(), [pl, mi] = OUT[axis], nm = nameOf(r);
    const lines = [`<span class="big">${nm ? 'state ' + nm : 'a point on the sphere'}</span>`,
      `measuring along ${axis.toUpperCase()}: ${pl} with chance <b>${pct(p)}</b>, ${mi} with ${(100 - +pct(p).slice(0, -1)) + '%'}`];
    if (last) lines.push(last);
    if (counts) lines.push(`1,000 fresh copies: ${pl} ${counts[0]} · ${mi} ${counts[1]}<div class="meter"><div style="width:${counts[0] / 10}%"></div></div>`);
    $('#bloch-out').innerHTML = lines.join('<br>');
    $$('[data-m]', fig).forEach(b => b.classList.toggle('on', b.dataset.m === axis));
    $$('[data-s]', fig).forEach(b => { const [th, ph] = PRESET[b.dataset.s]; b.classList.toggle('on', dot(fromAngles(th, ph), r) > 0.9995); });
    upTex();
  }

  function setState(v, msg) { stopAnim(); gateAxis = null; r = v; shown = v.slice(); counts = null; last = msg || null; syncSliders(); draw(); }
  function turnTo(n, angle, name, done) {
    stopAnim();
    const from = r.slice();
    r = rot(from, n, angle); counts = null;
    gateAxis = name ? { n, name } : null;
    stopAnim = tween(name ? 700 : 450, u => { shown = rot(from, n, angle * u); draw(); }, () => { shown = r.slice(); gateAxis = null; syncSliders(); draw(); done && done(); });
  }
  function gate(g) { const [n, a] = GATE[g]; last = `${g}: ${a === Math.PI ? 'a half-turn' : 'a quarter turn'} around ${g === 'H' ? 'the axis between X and Z' : 'the ' + (g === 'S' ? 'Z' : g) + ' axis'}`; turnTo(n, a, g); }
  // collapse: turn the arrow straight onto the answer, along the shortest way round
  function collapseTo(t) {
    let n = cross(r, t); const d = Math.max(-1, Math.min(1, dot(r, t)));
    if (Math.hypot(...n) < 1e-6) n = Math.abs(t[0]) < 0.9 ? cross(t, [1, 0, 0]) : cross(t, [0, 1, 0]);
    turnTo(unit(n), Math.acos(d), null);
  }

  // orbit the view
  let drag = null;
  cv.addEventListener('pointerdown', e => { drag = [e.clientX, e.clientY]; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => { if (!drag) return; view.yaw += (e.clientX - drag[0]) * 0.01; view.pitch = Math.max(-1.4, Math.min(1.4, view.pitch + (e.clientY - drag[1]) * 0.01)); drag = [e.clientX, e.clientY]; draw(); });
  const end = () => { drag = null; };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  cv.tabIndex = 0;
  cv.addEventListener('keydown', e => {
    const d = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.08], ArrowDown: [0, 0.08] }[e.key];
    if (!d) return;
    e.preventDefault(); view.yaw += d[0]; view.pitch = Math.max(-1.4, Math.min(1.4, view.pitch + d[1])); draw();
  });

  const fromSliders = () => setState(fromAngles(+sTh.value, +sPh.value));
  sTh.oninput = fromSliders; sPh.oninput = fromSliders;
  $$('[data-s]', fig).forEach(b => b.addEventListener('click', () => { const [th, ph] = PRESET[b.dataset.s]; sPh.value = ph; setState(fromAngles(th, ph)); }));
  $$('[data-m]', fig).forEach(b => b.addEventListener('click', () => { axis = b.dataset.m; counts = null; last = null; draw(); }));
  ['X', 'Y', 'Z', 'H', 'S'].forEach(g => { $('#b-' + g.toLowerCase()).onclick = () => gate(g); });
  $('#b-once').onclick = () => {
    const plus = Math.random() < pPlus(), [pl, mi] = OUT[axis], t = AX[axis].map(x => (plus ? x : -x));
    counts = null; last = `measured along ${axis.toUpperCase()}: <b>${plus ? pl : mi}</b> · the arrow snaps there`;
    collapseTo(t);
  };
  $('#b-1000').onclick = () => {
    const p = pPlus(); let c = 0;
    for (let i = 0; i < 1000; i++) if (Math.random() < p) c++;
    counts = [c, 1000 - c]; last = null; draw();
  };
  PYHOOKS.bloch = {
    inject: () => { const [th, ph] = shownAngles(); return { theta: +th.toFixed(4), phi: +ph.toFixed(4), axis }; },
    apply: ex => { const th = +ex.theta, ph = +ex.phi; if (isFinite(th) && isFinite(ph)) { sPh.value = Math.round(((ph % 360) + 360) % 360); setState(fromAngles(th, ph), 'state set from Python'); return `state set to θ = ${th.toFixed(1)}°, φ = ${ph.toFixed(1)}°`; } return 'expected export = {"theta": degrees, "phi": degrees}'; },
  };

  r = fromAngles(60, 30); shown = r.slice();
  syncSliders();
  fitCanvas(cv, w => (w < 520 ? 1 : 0.92), draw, 480);
})();
