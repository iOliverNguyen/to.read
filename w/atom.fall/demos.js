// Gravity inside one atom: demos. Depends on /lib/ia/figure.js ($, $$, fmt, tex, mathUpdater, setup, evtPos,
// RED, TEAL, FG, MUTED, PYHOOKS, reduceMotion). Every demo registers PYHOOKS[name] = {inject, apply}.
//
// Physics (Dobkowski et al., "Observation of quantum free fall…", arXiv:2502.14535, Eq. 2–3):
// one arm is held still, the other is launched up and falls back to where it started, over a time 2T.
// Falling arm height: z(t) = (g/2)(T² − t²), t from −T to T. Its action is S = −m g² T³ / 3, the held arm's is 0
// (we put its energy at zero; only the difference is observable), so the phase difference is Δφ = m g² T³ / (3ħ).
(() => {
  const LINE = '#d8d2cc', CARD = '#f8f7f5';
  const HBAR = 1.054571817e-34, U = 1.66053906660e-27, G = 9.81;
  const T2MAX = 2.4e-3;                       // longest flight, 2T = 2.4 ms, the paper's longest (T_h = 2T − 2T_d = 2272 µs); there the
                                              // core formula gives ~76 rad for Rb, and the kick terms of its Eq. 5 add ~7%: the ~80 rad it reports
  const MASSES = {
    n: { u: 1.008665, label: 'neutron', tex: '\\text{n}' },
    rb: { u: 86.909180, label: '⁸⁷Rb', tex: '{}^{87}\\text{Rb}' },
    cs: { u: 132.905452, label: '¹³³Cs', tex: '{}^{133}\\text{Cs}' },
    c60: { u: 720.0, label: 'C₆₀', tex: '\\text{C}_{60}' },
  };

  // ---------- small canvas helpers (same look as qubit.interference) ----------
  function fitCanvas(cv, aspect, draw, maxH = 1e9) {
    const go = () => {
      const w = cv.clientWidth || cv.parentElement.clientWidth || 360;
      const h = Math.min(maxH, Math.round(w * (typeof aspect === 'function' ? aspect(w) : aspect)));
      setup(cv, w, h); draw();
    };
    new ResizeObserver(go).observe(cv);
    go();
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
  const text = (ctx, s, x, y, { color = FG, size = 11, align = 'left', weight = '' } = {}) => {
    ctx.font = `${weight} ${size}px JetBrains Mono, monospace`; ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(s, x, y);
  };

  // ---------- the physics ----------
  const massKg = m => m * U;
  const K = mu => massKg(mu) * G * G / (3 * HBAR);              // Δφ = K · T³, in rad/s³
  const dphi = (mu, T2) => K(mu) * Math.pow(T2 / 2, 3);          // phase difference after the full flight 2T
  const peak = T2 => G * Math.pow(T2 / 2, 2) / 2;                // top of the falling arm, the same for every mass
  // falling arm at elapsed time s in [0, 2T]: height, and its phase so far (action / ħ, negative)
  function fallAt(mu, T2, s) {
    const T = T2 / 2, t = s - T;
    const z = (G / 2) * (T * T - t * t);
    const S = massKg(mu) * G * G * ((t * t * t + T * T * T) / 3 - T * T * (t + T) / 2);
    return { z, phi: S / HBAR };
  }
  const bright = d => Math.cos(d / 2) ** 2;                      // chance of the "bright" output port

  // ===================================================================================
  // Demo · hold one, drop one (the signature)
  // ===================================================================================
  (() => {
    const fig = $('#drop'); if (!fig) return;
    const cv = $('#drop-cv'), sl = $('#drop-t'), out = $('#drop-tv');
    let mass = 'rb', customU = null, T2 = 1.6e-3, s = null, stopPlay = () => {};
    const mu = () => (customU != null ? customU : MASSES[mass].u);
    const mlabel = () => (customU != null ? `${fmt(customU, customU < 10 ? 3 : 1)} u` : MASSES[mass].label);
    const elapsed = () => (s == null ? T2 : Math.min(s, T2));
    let L = null;   // layout, set in draw()

    const upTex = mathUpdater('drop', () => {
      const d = dphi(mu(), T2), T = T2 / 2;
      tex($('#drop-tex'),
        `m = ${fmt(mu(), 3)}\\,\\text{u},\\; T = ${fmt(T * 1e3, 3)}\\,\\text{ms} \\;\\Rightarrow\\; ` +
        `\\Delta\\varphi = \\frac{m g^2 T^3}{3\\hbar} = ${fmt(d, 2)}\\,\\text{rad} = ${fmt(d / (2 * Math.PI), 2)}\\text{ turns}` +
        ` \\qquad P_{\\text{bright}} = \\cos^2\\!\\tfrac{\\Delta\\varphi}{2} = ${fmt(bright(d), 3)}` +
        ` \\qquad z_{\\text{top}} = \\tfrac{g T^2}{2} = ${fmt(peak(T2) * 1e6, 2)}\\,\\mu\\text{m}`);
    });

    function draw() {
      const ctx = cv.getContext('2d'), W = cv._w, H = cv._h;
      ctx.clearRect(0, 0, W, H);
      const stack = W < 600, pad = 14;
      // regions: spacetime (top-left), arrows (top-right), fringe strip (bottom)
      const fringeH = stack ? 120 : 130;
      const topH = H - fringeH - 30;
      const st = stack ? { x: pad + 34, y: 30, w: W - 2 * pad - 34, h: topH * 0.58 - 30 }
                       : { x: pad + 34, y: 30, w: W * 0.62 - pad - 34, h: topH - 54 };
      const sR = Math.max(24, Math.min((topH * 0.42 - 80) / 2, 70));
      const ph = stack ? { cx: W / 2, cy: topH * 0.58 + 50 + sR, R: sR }
                       : { cx: W * 0.62 + (W * 0.38) / 2, cy: 30 + (topH - 30) / 2, R: Math.min((W * 0.38) / 2 - 40, (topH - 30) / 2 - 34, 84) };
      const fr = { x: pad + 34, y: H - fringeH, w: W - 2 * pad - 34, h: fringeH - 30 };
      L = { st, fr };

      // --- spacetime: height vs time, fixed scales so a longer flight visibly grows ---
      const zmax = peak(T2MAX) * 1.08;
      const X = sec => st.x + (sec / T2MAX) * st.w;
      const Y = z => st.y + st.h - (z / zmax) * st.h;
      text(ctx, '🍎 one atom, two arms', st.x - 34, 16, { weight: '600', size: 12 });
      ctx.strokeStyle = LINE; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(st.x, st.y); ctx.lineTo(st.x, st.y + st.h); ctx.lineTo(st.x + st.w, st.y + st.h); ctx.stroke();
      for (let um = 0; um * 1e-6 <= zmax; um += 2) { const y = Y(um * 1e-6); text(ctx, `${um}`, st.x - 6, y + 4, { color: MUTED, size: 10, align: 'right' }); }
      text(ctx, 'µm', st.x - 6, st.y - 6, { color: MUTED, size: 10, align: 'right' });

      const e = elapsed();
      // held arm (teal) and falling arm (red); the part not yet travelled is faint
      const path = (upto, faint) => {
        ctx.globalAlpha = faint ? 0.25 : 1;
        ctx.strokeStyle = TEAL; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(X(0), Y(0)); ctx.lineTo(X(upto), Y(0)); ctx.stroke();
        ctx.strokeStyle = RED; ctx.beginPath();
        const n = 80;
        for (let i = 0; i <= n; i++) { const t = (upto * i) / n, z = fallAt(mu(), T2, t).z; i ? ctx.lineTo(X(t), Y(z)) : ctx.moveTo(X(t), Y(z)); }
        ctx.stroke(); ctx.globalAlpha = 1;
      };
      path(T2, true); path(e, false);
      // split and recombine marks
      const mark = (sec, lbl) => { ctx.strokeStyle = FG; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(X(sec), Y(0) + 8); ctx.lineTo(X(sec), Y(0) - 8); ctx.stroke(); text(ctx, lbl, X(sec), Y(0) + 22, { color: FG, size: 10, align: 'center' }); };
      mark(0, 'split'); mark(T2, 'merge');
      // classical peak label: the same for every mass
      const zt = peak(T2);
      ctx.setLineDash([3, 3]); ctx.strokeStyle = MUTED; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(X(0), Y(zt)); ctx.lineTo(X(T2), Y(zt)); ctx.stroke(); ctx.setLineDash([]);
      const pl = `top ${fmt(zt * 1e6, 1)} µm, any mass`;
      ctx.font = '10px JetBrains Mono, monospace';
      const pw = ctx.measureText(pl).width + 8, px = Math.min(X(T2 / 2), st.x + st.w - pw / 2);
      ctx.fillStyle = CARD; ctx.fillRect(px - pw / 2, Y(zt) - 8, pw, 14);
      text(ctx, pl, px, Y(zt) + 3, { color: MUTED, size: 10, align: 'center' });
      // the atoms now, each carrying its phase arrow
      const f = fallAt(mu(), T2, e), r = 13;
      const dot = (x, y, ang, color) => {
        ctx.fillStyle = CARD; ctx.strokeStyle = LINE; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(x, y, r + 3, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
        arrow(ctx, x, y, x + r * Math.cos(ang), y - r * Math.sin(ang), color, 2);
      };
      dot(X(e), Y(0), 0, TEAL);
      dot(X(e), Y(f.z), f.phi, RED);

      // --- the two arrows, head to tail, and their sum at the merge ---
      const done = e >= T2 - 1e-12;
      const { cx: ox, cy: oy, R } = ph;
      ctx.strokeStyle = LINE; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(ox, oy, R, 0, 2 * Math.PI); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ox - R - 4, oy); ctx.lineTo(ox + R + 4, oy); ctx.moveTo(ox, oy - R - 4); ctx.lineTo(ox, oy + R + 4); ctx.stroke();
      const a1 = [0.5, 0], a2 = [0.5 * Math.cos(f.phi), 0.5 * Math.sin(f.phi)];
      arrow(ctx, ox, oy, ox + a1[0] * R, oy - a1[1] * R, TEAL, 2.4);
      const mx = ox + a1[0] * R, my = oy - a1[1] * R;
      arrow(ctx, mx, my, mx + a2[0] * R, my - a2[1] * R, RED, 2.4);
      const sum = [a1[0] + a2[0], a1[1] + a2[1]];
      if (done) {
        if (Math.hypot(...sum) > 0.02) arrow(ctx, ox, oy, ox + sum[0] * R, oy - sum[1] * R, FG, 2, [5, 4]);
        else { ctx.beginPath(); ctx.arc(ox, oy, 4.5, 0, 2 * Math.PI); ctx.fillStyle = FG; ctx.fill(); }
      }
      text(ctx, done ? `bright port: ${fmt(bright(f.phi) * 100, 0)}%` : 'merge to add them', ox, oy + R + 22, { size: 11, align: 'center', weight: '600' });
      text(ctx, 'held + falling', ox, oy - R - 10, { color: MUTED, size: 10, align: 'center' });

      // --- fringe strip: the bright-port chance vs flight time, for this mass ---
      ctx.strokeStyle = LINE; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(fr.x, fr.y); ctx.lineTo(fr.x, fr.y + fr.h); ctx.lineTo(fr.x + fr.w, fr.y + fr.h); ctx.stroke();
      text(ctx, '1', fr.x - 6, fr.y + 4, { color: MUTED, size: 10, align: 'right' });
      text(ctx, '0', fr.x - 6, fr.y + fr.h + 4, { color: MUTED, size: 10, align: 'right' });
      text(ctx, `bright port vs flight time 2T, for ${mlabel()}`, fr.x, fr.y - 8, { color: MUTED, size: 10 });
      ctx.strokeStyle = FG; ctx.lineWidth = 1.3; ctx.beginPath();
      const N = Math.max(400, Math.round(fr.w * 2));
      for (let i = 0; i <= N; i++) {
        const t2 = (T2MAX * i) / N, x = fr.x + (fr.w * i) / N, y = fr.y + fr.h - bright(dphi(mu(), t2)) * fr.h;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.stroke();
      const fx = fr.x + (T2 / T2MAX) * fr.w, fy = fr.y + fr.h - bright(dphi(mu(), T2)) * fr.h;
      ctx.strokeStyle = RED; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(fx, fr.y); ctx.lineTo(fx, fr.y + fr.h); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(fx, fy, 4.5, 0, 2 * Math.PI); ctx.fill();
      for (let ms = 0; ms <= T2MAX * 1e3 + 1e-9; ms += 0.5) text(ctx, ms.toFixed(1), fr.x + (ms / (T2MAX * 1e3)) * fr.w, fr.y + fr.h + 14, { color: MUTED, size: 10, align: 'center' });

      // --- readout ---
      const d = dphi(mu(), T2);
      out.textContent = `${fmt(T2 * 1e3, 2)} ms`;
      $('#drop-out').innerHTML =
        `<span class="big">Δφ = ${fmt(d, d < 10 ? 2 : 1)} rad</span> (${fmt(d / (2 * Math.PI), 2)} turns) · ${mlabel()} · ` +
        `the drop peaks at ${fmt(zt * 1e6, 2)} µm for every mass · bright port ${fmt(bright(d) * 100, 0)}%`;
      upTex();
    }

    // ---------- controls ----------
    const chips = $$('[data-m]', fig);
    const markChips = () => chips.forEach(b => b.classList.toggle('on', customU == null && b.dataset.m === mass));
    chips.forEach(b => b.addEventListener('click', () => { mass = b.dataset.m; customU = null; markChips(); draw(); }));
    const setT = v => { stopPlay(); s = null; T2 = Math.max(0, Math.min(T2MAX, v)); sl.value = Math.round(T2 * 1e5); draw(); };
    sl.addEventListener('input', () => setT(+sl.value / 1e5));
    $('#drop-play').onclick = () => {
      stopPlay();
      if (reduceMotion()) { s = null; draw(); return; }
      const ms = 2600, t0 = performance.now(); let stop = false;
      stopPlay = () => { stop = true; };
      const f = now => { if (stop) return; const u = Math.min(1, (now - t0) / ms); s = u * T2; draw(); if (u < 1) requestAnimationFrame(f); else s = null; };
      requestAnimationFrame(f);
    };
    $('#drop-reset').onclick = () => { mass = 'rb'; customU = null; markChips(); setT(1.6e-3); };

    // drag: on the spacetime plot scrubs the time inside one flight; on the fringe strip sets the flight time
    let drag = null;
    const onPt = ev => {
      const [px, py] = evtPos(cv, ev);
      if (drag === 'fr') setT(((px - L.fr.x) / L.fr.w) * T2MAX);
      else if (drag === 'st') { stopPlay(); s = Math.max(0, Math.min(T2, ((px - L.st.x) / L.st.w) * T2MAX)); draw(); }
    };
    cv.addEventListener('pointerdown', ev => {
      const [px, py] = evtPos(cv, ev);
      drag = py >= L.fr.y - 16 ? 'fr' : (px <= L.st.x + L.st.w + 8 && py <= L.st.y + L.st.h + 20 ? 'st' : null);
      if (!drag) return;
      cv.setPointerCapture(ev.pointerId); onPt(ev);
    });
    cv.addEventListener('pointermove', ev => { if (drag) onPt(ev); });
    const end = () => { if (drag === 'st') { s = null; draw(); } drag = null; };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    cv.tabIndex = 0;
    cv.addEventListener('keydown', ev => {
      const step = ev.shiftKey ? 1e-4 : 1e-5;
      if (ev.key === 'ArrowRight') { setT(T2 + step); ev.preventDefault(); }
      if (ev.key === 'ArrowLeft') { setT(T2 - step); ev.preventDefault(); }
    });

    PYHOOKS.drop = {
      inject: () => ({ mass_u: mu(), T2_ms: T2 * 1e3 }),
      apply: ex => {
        const m = +ex.mass_u, t = +ex.T2_ms;
        const okT = isFinite(t) && t >= 0, okM = isFinite(m) && m > 0;
        if (okT) setT(t / 1e3);
        if (okM) {
          const hit = Object.keys(MASSES).find(k => Math.abs(MASSES[k].u - m) < 1e-3);
          if (hit) { mass = hit; customU = null; } else customU = m;
          markChips(); draw();
        }
        if (okT || okM) return `mass ${mlabel()}, flight ${fmt(T2 * 1e3, 2)} ms`;
        return 'expected export = {"mass_u": atomic mass units, "T2_ms": flight time in ms}';
      },
    };
    markChips();
    sl.value = Math.round(T2 * 1e5);
    fitCanvas(cv, w => (w < 600 ? 1.75 : 0.6), draw, 640);
  })();

  // ===================================================================================
  // Demo · Einstein's elevator: drop a feather, a hammer and an apple, in a vacuum or in air, from the lab or riding along
  // ===================================================================================
  (() => {
    const fig = $('#lift'); if (!fig) return;
    const cv = $('#lift-cv');
    const H0 = 1.6;                                   // drop height, m (about Apollo 15's)
    const OBJ = [ { e: '🪶', name: 'feather', tau: 0.03 }, { e: '🔨', name: 'hammer', tau: 30 }, { e: '🍎', name: 'apple', tau: 3 } ];
    // in air each object feels a drag −v/τ (so its top speed is gτ); in a vacuum there's no drag
    let air = false, ride = false, t = 0, stop = () => {};
    // integrate once per setting, fine steps; returns z(t) tables
    const DT = 1e-3, TMAX = 2.5;
    function fall(tau) { const zs = [0]; let z = 0, v = 0; for (let i = 1; i * DT <= TMAX; i++) { const a = -G - (air ? v / tau : 0); v += a * DT; z += v * DT; zs.push(Math.max(z, -H0)); } return zs; }
    let tabs = OBJ.map(o => fall(o.tau));
    const zAt = (k, s) => tabs[k][Math.min(tabs[k].length - 1, Math.round(s / DT))];
    const landT = k => { const i = tabs[k].findIndex(z => z <= -H0); return i < 0 ? null : i * DT; };
    const upTex = mathUpdater('lift', () => {
      tex($('#lift-tex'), `h = ${fmt(H0, 1)}\\,\\text{m} \;\\Rightarrow\; t_{\\text{land}} = \\sqrt{2h/g} = ${fmt(Math.sqrt(2 * H0 / G), 3)}\\,\\text{s}` +
        (air ? `\\quad\\text{(in air: ${OBJ.map((o, k) => `${o.name}\\ ${landT(k) ? fmt(landT(k), 2) + '\\,s' : '> ' + TMAX + '\\,s'}`).join(',\\ ')})}` : '\\quad\\text{for every object}'));
    });
    function draw() {
      const ctx = cv.getContext('2d'), W = cv._w, Hh = cv._h;
      ctx.clearRect(0, 0, W, Hh);
      const top = 40, bot = Hh - 30, X0 = W * 0.18, X1 = W * 0.82;
      const frameZ = ride ? -G * t * t / 2 : 0;       // riding along: the camera falls freely from the top
      const Y = z => top + ((-(z - frameZ)) / H0) * (bot - top);
      // ground (moves up when riding along)
      const gy = Y(-H0);
      if (gy < Hh + 5) { ctx.fillStyle = '#e6e0da'; ctx.fillRect(0, gy, W, Hh - gy + 5); ctx.strokeStyle = FG; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke(); }
      // release line
      const ry = Y(0);
      ctx.setLineDash([4, 4]); ctx.strokeStyle = LINE; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, ry); ctx.lineTo(W, ry); ctx.stroke(); ctx.setLineDash([]);
      text(ctx, ride ? '📷 riding along, falling freely' : '📷 standing in the lab', 10, 18, { color: MUTED, size: 11 });
      text(ctx, air ? 'in air' : 'in a vacuum', W - 10, 18, { color: MUTED, size: 11, align: 'right' });
      OBJ.forEach((o, k) => {
        const x = X0 + ((X1 - X0) * k) / (OBJ.length - 1), y = Y(zAt(k, t));
        ctx.font = '28px serif'; ctx.textAlign = 'center'; ctx.fillText(o.e, x, y + 10);
        text(ctx, o.name, x, Math.min(Hh - 8, y + 30), { color: MUTED, size: 10, align: 'center' });
      });
      text(ctx, `t = ${fmt(t, 2)} s`, 10, Hh - 10, { color: FG, size: 11 });
      const lands = OBJ.map((o, k) => landT(k));
      $('#lift-out').innerHTML = air
        ? `In air: ${OBJ.map((o, k) => `${o.name} ${lands[k] ? fmt(lands[k], 2) + ' s' : 'still floating down'}`).join(' · ')}`
        : `In a vacuum every object lands at <span class="big">${fmt(Math.sqrt(2 * H0 / G), 2)} s</span>, whatever its mass`;
      upTex();
    }
    const setChips = () => $$('[data-lift]', fig).forEach(b => b.classList.toggle('on', (b.dataset.lift === 'air') === air && ['air', 'vac'].includes(b.dataset.lift) || (b.dataset.lift === 'ride') === ride && ['ride', 'lab'].includes(b.dataset.lift)));
    $$('[data-lift]', fig).forEach(b => b.addEventListener('click', () => {
      const v = b.dataset.lift;
      if (v === 'air' || v === 'vac') { air = v === 'air'; tabs = OBJ.map(o => fall(o.tau)); }
      else ride = v === 'ride';
      setChips(); draw();
    }));
    $('#lift-drop').onclick = () => {
      stop();
      const end = air ? Math.min(TMAX, Math.max(...OBJ.map((o, k) => landT(k) || TMAX))) : Math.sqrt(2 * H0 / G);
      if (reduceMotion()) { t = end; draw(); return; }
      const slow = 3, t0 = performance.now(); let s = false; stop = () => { s = true; };
      const f = now => { if (s) return; t = Math.min(end, (now - t0) / 1000 / slow); draw(); if (t < end) requestAnimationFrame(f); };
      requestAnimationFrame(f);
    };
    $('#lift-reset').onclick = () => { stop(); air = false; ride = false; t = 0; tabs = OBJ.map(o => fall(o.tau)); setChips(); draw(); };
    PYHOOKS.lift = { inject: () => ({ height_m: H0, in_air: air }) };
    setChips();
    fitCanvas(cv, w => (w < 600 ? 1.0 : 0.5), draw, 420);
  })();

  // ===================================================================================
  // Demo · the price of switching frames: one wave packet, seen falling with it and from the lab
  // ===================================================================================
  (() => {
    const fig = $('#frame'); if (!fig) return;
    const cv = $('#frame-cv'), sl = $('#frame-t');
    const TM = 1.5e-3, SIG = 0.8e-6, HPL = 6.62607015e-34;
    let mass = 'rb', t = 1.0e-3, stop = () => {};
    const m = () => massKg(MASSES[mass].u);
    // lab-frame phase (Eq. 1 of the paper): φ(z, t) = (m/ħ)(−g z t − g² t³ / 6), on a packet that is still in the falling frame
    const phiLab = (z, s) => (m() / HBAR) * (-G * z * s - G * G * s * s * s / 6);
    const upTex = mathUpdater('frame', () => {
      const v = G * t, lam = v > 0 ? HPL / (m() * v) : Infinity, zc = -G * t * t / 2;
      tex($('#frame-tex'), `t = ${fmt(t * 1e3, 2)}\\,\\text{ms}:\; v = g t = ${fmt(v * 1e3, 2)}\\,\\text{mm/s},\; \\lambda = \\frac{h}{m v} = ${isFinite(lam) ? fmt(lam * 1e6, 3) + '\\,\\mu\\text{m}' : '\\infty'},\; \\varphi(z_c) = \\frac{m g^2 t^3}{3\\hbar} = ${fmt(phiLab(zc, t), 2)}\\,\\text{rad}`);
    });
    function column(ctx, x0, w, top, bot, zc, phase, title) {
      const zTop = 1.5e-6, zBot = -G * TM * TM / 2 - 2.5e-6;
      const Y = z => top + ((zTop - z) / (zTop - zBot)) * (bot - top);
      text(ctx, title, x0 + w / 2, top - 12, { size: 11, align: 'center', weight: '600' });
      ctx.strokeStyle = LINE; ctx.lineWidth = 1; ctx.strokeRect(x0, top, w, bot - top);
      const cx0 = x0 + w / 2, amp = w * 0.4;
      // envelope
      ctx.setLineDash([3, 3]); ctx.strokeStyle = MUTED;
      [1, -1].forEach(sg => { ctx.beginPath(); for (let py = top; py <= bot; py++) { const z = zTop - ((py - top) / (bot - top)) * (zTop - zBot), A = Math.exp(-((z - zc) ** 2) / (2 * SIG * SIG)); const x = cx0 + sg * A * amp; py === top ? ctx.moveTo(x, py) : ctx.lineTo(x, py); } ctx.stroke(); });
      ctx.setLineDash([]);
      // real part of the wave, sampled at half-pixel steps
      ctx.strokeStyle = RED; ctx.lineWidth = 1.4; ctx.beginPath();
      for (let py = top; py <= bot; py += 0.5) {
        const z = zTop - ((py - top) / (bot - top)) * (zTop - zBot), A = Math.exp(-((z - zc) ** 2) / (2 * SIG * SIG));
        const x = cx0 + A * Math.cos(phase(z)) * amp; py === top ? ctx.moveTo(x, py) : ctx.lineTo(x, py);
      }
      ctx.stroke();
      // phase arrow at the packet's centre
      const yc = Y(zc), r = 14, ang = phase(zc);
      ctx.fillStyle = CARD; ctx.strokeStyle = LINE; ctx.beginPath(); ctx.arc(x0 + w - 22, yc, r + 3, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
      arrow(ctx, x0 + w - 22, yc, x0 + w - 22 + r * Math.cos(ang), yc - r * Math.sin(ang), RED, 2);
      return Y;
    }
    function draw() {
      const ctx = cv.getContext('2d'), W = cv._w, H = cv._h;
      ctx.clearRect(0, 0, W, H);
      const top = 34, bot = H - 26, gap = 18, w = (W - gap) / 2;
      const Yl = column(ctx, 0, w, top, bot, 0, () => 0, 'falling with it');
      column(ctx, w + gap, w, top, bot, -G * t * t / 2, z => phiLab(z, t), 'from the lab');
      // scale bar: 2 µm
      const y0 = Yl(0), y2 = Yl(-2e-6);
      ctx.strokeStyle = FG; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(8, y0); ctx.lineTo(8, y2); ctx.stroke();
      text(ctx, '2 µm', 13, (y0 + y2) / 2 + 4, { color: FG, size: 10 });
      text(ctx, `t = ${fmt(t * 1e3, 2)} ms · ${MASSES[mass].label}`, W / 2, H - 8, { color: MUTED, size: 10, align: 'center' });
      const v = G * t, lam = v > 0 ? HPL / (m() * v) : Infinity;
      $('#frame-tv').textContent = `${fmt(t * 1e3, 2)} ms`;
      $('#frame-out').innerHTML = `speed ${fmt(v * 1e3, 1)} mm/s · ripple spacing h/mv = <span class="big">${isFinite(lam) ? (lam > 1e-4 ? 'huge' : fmt(lam * 1e6, 2) + ' µm') : '∞'}</span> · lab arrow turned ${fmt(phiLab(-G * t * t / 2, t), 1)} rad`;
      upTex();
    }
    const chips = $$('[data-fm]', fig);
    const mark = () => chips.forEach(b => b.classList.toggle('on', b.dataset.fm === mass));
    chips.forEach(b => b.addEventListener('click', () => { mass = b.dataset.fm; mark(); draw(); }));
    const setT = v => { t = Math.max(0, Math.min(TM, v)); sl.value = Math.round(t * 1e5); draw(); };
    sl.addEventListener('input', () => { stop(); setT(+sl.value / 1e5); });
    $('#frame-play').onclick = () => {
      stop();
      if (reduceMotion()) { setT(TM); return; }
      const ms = 3000, t0 = performance.now(); let s = false; stop = () => { s = true; };
      const f = now => { if (s) return; const u = Math.min(1, (now - t0) / ms); setT(u * TM); if (u < 1) requestAnimationFrame(f); };
      requestAnimationFrame(f);
    };
    $('#frame-reset').onclick = () => { stop(); mass = 'rb'; mark(); setT(1.0e-3); };
    PYHOOKS.frame = {
      inject: () => ({ mass_u: MASSES[mass].u, t_ms: t * 1e3 }),
      apply: ex => { const v = +ex.t_ms; if (isFinite(v)) { setT(v / 1e3); return `time set to ${fmt(t * 1e3, 2)} ms`; } return 'expected export = {"t_ms": time in ms}'; },
    };
    mark(); sl.value = Math.round(t * 1e5);
    fitCanvas(cv, w => (w < 600 ? 1.25 : 0.62), draw, 520);
  })();

  // ===================================================================================
  // Demo · hold it wrong: the holding acceleration a (Eq. 3 of the paper), Δφ = m a (a − 2g) T³ / 3ħ
  // ===================================================================================
  (() => {
    const fig = $('#hold'); if (!fig) return;
    const cv = $('#hold-cv'), sl = $('#hold-a');
    const T2 = 1.6e-3, T = T2 / 2;
    let r = 1;                                         // a / g
    const mu = MASSES.rb.u;
    const dp = rr => Math.abs(massKg(mu) * (rr * G) * (rr * G - 2 * G) * T ** 3 / (3 * HBAR));
    const extra = rr => massKg(mu) * ((rr - 1) * G) ** 2 * T ** 3 / (3 * HBAR);
    const upTex = mathUpdater('hold', () => {
      tex($('#hold-tex'), `a = ${fmt(r, 3)}\\,g:\\quad |\\Delta\\varphi| = \\frac{m\\,a\\,|a - 2g|\\,T^3}{3\\hbar} = ${fmt(dp(r), 3)}\\,\\text{rad},\\qquad \\frac{m (a - g)^2 T^3}{3\\hbar} = ${extra(r) < 0.01 ? extra(r).toExponential(2) : fmt(extra(r), 3)}\\,\\text{rad}`);
    });
    function draw() {
      const ctx = cv.getContext('2d'), W = cv._w, H = cv._h;
      ctx.clearRect(0, 0, W, H);
      const L = 44, R = W - 14, top = 24, bot = H - 34;
      const X = rr => L + (rr / 2) * (R - L), max = dp(1) * 1.1, Y = v => bot - (v / max) * (bot - top);
      ctx.strokeStyle = LINE; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(L, top); ctx.lineTo(L, bot); ctx.lineTo(R, bot); ctx.stroke();
      for (let k = 0; k <= 4; k++) text(ctx, `${(k / 2).toFixed(1)}g`, X(k / 2), bot + 16, { color: MUTED, size: 10, align: 'center' });
      text(ctx, 'holding acceleration a', R, bot + 30, { color: MUTED, size: 10, align: 'right' });
      for (let v = 0; v <= max; v += 5) text(ctx, `${v}`, L - 6, Y(v) + 4, { color: MUTED, size: 10, align: 'right' });
      text(ctx, '|Δφ| rad', L - 6, top - 10, { color: MUTED, size: 10, align: 'right' });
      ctx.strokeStyle = FG; ctx.lineWidth = 1.6; ctx.beginPath();
      for (let i = 0; i <= 400; i++) { const rr = (2 * i) / 400, x = X(rr), y = Y(dp(rr)); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.stroke();
      // the experiment's point
      ctx.setLineDash([3, 3]); ctx.strokeStyle = TEAL; ctx.beginPath(); ctx.moveTo(X(1), Y(dp(1))); ctx.lineTo(X(1), bot); ctx.stroke(); ctx.setLineDash([]);
      text(ctx, 'held exactly (a = g)', X(1), Y(dp(1)) - 10, { color: TEAL, size: 10, align: 'center' });
      ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(X(r), Y(dp(r)), 5, 0, 2 * Math.PI); ctx.fill();
      $('#hold-av').textContent = `${fmt(r, 2)} g`;
      const what = r < 0.005 ? 'no hold: both arms fall together, nothing to compare' : r > 1.995 ? 'pushed up at g: the mirror image of free fall, again nothing' : Math.abs(r - 1) < 0.005 ? 'the experiment: one arm still, one in free fall' : `a mistuned hold: ${fmt(extra(r), extra(r) < 0.1 ? 4 : 2)} rad less than at a = g`;
      $('#hold-out').innerHTML = `<span class="big">|Δφ| = ${fmt(dp(r), 2)} rad</span> · ${what}`;
      upTex();
    }
    sl.addEventListener('input', () => { r = +sl.value / 100; draw(); });
    $$('[data-ha]', fig).forEach(b => b.addEventListener('click', () => { r = +b.dataset.ha; sl.value = Math.round(r * 100); draw(); }));
    $('#hold-reset').onclick = () => { r = 1; sl.value = 100; draw(); };
    PYHOOKS.hold = { inject: () => ({ a_over_g: r }) };
    fitCanvas(cv, w => (w < 600 ? 0.75 : 0.42), draw, 340);
  })();

  // typeset the page's static math (prose, captions, drawers) once, after the scripts have run
  document.addEventListener('DOMContentLoaded', () => {
    if (window.renderMathInElement) window.renderMathInElement(document.body, {
      delimiters: [{ left: '$$', right: '$$', display: true }, { left: '\\(', right: '\\)', display: false }],
      ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'], throwOnError: false,
    });
    if (typeof fitMathSoon === 'function') fitMathSoon();
  });
})();
