// Grover's search: the 3D views (amplitude city, three-key sphere). Plain canvas 2D with a small orbit camera:
// project, sort back to front, paint. Depends on figure.js and demos.js (window.GR = {tween, fitCanvas}).
(() => {
  const { tween, fitCanvas } = window.GR;
  const LINE = '#d8d2cc', CARDC = [248, 247, 245];
  const mix = (rgb, t) => `rgb(${rgb.map((c, i) => Math.round(c + (CARDC[i] - c) * t)).join(',')})`;
  const dim = (rgb, f) => rgb.map(c => Math.round(c * f));
  const pct = (p, d = 1) => (p * 100).toFixed(d) + '%';

  // orbit camera: yaw around the vertical axis, pitch (looking down); mild perspective
  function camera(v) {
    const cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), cp = Math.cos(v.pitch), sp = Math.sin(v.pitch);
    const P = ([x, y, z]) => {
      const x1 = x * cy - z * sy, z1 = x * sy + z * cy;
      const y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
      const f = v.D / (v.D - z2);
      return [v.ox + x1 * v.k * f, v.oy - y2 * v.k * f, z2];
    };
    P.facing = (nx, nz) => nx * sy + nz * cy > 0;   // is a vertical face with this normal turned towards us?
    return P;
  }
  function orbit(cv, v, redraw, [pmin, pmax]) {
    let last = null;
    cv.addEventListener('pointerdown', e => { last = [e.clientX, e.clientY]; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', e => {
      if (!last) return;
      v.yaw += (e.clientX - last[0]) * 0.01;
      v.pitch = Math.max(pmin, Math.min(pmax, v.pitch + (e.clientY - last[1]) * 0.01));
      last = [e.clientX, e.clientY]; redraw();
    });
    const end = () => { last = null; };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    cv.tabIndex = 0;
    cv.addEventListener('keydown', e => {
      const d = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.08], ArrowDown: [0, 0.08] }[e.key];
      if (!d) return;
      e.preventDefault(); v.yaw += d[0]; v.pitch = Math.max(pmin, Math.min(pmax, v.pitch + d[1])); redraw();
    });
  }
  const poly = (ctx, pts) => { ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); };

  // ===================================================================================
  // Demo 4 · a city of amplitudes
  // ===================================================================================
  (() => {
    const fig = $('#city'); if (!fig) return;
    const cv = $('#city-cv');
    const HS = 1.15;                       // world height of amplitude 1
    const view = { yaw: 0.62, pitch: 0.62, D: 7, k: 100, ox: 0, oy: 0 };
    let N = 256, g = 16, key = 0, a, shown, phase, steps, stopAnim = () => {}, playing = null;
    const mean = v => v.reduce((s, x) => s + x, 0) / v.length;
    const theta = () => Math.asin(1 / Math.sqrt(N));
    const best = () => Math.floor(Math.PI / (4 * theta()));
    const newKey = () => { key = Math.floor(Math.random() * N); };
    function reset() { stopAnim(); stopPlay(); a = new Array(N).fill(1 / Math.sqrt(N)); shown = a.slice(); phase = 'start'; steps = 0; }
    const ms = () => (N >= 256 ? 220 : 320);
    function animate(seq, done) {
      // seq: list of target states, played one after another
      stopAnim();
      const run = i => {
        if (i >= seq.length) { done && done(); return; }
        const from = shown.slice(), to = seq[i];
        stopAnim = tween(ms(), u => { shown = from.map((v, j) => v + (to[j] - v) * u); draw(); }, () => { shown = to.slice(); draw(); run(i + 1); });
      };
      run(0);
    }
    function oracle() { if (phase === 'oracle') return; a = a.slice(); a[key] = -a[key]; phase = 'oracle'; animate([a]); }
    // the diffusion completes a step, so it only runs right after the oracle
    function diffuse(done) {
      if (phase !== 'oracle') { done && done(); return; }
      const m = mean(a); a = a.map(v => 2 * m - v);
      steps++; phase = 'diffuse'; animate([a], done);
    }
    function step(done) {
      if (phase !== 'oracle') { a = a.slice(); a[key] = -a[key]; }
      const mid = a, m = mean(mid), next = mid.map(v => 2 * m - v);
      a = next; steps++; phase = 'diffuse';
      animate([mid, next], done);
    }
    function stopPlay() { if (playing) { clearTimeout(playing); playing = null; $('#city-play').textContent = '▶ play'; $('#city-play').classList.remove('on'); } }
    function play() {
      if (playing) { stopPlay(); return; }
      $('#city-play').textContent = '⏸ pause'; $('#city-play').classList.add('on');
      const go = () => { if (!playing) return; if (steps >= best()) { stopPlay(); return; } step(() => { if (playing) playing = setTimeout(go, 120); }); };
      playing = setTimeout(go, 0);
    }

    function draw() {
      const ctx = cv.getContext('2d'), W = cv._w, H = cv._h;
      ctx.clearRect(0, 0, W, H);
      view.k = Math.min(W / 3.3, H / 2.5); view.ox = W / 2; view.oy = H * 0.5;
      const P = camera(view);
      // floor: outline and a light grid
      ctx.strokeStyle = LINE; ctx.lineWidth = 1;
      const lines = g <= 16 ? g : 8;
      for (let i = 0; i <= lines; i++) {
        const t = -1 + 2 * i / lines;
        const [a1, b1] = [P([t, 0, -1]), P([t, 0, 1])], [a2, b2] = [P([-1, 0, t]), P([1, 0, t])];
        ctx.beginPath(); ctx.moveTo(a1[0], a1[1]); ctx.lineTo(b1[0], b1[1]); ctx.moveTo(a2[0], a2[1]); ctx.lineTo(b2[0], b2[1]); ctx.stroke();
      }
      // towers, split at the average sheet so the sheet can sit between the two halves
      const m = mean(shown), yp = m * HS, w = 0.8 / g;
      const low = [], high = [];
      for (let i = 0; i < N; i++) {
        const x = -1 + (i % g + 0.5) * 2 / g, z = -1 + (Math.floor(i / g) + 0.5) * 2 / g, h = shown[i] * HS;
        const lo = Math.min(0, h), hi = Math.max(0, h), d = P([x, 0, z])[2];
        const seg = { x, z, i, neg: h < 0, d };
        if (lo < yp) low.push({ ...seg, lo, hi: Math.min(hi, yp), top: hi <= yp });
        if (hi > yp) high.push({ ...seg, lo: Math.max(lo, yp), hi, top: true });
      }
      const box = s => {
        const base = s.neg ? C0 : C1, isKey = s.i === key;
        const col = f => isKey ? `rgb(${dim(base, f).join(',')})` : mix(dim(base, f), 0.5);
        const { x, z, lo, hi } = s;
        const c = (dx, y, dz) => P([x + dx * w, y, z + dz * w]);
        if (hi - lo > 1e-4) {
          [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([nx, nz]) => {
            if (!P.facing(nx, nz)) return;
            const q = nx ? [[nx, -1], [nx, 1]] : [[-1, nz], [1, nz]];
            poly(ctx, [c(q[0][0], lo, q[0][1]), c(q[1][0], lo, q[1][1]), c(q[1][0], hi, q[1][1]), c(q[0][0], hi, q[0][1])]);
            ctx.fillStyle = col(nx ? 0.78 : 0.88); ctx.fill();
          });
        }
        if (s.top) { poly(ctx, [c(-1, hi, -1), c(1, hi, -1), c(1, hi, 1), c(-1, hi, 1)]); ctx.fillStyle = col(1); ctx.fill(); }
      };
      low.sort((p, q) => p.d - q.d).forEach(box);
      // the average sheet: a sheet of glass the diffusion flips everything through
      const S = 1.08, corners = [[-S, yp, -S], [S, yp, -S], [S, yp, S], [-S, yp, S]].map(P);
      poly(ctx, corners); ctx.fillStyle = 'rgba(34,39,42,0.07)'; ctx.fill();
      ctx.setLineDash([5, 4]); ctx.strokeStyle = FG; ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]);
      high.sort((p, q) => p.d - q.d).forEach(box);
      const rc = corners.reduce((b, p) => (p[0] > b[0] ? p : b));
      ctx.font = '12px JetBrains Mono, monospace'; ctx.fillStyle = FG; ctx.textAlign = 'right';
      ctx.fillText('average ' + fmt(m, 3), Math.min(W - 4, rc[0]), rc[1] - 6);
      // the key
      const kx = -1 + (key % g + 0.5) * 2 / g, kz = -1 + (Math.floor(key / g) + 0.5) * 2 / g;
      const kp = P([kx, Math.max(0, shown[key] * HS) + 0.1, kz]);
      ctx.font = '16px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('🔑', kp[0], kp[1]);
      ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.textAlign = 'left';
      ctx.fillText('drag to turn', 6, H - 8);

      $('#city-or').disabled = phase === 'oracle'; $('#city-df').disabled = phase !== 'oracle';
      const p = a[key] ** 2, b = best();
      const what = phase === 'start' ? 'all equal' : phase === 'oracle' ? 'after the oracle: the key tower is underground' : `after ${steps} step${steps === 1 ? '' : 's'}`;
      $('#city-out').innerHTML = `<span class="big">P(key) = ${pct(p)}</span> · ${what}${phase !== 'oracle' && steps === b ? ' · <b>the best step</b>' : phase !== 'oracle' && steps > b ? ` · <span class="red">past the best (${b})</span>` : ''}<br>${nfmt(N)} keys: best ${b} steps, a classical search averages ${((N + 1) / 2).toLocaleString('en-US')} tries`;
    }
    orbit(cv, view, draw, [0.12, 1.45]);
    $('#city-or').onclick = () => { stopPlay(); oracle(); };
    $('#city-df').onclick = () => { stopPlay(); diffuse(); };
    $('#city-step').onclick = () => { stopPlay(); step(); };
    $('#city-play').onclick = play;
    $('#city-new').onclick = () => { newKey(); reset(); draw(); };
    $('#city-reset').onclick = () => { reset(); view.yaw = 0.62; view.pitch = 0.62; draw(); };
    const bs = $$('[data-n]', fig);
    const mark = v => bs.forEach(b => b.classList.toggle('on', b.dataset.n === String(v)));
    bs.forEach(b => b.addEventListener('click', () => { N = +b.dataset.n; g = Math.round(Math.sqrt(N)); mark(N); newKey(); reset(); draw(); }));
    mark(N);
    PYHOOKS.city = { inject: () => ({ N, key, steps }) };
    key = 9 * 16 + 10;
    reset();
    fitCanvas(cv, w => (w < 520 ? 0.95 : 0.58), draw, 520);
  })();

  // ===================================================================================
  // Demo 5 · three keys: the whole space is a sphere
  // ===================================================================================
  (() => {
    const fig = $('#sph'); if (!fig) return;
    const cv = $('#sph-cv');
    const view = { yaw: 2.05, pitch: 0.32, D: 9, k: 100, ox: 0, oy: 0 };
    // amplitudes (a0, a1, a2) are drawn at world (a0, a2, a1): the key, number 2, points up
    const W3 = a => [a[0], a[2], a[1]];
    const s = [1, 1, 1].map(x => x / Math.sqrt(3));
    const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    const norm = p => { const l = Math.hypot(...p) || 1; return p.map(x => x / l); };
    // rotate v around the unit axis u by angle t (Rodrigues)
    const rot = (v, u, t) => { const c = Math.cos(t), sn = Math.sin(t), d = dot(u, v), x = cross(u, v); return v.map((vi, i) => vi * c + x[i] * sn + u[i] * d * (1 - c)); };
    let v, shown, phase, steps, trail, stopAnim = () => {};
    function reset() { stopAnim(); v = s.slice(); shown = v.slice(); phase = 'start'; steps = 0; trail = [s.slice()]; }
    const oracleOf = p => [p[0], p[1], -p[2]];
    const diffOf = p => rot(p, s, Math.PI);   // a half-turn around s is the same as 2(s·v)s − v
    // both moves are drawn as mirrors: the tip slides straight across (along the chord) and is kept at length 1.
    // from and to both lie in the plane of s and the key axis, so the arrow never leaves the red circle.
    // (In 3D the diffusion is a half-turn around s, but inside that plane it ends exactly where this mirror does.)
    function animReflect(from, to, ms, done) {
      stopAnim = tween(ms, u => { shown = norm(from.map((x, i) => x + (to[i] - x) * u)); draw(); }, () => { shown = to; draw(); done && done(); });
    }

    function oracle() { if (phase === 'oracle') return; stopAnim(); const from = shown.slice(); v = oracleOf(v); phase = 'oracle'; animReflect(from, v, 420); }
    // the diffusion completes a step, so it only runs right after the oracle
    function diffuse() {
      if (phase !== 'oracle') return;
      stopAnim(); const from = shown.slice(); v = diffOf(v);
      steps++; trail.push(v.slice());
      phase = 'diffuse'; animReflect(from, v, 520);
    }
    function step() {
      stopAnim();
      const start = phase === 'oracle' ? null : v.slice();
      const mid = phase === 'oracle' ? v.slice() : oracleOf(v);
      v = diffOf(mid); steps++; trail.push(v.slice()); phase = 'diffuse';
      const from = shown.slice();
      if (start) animReflect(from, mid, 420, () => animReflect(mid, v, 520)); else animReflect(from, v, 520);
    }
    const upTex = mathUpdater('sph', () => tex($('#sph-tex'), `a = (${v.map(x => fmt(x, 3).replace('−', '-')).join(',\\ ')}),\\quad P(\\text{key}) = a_2^2 = ${(v[2] ** 2).toFixed(3)},\\quad \\text{steps} = ${steps}`));

    function draw() {
      const ctx = cv.getContext('2d'), W = cv._w, H = cv._h;
      ctx.clearRect(0, 0, W, H);
      view.k = Math.min(W, H) * 0.36; view.ox = W / 2; view.oy = H / 2 + 6;
      const P = camera(view);
      const circle = (u, w, n = 120) => { const pts = []; for (let i = 0; i <= n; i++) { const t = i / n * 2 * Math.PI; pts.push(P(u.map((x, j) => x * Math.cos(t) + w[j] * Math.sin(t)))); } return pts; };
      // stroke a 3D curve, fainter where it runs behind the sphere
      const curve = (pts, color, width, dashBack = true) => {
        for (let i = 1; i < pts.length; i++) {
          const back = (pts[i][2] + pts[i - 1][2]) / 2 < 0;
          ctx.strokeStyle = color; ctx.lineWidth = width; ctx.globalAlpha = back ? 0.35 : 1;
          ctx.setLineDash(back && dashBack ? [3, 4] : []);
          ctx.beginPath(); ctx.moveTo(pts[i - 1][0], pts[i - 1][1]); ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke();
        }
        ctx.globalAlpha = 1; ctx.setLineDash([]);
      };
      // sphere silhouette
      ctx.strokeStyle = LINE; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(view.ox, view.oy, view.k, 0, 2 * Math.PI); ctx.stroke();
      // the oracle's mirror: the equator disc (key amplitude = 0)
      const eq = circle([1, 0, 0], [0, 0, 1]);
      poly(ctx, eq); ctx.fillStyle = 'rgba(86,124,119,0.10)'; ctx.fill();
      curve(eq, TEAL, 1.2);
      // axes; labels are kept inside the canvas whatever the view
      ctx.font = '12px JetBrains Mono, monospace'; ctx.textAlign = 'center';
      const label = (text, x, y) => { const h = ctx.measureText(text).width / 2 + 4; ctx.fillText(text, Math.max(h, Math.min(W - h, x)), Math.max(14, Math.min(H - 20, y))); };
      [[[1, 0, 0], 'key 0'], [[0, 0, 1], 'key 1'], [[0, 1, 0], 'key 2 🔑']].forEach(([e, name]) => {
        const o = P([0, 0, 0]), t = P(e.map(x => x * 1.25));
        ctx.strokeStyle = MUTED; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(o[0], o[1]); ctx.lineTo(t[0], t[1]); ctx.stroke();
        const l = P(e.map(x => x * 1.38)); ctx.fillStyle = MUTED; label(name, l[0], l[1] + 4);
      });
      // the diffusion's axis: the starting direction s
      const sw = W3(s), sa = P(sw.map(x => -x * 1.2)), sb = P(sw.map(x => x * 1.3));
      ctx.setLineDash([6, 4]); ctx.strokeStyle = FG; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(sa[0], sa[1]); ctx.lineTo(sb[0], sb[1]); ctx.stroke(); ctx.setLineDash([]);
      const sl = P(sw.map(x => x * 1.42)); ctx.fillStyle = FG; label('start · diffusion axis', sl[0], sl[1]);
      // the Grover circle: through s and the key axis; every step stays on it
      if ($('#sph-circ').checked) {
        const kw = [0, 1, 0], wv = norm(kw.map((x, i) => x - dot(kw, sw) * sw[i]));
        curve(circle(sw, wv), RED, 1.4);
      }
      // trail and the state arrow
      trail.forEach(t => { const q = P(W3(t)); ctx.beginPath(); ctx.arc(q[0], q[1], 3, 0, 2 * Math.PI); ctx.fillStyle = '#bdb6ae'; ctx.fill(); });
      const o = P([0, 0, 0]), tip = P(W3(shown));
      ctx.strokeStyle = RED; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(o[0], o[1]); ctx.lineTo(tip[0], tip[1]); ctx.stroke();
      ctx.beginPath(); ctx.arc(tip[0], tip[1], 6, 0, 2 * Math.PI); ctx.fillStyle = RED; ctx.fill();
      // drop line to the mirror: the height is the key's amplitude
      const foot = P([W3(shown)[0], 0, W3(shown)[2]]);
      ctx.setLineDash([2, 3]); ctx.strokeStyle = RED; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(tip[0], tip[1]); ctx.lineTo(foot[0], foot[1]); ctx.stroke(); ctx.setLineDash([]);
      ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.textAlign = 'left'; ctx.fillText('drag to turn', 6, H - 8);

      const what = phase === 'start' ? 'start: all three equal' : phase === 'oracle' ? 'oracle: mirrored through the flat disc' : `diffusion: mirrored across the dashed axis, inside the red circle · ${steps} step${steps === 1 ? '' : 's'}`;
      $('#sph-or').disabled = phase === 'oracle'; $('#sph-df').disabled = phase !== 'oracle';
      $('#sph-out').innerHTML = `<span class="big">P(key) = ${pct(v[2] ** 2)}</span> · amplitudes (${v.map(x => fmt(x, 2)).join(', ')})<br>${what}`;
      upTex();
    }
    orbit(cv, view, draw, [-1.4, 1.4]);
    $('#sph-or').onclick = oracle;
    $('#sph-df').onclick = diffuse;
    $('#sph-step').onclick = step;
    $('#sph-reset').onclick = () => { reset(); view.yaw = 2.05; view.pitch = 0.32; draw(); };
    $('#sph-circ').onchange = draw;
    PYHOOKS.sph = { inject: () => ({ v: v.slice() }) };
    reset();
    fitCanvas(cv, w => (w < 520 ? 1 : 0.72), draw, 440);
  })();
})();
