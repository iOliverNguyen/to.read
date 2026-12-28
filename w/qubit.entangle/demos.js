// Entanglement and circuits: 2D demos (two arrows, circuit builder, the 75% game, memory wall) and shared helpers.
// Depends on /lib/ia/figure.js ($, $$, fmt, tex, mathUpdater, setup, evtPos, RED, TEAL, FG, MUTED, PYHOOKS,
// reduceMotion, nfmt). space.js (the two spheres) uses window.QE.
(() => {
  const LINE = '#d8d2cc';
  const MONO = '12px JetBrains Mono, monospace';
  const pc = (p, d = 0) => (p * 100).toFixed(d) + '%';
  const texNum = (v, d = 3) => fmt(v, d).replace('−', '-');

  // canvas sized to its css width; aspect can depend on the width (taller on phones)
  function fitCanvas(cv, aspect, draw, maxH = 1e9) {
    const go = () => { const w = cv.clientWidth || cv.parentElement.clientWidth || 360; const h = Math.min(maxH, Math.round(w * (typeof aspect === 'function' ? aspect(w) : aspect))); setup(cv, w, h); draw(); };
    new ResizeObserver(() => go()).observe(cv);
    go();
  }
  function tween(ms, step, done) {
    if (reduceMotion()) { step(1); done && done(); return () => {}; }
    const t0 = performance.now(); let stop = false;
    const f = now => { if (stop) return; const u = Math.min(1, (now - t0) / ms); step(u < 1 ? 1 - Math.pow(1 - u, 3) : 1); if (u < 1) requestAnimationFrame(f); else done && done(); };
    requestAnimationFrame(f);
    return () => { stop = true; };
  }
  // one qubit's own arrow (x, z) from a real n-qubit state; wire 0 is the leftmost bit
  function reduced(a, n, w) {
    const m = 1 << (n - 1 - w); let x = 0, z = 0;
    for (let i = 0; i < a.length; i++) { if (i & m) z -= a[i] * a[i]; else { z += a[i] * a[i]; x += 2 * a[i] * a[i | m]; } }
    return [x, z];
  }
  const ket = (i, n) => i.toString(2).padStart(n, '0');
  const ketSum = (a, n) => {
    const t = []; a.forEach((v, i) => { if (Math.abs(v) > 1e-9) t.push(`${t.length ? (v < 0 ? ' − ' : ' + ') : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)}|${ket(i, n)}⟩`); });
    return t.join('');
  };
  const ketTex = (a, n) => {
    const t = []; a.forEach((v, i) => { if (Math.abs(v) > 1e-9) t.push(`${t.length ? (v < 0 ? ' - ' : ' + ') : v < 0 ? '-' : ''}${Math.abs(v).toFixed(3)}\\,|${ket(i, n)}\\rangle`); });
    return t.join('');
  };
  function sample(a) { let u = Math.random(), i = 0; while (i < a.length - 1 && u >= a[i] * a[i]) { u -= a[i] * a[i]; i++; } return i; }
  window.QE = { tween, fitCanvas, reduced, sample, LINE, pc, texNum };

  // amplitude bars with ket labels; zero line in the middle
  function drawBars(ctx, x0, y0, W, H, amps, n, o = {}) {
    const N = amps.length, bot = 18, top = o.counts ? 16 : 6;
    const zy = y0 + top + (H - top - bot) / 2, s = (H - top - bot) / 2;
    const bw = W / N, gap = Math.min(6, bw * 0.25);
    ctx.strokeStyle = LINE; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0, zy + 0.5); ctx.lineTo(x0 + W, zy + 0.5); ctx.stroke();
    const fs = N > 8 ? 9 : 11;
    ctx.font = `${fs}px JetBrains Mono, monospace`; ctx.textAlign = 'center';
    amps.forEach((a, i) => {
      const x = x0 + i * bw + gap / 2, w = Math.max(1, bw - gap), h = Math.max(-1, Math.min(1, a)) * s;
      ctx.fillStyle = a >= 0 ? RED : TEAL; ctx.globalAlpha = 0.75;
      ctx.fillRect(x, h >= 0 ? zy - h : zy, w, Math.abs(h)); ctx.globalAlpha = 1;
      if (o.sel === i) { ctx.strokeStyle = FG; ctx.lineWidth = 1.5; ctx.strokeRect(x - 1, Math.min(zy - h, zy) - 1, w + 2, Math.abs(h) + 2); }
      ctx.fillStyle = MUTED; ctx.fillText(ket(i, n), x0 + (i + 0.5) * bw, y0 + H - 4);
      if (o.counts) { ctx.fillStyle = RED; ctx.fillText(String(o.counts[i]), x0 + (i + 0.5) * bw, y0 + 11); }
    });
    return { zy, s, bw };
  }
  // a qubit's own arrow on a circle (the x-z slice of its Bloch sphere)
  function drawDial(ctx, cx, cy, R, v, label, o = {}) {
    ctx.strokeStyle = LINE; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI); ctx.stroke();
    ctx.lineWidth = 1; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R); ctx.stroke(); ctx.setLineDash([]);
    ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.textAlign = 'center';
    if (!o.small) { ctx.fillText('|0⟩', cx, cy - R - 5); ctx.fillText('|1⟩', cx, cy + R + 13); }
    const L = Math.hypot(v[0], v[1]), tx = cx + v[0] * R, ty = cy - v[1] * R;
    ctx.strokeStyle = RED; ctx.fillStyle = RED; ctx.lineWidth = o.small ? 2 : 2.6;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(tx, ty); ctx.stroke();
    ctx.beginPath(); ctx.arc(tx, ty, o.small ? 2.5 : 4, 0, 2 * Math.PI); ctx.fill();
    if (L < 0.03) { ctx.strokeStyle = RED; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, cy, o.small ? 4 : 6, 0, 2 * Math.PI); ctx.stroke(); }
    if (label) { ctx.fillStyle = FG; ctx.font = MONO; ctx.fillText(label, cx, cy + R + (o.small ? 14 : 30)); }
  }

  // ===================================================================================
  // Demo 1 · two arrows make four bars
  // ===================================================================================
  (() => {
    const fig = $('#two'); if (!fig) return;
    const cv = $('#two-cv');
    let a, geo = {}, drag = null, sel = -1;
    const prod = (pa, pb) => { const A = [Math.cos(pa / 2), Math.sin(pa / 2)], B = [Math.cos(pb / 2), Math.sin(pb / 2)]; return [A[0] * B[0], A[0] * B[1], A[1] * B[0], A[1] * B[1]]; };
    const P0 = [Math.PI / 3, 0];
    a = prod(...P0);
    const det = () => a[0] * a[3] - a[1] * a[2];
    const angleOf = v => Math.atan2(v[0], v[1]);
    const upTex = mathUpdater('two', () => tex($('#two-tex'), `a_{00}a_{11} - a_{01}a_{10} = (${texNum(a[0])})(${texNum(a[3])}) - (${texNum(a[1])})(${texNum(a[2])}) = ${texNum(det())},\\quad C = ${Math.abs(2 * det()).toFixed(3)}`));
    function layout(W, H) {
      if (W < 520) { const R = Math.min(W / 6, 52); return { dials: [[W * 0.27, 26 + R, R], [W * 0.73, 26 + R, R]], bars: [8, 2 * R + 80, W - 16, H - 2 * R - 86] }; }
      const R = Math.min(H / 3.2, 62);
      return { dials: [[R + 24, H / 2 - 6, R], [3 * R + 64, H / 2 - 6, R]], bars: [4 * R + 110, 10, W - 4 * R - 118, H - 20] };
    }
    function draw() {
      const ctx = cv.getContext('2d'), W = cv._w, H = cv._h;
      ctx.clearRect(0, 0, W, H);
      geo = layout(W, H);
      geo.dials.forEach(([cx, cy, R], q) => drawDial(ctx, cx, cy, R, reduced(a, 2, q), q ? "Minh's qubit" : "Linh's qubit"));
      const [bx, by, bw, bh] = geo.bars;
      geo.bg = drawBars(ctx, bx, by, bw, bh, a, 2, { sel });
      const d = det(), C = Math.abs(2 * d);
      $('#two-out').innerHTML = C < 0.005
        ? `<span class="big">two separate arrows</span> · a₀₀·a₁₁ − a₀₁·a₁₀ = 0`
        : `<span class="big">entangled</span> · a₀₀·a₁₁ − a₀₁·a₁₀ = ${fmt(d, 3)}: no two arrows make these bars · each arrow's length ${Math.sqrt(Math.max(0, 1 - C * C)).toFixed(2)}`;
      upTex();
    }
    function setBar(i, v) {
      v = Math.max(-1, Math.min(1, v));
      const rest = a.reduce((s, x, j) => s + (j === i ? 0 : x * x), 0), want = 1 - v * v;
      if (rest < 1e-9) a = a.map((x, j) => (j === i ? v : Math.sqrt(want / 3)));
      else { const k = Math.sqrt(want / rest); a = a.map((x, j) => (j === i ? v : x * k)); }
    }
    cv.tabIndex = 0;
    cv.addEventListener('pointerdown', e => {
      drag = null;
      const [x, y] = evtPos(cv, e);
      const q = geo.dials.findIndex(([cx, cy, R]) => Math.hypot(x - cx, y - cy) < R + 14);
      if (q >= 0) drag = { dial: q };
      else { const [bx, by, bw, bh] = geo.bars; if (x >= bx && x <= bx + bw && y >= by && y <= by + bh) drag = { bar: Math.min(3, Math.floor((x - bx) / (bw / 4))) }; }
      if (!drag) return;
      try { cv.setPointerCapture(e.pointerId); } catch (_) {} move(e);
    });
    function move(e) {
      if (!drag) return;
      const [x, y] = evtPos(cv, e);
      if (drag.dial != null) {
        const [cx, cy] = geo.dials[drag.dial], phi = Math.atan2(x - cx, cy - y);
        const other = reduced(a, 2, 1 - drag.dial), po = Math.hypot(...other) > 0.03 ? angleOf(other) : 0;
        a = drag.dial === 0 ? prod(phi, po) : prod(po, phi); sel = -1;
      } else { sel = drag.bar; setBar(drag.bar, (geo.bg.zy - y) / geo.bg.s); }
      draw();
    }
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', () => { drag = null; });
    cv.addEventListener('pointercancel', () => { drag = null; });
    cv.addEventListener('keydown', e => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') sel = ((sel < 0 ? 0 : sel) + (e.key === 'ArrowRight' ? 1 : 3)) % 4;
      else { if (sel < 0) sel = 0; setBar(sel, a[sel] + (e.key === 'ArrowUp' ? 0.05 : -0.05)); }
      draw();
    });
    $('#two-reset').onclick = () => { a = prod(...P0); sel = -1; draw(); };
    $('#two-bell').onclick = () => { a = [Math.SQRT1_2, 0, 0, Math.SQRT1_2]; sel = -1; draw(); };
    PYHOOKS.two = {
      inject: () => ({ amps: a.slice() }),
      apply: ex => {
        const v = Array.isArray(ex.amps) ? ex.amps.map(Number) : [];
        const L = Math.hypot(...v);
        if (v.length !== 4 || !v.every(isFinite) || L < 1e-9) return 'expected export = {"amps": [a00, a01, a10, a11]}, not all zero';
        a = v.map(x => x / L); sel = -1; draw();
        return `bars set to ${a.map(x => fmt(x, 2)).join(', ')}`;
      },
    };
    fitCanvas(cv, w => (w < 520 ? 0.95 : 0.36), draw, 340);
  })();

  // ===================================================================================
  // Demo 2 · a circuit you build
  // ===================================================================================
  (() => {
    const fig = $('#cb'); if (!fig) return;
    const COLS = 8, LW = 56, CW = 50, RH = 46, AW = 64;
    let n = 2, gates = [], pick = 'H', upto = COLS, counts = null, focusCell = [0, 0];
    const box = $('#cb-svg'), cv = $('#cb-bars'), up = $('#cb-upto');
    const span = g => (g.type === 'CNOT' ? [Math.min(g.wire, g.target), Math.max(g.wire, g.target)] : [g.wire, g.wire]);
    const covers = (g, col, w) => g.col === col && w >= span(g)[0] && w <= span(g)[1];
    function simulate(limit = upto) {
      const N = 1 << n; let v = new Array(N).fill(0); v[0] = 1;
      gates.slice().sort((p, q) => p.col - q.col || p.wire - q.wire).forEach(g => {
        if (g.col >= limit) return;
        const m = 1 << (n - 1 - g.wire);
        if (g.type === 'CNOT') { const mt = 1 << (n - 1 - g.target); for (let i = 0; i < N; i++) if ((i & m) && !(i & mt)) { const t = v[i]; v[i] = v[i | mt]; v[i | mt] = t; } return; }
        for (let i = 0; i < N; i++) {
          if (i & m) continue;
          const p = v[i], q = v[i | m];
          if (g.type === 'H') { v[i] = (p + q) / Math.SQRT2; v[i | m] = (p - q) / Math.SQRT2; }
          else if (g.type === 'X') { v[i] = q; v[i | m] = p; }
          else if (g.type === 'Z') { v[i | m] = -q; }
        }
      });
      return v;
    }
    function place(type, w, col) {
      const g = { type, wire: w, col };
      if (type === 'CNOT') g.target = w + 1 < n ? w + 1 : w - 1;
      const [lo, hi] = span(g);
      gates = gates.filter(h => !(h.col === col && span(h)[1] >= lo && span(h)[0] <= hi));
      gates.push(g);
    }
    function clickCell(w, col) {
      const g = gates.find(h => covers(h, col, w));
      if (g) {
        if (g.type === 'CNOT' && w === g.target && n > 2) {
          // move the target to the next other wire, keeping the column free of clashes
          let t = g.target;
          do { t = (t + 1) % n; } while (t === g.wire);
          const ng = { ...g, target: t }, [lo, hi] = span(ng);
          gates = gates.filter(h => h === g || !(h.col === col && span(h)[1] >= lo && span(h)[0] <= hi));
          g.target = t;
        } else gates = gates.filter(h => h !== g);
      } else place(pick, w, col);
      counts = null; render();
    }
    function cellText(w, c) {
      const g = gates.find(h => covers(h, c, w));
      if (!g) return `empty, Enter places ${pick}`;
      if (g.type !== 'CNOT') return `${g.type} gate, Enter removes it`;
      return w === g.wire ? 'CNOT control, Enter removes it' : w === g.target ? `CNOT target${n > 2 ? ', Enter moves it' : ', Enter removes it'}` : 'under a CNOT';
    }
    function render() {
      const W = LW + COLS * CW + AW, H = n * RH + 12;
      const vNow = simulate(), y = w => 26 + w * RH, xc = c => LW + c * CW + CW / 2;
      let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="A circuit with ${n} wires and ${gates.length} gates.">`;
      s += `<g font-family="JetBrains Mono, monospace">`;
      for (let w = 0; w < n; w++) {
        s += `<text x="4" y="${y(w) + 4}" font-size="12" fill="#6b6b6b">q${w} |0⟩</text>`;
        s += `<line x1="${LW}" y1="${y(w)}" x2="${LW + COLS * CW}" y2="${y(w)}" stroke="#22272a" stroke-width="1.2"/>`;
      }
      for (let c = 0; c < COLS; c++) if (c >= upto) s += `<rect x="${LW + c * CW}" y="4" width="${CW}" height="${H - 8}" fill="#f2f0ee" opacity="0.7"/>`;
      if (upto < COLS) s += `<line x1="${LW + upto * CW}" y1="4" x2="${LW + upto * CW}" y2="${H - 4}" stroke="#cc2a41" stroke-width="1.5" stroke-dasharray="4 3"/>`;
      gates.forEach(g => {
        const op = g.col >= upto ? 0.35 : 1, x = xc(g.col);
        if (g.type === 'CNOT') {
          s += `<g opacity="${op}"><line x1="${x}" y1="${y(g.wire)}" x2="${x}" y2="${y(g.target)}" stroke="#22272a" stroke-width="1.5"/>`;
          s += `<circle cx="${x}" cy="${y(g.wire)}" r="5" fill="#22272a"/>`;
          s += `<circle cx="${x}" cy="${y(g.target)}" r="11" fill="#f8f7f5" stroke="#22272a" stroke-width="1.5"/>`;
          s += `<line x1="${x - 11}" y1="${y(g.target)}" x2="${x + 11}" y2="${y(g.target)}" stroke="#22272a" stroke-width="1.5"/><line x1="${x}" y1="${y(g.target) - 11}" x2="${x}" y2="${y(g.target) + 11}" stroke="#22272a" stroke-width="1.5"/></g>`;
        } else {
          s += `<g opacity="${op}"><rect x="${x - 16}" y="${y(g.wire) - 16}" width="32" height="32" rx="5" fill="#f8f7f5" stroke="#22272a" stroke-width="1.5"/>`;
          s += `<text x="${x}" y="${y(g.wire) + 5}" text-anchor="middle" font-size="15" font-weight="600" fill="${g.type === 'H' ? '#cc2a41' : '#22272a'}">${g.type}</text></g>`;
        }
      });
      // hit areas; one of them is in the tab order at a time (the arrow keys move it)
      for (let w = 0; w < n; w++) for (let c = 0; c < COLS; c++) {
        const here = w === focusCell[0] && c === focusCell[1];
        s += `<rect class="cell" data-cell="${w},${c}" tabindex="${here ? 0 : -1}" role="button" aria-label="wire q${w}, column ${c + 1}: ${cellText(w, c)}" x="${LW + c * CW}" y="${y(w) - RH / 2}" width="${CW}" height="${RH}" fill="transparent"/>`;
      }
      // each qubit's own arrow, at the end of its wire
      for (let w = 0; w < n; w++) {
        const [rx, rz] = reduced(vNow, n, w), cx = LW + COLS * CW + AW / 2, cy = y(w), R = 15;
        s += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="#f8f7f5" stroke="#d8d2cc" stroke-width="1.5"/>`;
        const L = Math.hypot(rx, rz);
        if (L > 0.03) s += `<line x1="${cx}" y1="${cy}" x2="${cx + rx * R}" y2="${cy - rz * R}" stroke="#cc2a41" stroke-width="2.2"/><circle cx="${cx + rx * R}" cy="${cy - rz * R}" r="2.5" fill="#cc2a41"/>`;
        else s += `<circle cx="${cx}" cy="${cy}" r="3.5" fill="none" stroke="#cc2a41" stroke-width="1.2"/>`;
      }
      s += `</g></svg>`;
      box.innerHTML = s;
      drawState();
    }
    const upTex = mathUpdater('cb', () => tex($('#cb-tex'), `|\\psi\\rangle = ${ketTex(simulate(), n) || '0'}`));
    function drawState() {
      const v = simulate(), ctx = cv.getContext('2d'), W = cv._w, H = cv._h;
      if (!W) return;
      ctx.clearRect(0, 0, W, H);
      drawBars(ctx, 0, 0, W, H, v, n, { counts });
      $('#cb-uptov').textContent = upto === COLS ? 'all' : String(upto);
      const arrows = []; for (let w = 0; w < n; w++) arrows.push(Math.hypot(...reduced(v, n, w)));
      const gone = arrows.map((L, w) => (L < 0.03 ? `q${w}` : null)).filter(Boolean), part = arrows.map((L, w) => (L >= 0.03 && L < 0.97 ? `q${w}` : null)).filter(Boolean);
      const lines = [`<span class="big">${ketSum(v, n)}</span>`];
      lines.push(gone.length || part.length ? `${gone.length ? `no arrow of its own: ${gone.join(', ')}` : ''}${gone.length && part.length ? ' · ' : ''}${part.length ? `shorter arrow: ${part.join(', ')}` : ''} → entangled` : 'every qubit has a full-length arrow: no entanglement');
      if (counts) lines.push(`measured 1,000 times: ${counts.map((c, i) => (c ? `${ket(i, n)} ×${c}` : null)).filter(Boolean).join(' · ')}`);
      $('#cb-out').innerHTML = lines.join('<br>');
      upTex();
    }
    // tap a gate, then a spot; or drag a gate onto a spot
    const pal = $$('[data-g]', fig);
    const markPick = () => pal.forEach(b => b.classList.toggle('on', b.dataset.g === pick));
    let ghost = null, dragFrom = null;
    pal.forEach(b => {
      b.addEventListener('pointerdown', e => { dragFrom = { g: b.dataset.g, x: e.clientX, y: e.clientY, moved: false }; try { b.setPointerCapture(e.pointerId); } catch (_) {} });
      b.addEventListener('pointermove', e => {
        if (!dragFrom) return;
        if (!dragFrom.moved && Math.hypot(e.clientX - dragFrom.x, e.clientY - dragFrom.y) < 6) return;
        dragFrom.moved = true;
        if (!ghost) { ghost = document.createElement('div'); ghost.className = 'cb-ghost'; ghost.textContent = dragFrom.g; document.body.appendChild(ghost); }
        ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px';
      });
      b.addEventListener('pointerup', e => {
        const d = dragFrom; dragFrom = null;
        if (ghost) { ghost.remove(); ghost = null; }
        if (!d) return;
        pick = d.g; markPick();
        if (!d.moved) return;
        const el = document.elementFromPoint(e.clientX, e.clientY), cell = el && el.closest && el.closest('[data-cell]');
        if (cell) { const [w, c] = cell.dataset.cell.split(',').map(Number); place(d.g, w, c); counts = null; render(); }
      });
      b.addEventListener('pointercancel', () => { dragFrom = null; if (ghost) { ghost.remove(); ghost = null; } });
      // Enter and Space on a focused button fire click (no pointer events): select the gate
      b.addEventListener('click', () => { pick = b.dataset.g; markPick(); render(); });
    });
    const focusAt = (w, c) => {
      focusCell = [w, c];
      $$('[data-cell]', box).forEach(r => r.setAttribute('tabindex', '-1'));
      const el = box.querySelector(`[data-cell="${w},${c}"]`);
      if (el) { el.setAttribute('tabindex', '0'); el.focus(); }
    };
    box.addEventListener('keydown', e => {
      const cell = e.target.closest && e.target.closest('[data-cell]'); if (!cell) return;
      const [w, c] = cell.dataset.cell.split(',').map(Number);
      const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
      if (d) { e.preventDefault(); focusAt(Math.max(0, Math.min(n - 1, w + d[0])), Math.max(0, Math.min(COLS - 1, c + d[1]))); return; }
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); focusCell = [w, c]; clickCell(w, c); focusAt(w, c); }
    });
    box.addEventListener('click', e => { const cell = e.target.closest('[data-cell]'); if (cell) { const [w, c] = cell.dataset.cell.split(',').map(Number); clickCell(w, c); } });
    const qs = $$('[data-q]', fig);
    const markQ = () => qs.forEach(b => b.classList.toggle('on', +b.dataset.q === n));
    qs.forEach(b => b.addEventListener('click', () => { n = +b.dataset.q; gates = gates.filter(g => span(g)[1] < n); counts = null; focusCell = [Math.min(focusCell[0], n - 1), focusCell[1]]; markQ(); render(); }));
    up.oninput = () => { upto = +up.value; counts = null; render(); };
    const preset = list => { gates = []; list.forEach(([t, w, c, tg]) => { const g = { type: t, wire: w, col: c }; if (t === 'CNOT') g.target = tg; gates.push(g); }); upto = COLS; up.value = COLS; counts = null; render(); };
    $('#cb-bell').onclick = () => preset([['H', 0, 0], ['CNOT', 0, 1, 1]]);
    $('#cb-ghz').onclick = () => { if (n < 3) { n = 3; markQ(); } const l = [['H', 0, 0]]; for (let w = 0; w + 1 < n; w++) l.push(['CNOT', w, w + 1, w + 1]); preset(l); };
    $('#cb-hh').onclick = () => preset([['H', 0, 0], ['H', 0, 1]]);
    $('#cb-clear').onclick = () => preset([]);
    $('#cb-meas').onclick = () => { const v = simulate(), c = new Array(v.length).fill(0); for (let r = 0; r < 1000; r++) c[sample(v)]++; counts = c; drawState(); };
    PYHOOKS.cb = { inject: () => ({ n, gates: gates.map(g => ({ ...g, target: g.type === 'CNOT' ? g.target : -1 })), upto }) };
    markPick(); markQ();
    preset([['H', 0, 0], ['CNOT', 0, 1, 1]]);
    fitCanvas(cv, w => (w < 520 ? 0.45 : 0.26), drawState, 220);
  })();

  // ===================================================================================
  // Demo 5 · the memory wall
  // ===================================================================================
  (() => {
    const fig = $('#wall'); if (!fig) return;
    const cv = $('#wall-cv'), sl = $('#wall-n'), MAX = 300;
    const log2B = n => n + 4;                 // bytes = 16 · 2^n
    const MARKS = [
      { n: 30, label: 'a laptop (16 GiB)', at: 'about what a laptop holds', past: 'past a laptop' },
      { n: 37, label: 'a big server (2 TiB)', at: 'about what a big server holds', past: 'past a big server' },
      { n: 73, label: 'data the world creates in a year (~10²³ B)', at: 'about the data the world creates in a year', past: 'past the data the world creates in a year' },
      { n: 266, label: 'atoms in the universe (~10⁸⁰), as amplitudes', at: 'about as many amplitudes as atoms in the universe', past: 'more amplitudes than atoms in the universe' },
    ];
    const UNITS = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB', 'EiB', 'ZiB', 'YiB'];
    function bytesText(n) {
      const l = log2B(n), u = Math.floor(l / 10);
      if (u < UNITS.length) return `${nfmt(2 ** (l - 10 * u))} ${UNITS[u]}`;
      const e = l * Math.log10(2), k = Math.floor(e);
      return `about ${(10 ** (e - k)).toFixed(1)} × 10^${k} bytes`;
    }
    const upTex = mathUpdater('wall', () => { const n = +sl.value, e = (log2B(n) * Math.log10(2)); tex($('#wall-tex'), `n = ${n}:\\quad 16 \\cdot 2^{${n}} = 2^{${log2B(n)}} \\approx ${(10 ** (e - Math.floor(e))).toFixed(2)} \\times 10^{${Math.floor(e)}}\\ \\text{bytes}`); });
    function draw() {
      const n = +sl.value, ctx = cv.getContext('2d'), W = cv._w, H = cv._h;
      ctx.clearRect(0, 0, W, H);
      const l = 12, r = 12, base = H - 26, X = k => l + (k / MAX) * (W - l - r);
      // the filled part: everything up to n qubits
      ctx.fillStyle = 'rgba(204,42,65,0.14)'; ctx.fillRect(X(0), base - 14, X(n) - X(0), 14);
      ctx.fillStyle = RED; ctx.fillRect(X(n) - 1.5, base - 26, 3, 26);
      ctx.strokeStyle = FG; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(X(0), base + 0.5); ctx.lineTo(X(MAX), base + 0.5); ctx.stroke();
      ctx.font = '10px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.textAlign = 'center';
      [0, 50, 100, 150, 200, 250, 300].forEach(k => { ctx.fillRect(X(k), base, 1, 4); ctx.fillText(String(k), X(k), base + 15); });
      ctx.textAlign = 'right'; ctx.fillText('qubits →', W - r, base + 25 > H ? base + 15 : base + 25);
      // landmarks, on staggered rows so the labels never overlap
      ctx.font = '11px JetBrains Mono, monospace';
      const rows = [];
      MARKS.forEach(m => {
        const x = X(m.n), tw = ctx.measureText(m.label).width;
        let left = x - 2, align = 'left';
        if (left + tw > W - r) { left = x + 2 - tw; align = 'right'; }
        let row = 0; while (rows[row] && rows[row].some(([a, b]) => left < b + 8 && left + tw > a - 8)) row++;
        (rows[row] = rows[row] || []).push([left, left + tw]);
        const ty = base - 40 - row * 26;
        ctx.strokeStyle = m.n <= n ? RED : MUTED; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(x, base); ctx.lineTo(x, ty + 4); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = m.n <= n ? RED : MUTED; ctx.textAlign = align; ctx.fillText(m.label, align === 'left' ? x + 2 : x - 2, ty);
      });
      $('#wall-nv').textContent = n;
      const amps = n <= 52 ? nfmt(2 ** n) : `about ${(10 ** ((n * Math.log10(2)) % 1)).toFixed(1)} × 10^${Math.floor(n * Math.log10(2))}`;
      const passed = MARKS.filter(m => m.n <= n).pop();
      $('#wall-out').innerHTML = `<span class="big">${n} qubit${n === 1 ? '' : 's'}: ${bytesText(n)}</span><br>${amps} amplitude${n === 0 ? '' : 's'}, 16 bytes each${passed ? ` · ${passed.n === n ? passed.at : passed.past}` : ''}`;
      upTex();
    }
    sl.oninput = draw;
    $('#wall-reset').onclick = () => { sl.value = 30; draw(); };
    PYHOOKS.wall = { inject: () => ({ n: +sl.value }) };
    fitCanvas(cv, w => (w < 520 ? 0.62 : 0.24), draw, 230);
  })();

  // ===================================================================================
  // Demo 4 · the 75% game (CHSH): an agreed plan against a Bell pair
  // ===================================================================================
  (() => {
    const fig = $('#chsh'); if (!fig) return;
    const cv = $('#chsh-cv'), out = $('#chsh-out'), grid = $('#chsh-grid');
    // a plan: what a player answers for input bit 0 and for input bit 1
    const PLANS = [
      { label: 'always 0', ans: [0, 0] }, { label: 'always 1', ans: [1, 1] },
      { label: 'my bit', ans: [0, 1] }, { label: 'flip my bit', ans: [1, 0] },
    ];
    const QBEST = Math.cos(Math.PI / 8) ** 2;   // 0.8536
    const ANG = ['a0', 'a1', 'b0', 'b1'].map(k => $(`#chsh-${k}`));
    let mode = 'c', pa = 2, pb = 0, wins = 0, n = 0, hist = [], last = null, stopAnim = null;

    const deg = () => ANG.map(s => +s.value);
    const rad = d => d * Math.PI / 180;
    const fmtDeg = d => `${d < 0 ? '−' : ''}${Math.abs(d)}°`;
    const target = (x, y) => x & y;            // they win when a XOR b equals this
    // chance of winning the round for questions (x, y)
    function pWin(x, y) {
      if (mode === 'c') return (PLANS[pa].ans[x] ^ PLANS[pb].ans[y]) === target(x, y) ? 1 : 0;
      const g = deg(), same = Math.cos(rad(g[x] - g[2 + y])) ** 2;
      return target(x, y) ? 1 - same : same;
    }
    const expected = () => (pWin(0, 0) + pWin(0, 1) + pWin(1, 0) + pWin(1, 1)) / 4;
    const planRate = (i, j) => [0, 1].reduce((s, x) => s + [0, 1].reduce((t, y) => t + ((PLANS[i].ans[x] ^ PLANS[j].ans[y]) === target(x, y) ? 1 : 0), 0), 0) / 4;

    function round() {
      const x = Math.random() < 0.5 ? 1 : 0, y = Math.random() < 0.5 ? 1 : 0;
      let a, b;
      if (mode === 'c') { a = PLANS[pa].ans[x]; b = PLANS[pb].ans[y]; }
      else {
        // Bell pair through polarizers: each result alone is a fair coin; they agree with chance cos²(α − β)
        const g = deg(); a = Math.random() < 0.5 ? 1 : 0;
        b = Math.random() < Math.cos(rad(g[x] - g[2 + y])) ** 2 ? a : 1 - a;
      }
      const win = (a ^ b) === target(x, y);
      n++; if (win) wins++; hist.push(wins / n);
      last = { x, y, a, b, win };
    }
    function clear() { if (stopAnim) { stopAnim(); stopAnim = null; } wins = 0; n = 0; hist = []; last = null; }

    const upTex = mathUpdater('chsh', () => {
      if (mode === 'c') {
        const A = PLANS[pa].ans, B = PLANS[pb].ans, rows = [];
        for (const x of [0, 1]) for (const y of [0, 1]) {
          const ok = (A[x] ^ B[y]) === target(x, y);
          rows.push(`a_${x} \\oplus b_${y} = ${A[x]} \\oplus ${B[y]} = ${A[x] ^ B[y]} ${ok ? '=' : '\\ne'} ${target(x, y)}\\ ${ok ? '\\checkmark' : '\\times'}`);
        }
        tex($('#chsh-tex'), `\\begin{aligned}${rows.join('\\\\')}\\\\ \\text{win rate} &= ${Math.round(expected() * 4)}/4 = ${(expected() * 100).toFixed(0)}\\%\\end{aligned}`);
      } else {
        const g = deg(), d = (x, y) => (g[x] - g[2 + y]).toFixed(1).replace(/\.0$/, '');
        tex($('#chsh-tex'), `\\tfrac14\\big[\\cos^2(${d(0, 0)}^\\circ) + \\cos^2(${d(0, 1)}^\\circ) + \\cos^2(${d(1, 0)}^\\circ) + \\sin^2(${d(1, 1)}^\\circ)\\big] = ${(expected() * 100).toFixed(1)}\\%`);
      }
    });

    function draw() {
      const ctx = cv.getContext('2d'), W = cv._w, H = cv._h;
      ctx.clearRect(0, 0, W, H);
      const l = 40, r = 12, t = 12, b = 24, PW = W - l - r, PH = H - t - b;
      const N = Math.max(100, n), X = k => l + (k / N) * PW, Y = p => t + (1 - p) * PH;
      ctx.font = '10px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.textAlign = 'right';
      [0, 0.25, 0.5, 0.75, 1].forEach(p => { ctx.fillText(`${p * 100}%`, l - 6, Y(p) + 3); ctx.fillStyle = 'rgba(0,0,0,0.04)'; ctx.fillRect(l, Y(p), PW, 1); ctx.fillStyle = MUTED; });
      ctx.textAlign = 'right'; ctx.fillText(`${nfmt(N)} rounds`, W - r, H - 6); ctx.textAlign = 'left'; ctx.fillText('0', l, H - 6);
      // reference lines: the best plan, and the Bell pair
      const ref = (p, col, txt, right) => {
        ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.moveTo(l, Y(p)); ctx.lineTo(W - r, Y(p)); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = col; ctx.font = '11px JetBrains Mono, monospace'; ctx.textAlign = right ? 'right' : 'left'; ctx.fillText(txt, right ? W - r - 6 : l + 6, Y(p) + 13);
      };
      // both labels sit under their line; the Bell label at the right end, clear of the noisy first rounds
      ref(0.75, MUTED, '75% · best any plan can do', false);
      ref(QBEST, RED, '85.4% · Bell pair', true);
      // the current setup's expected rate
      const e = expected();
      ctx.strokeStyle = FG; ctx.globalAlpha = 0.25; ctx.lineWidth = 1; ctx.setLineDash([1, 3]); ctx.beginPath(); ctx.moveTo(l, Y(e)); ctx.lineTo(W - r, Y(e)); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
      // the running win rate, at most one point per pixel
      if (n) {
        const step = Math.max(1, Math.floor(n / PW));
        ctx.strokeStyle = mode === 'c' ? TEAL : RED; ctx.lineWidth = 2; ctx.beginPath();
        for (let k = 0; k < n; k += step) { const px = X(k + 1), py = Y(hist[k]); k ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
        ctx.lineTo(X(n), Y(hist[n - 1])); ctx.stroke();
        ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.arc(X(n), Y(hist[n - 1]), 3.5, 0, 7); ctx.fill();
      }
      render();
    }
    function render() {
      const e = expected(), lines = [];
      if (last) {
        const { x, y, a, b, win } = last;
        lines.push(`round ${nfmt(n)}: x = ${x} to Linh, y = ${y} to Minh · they answer ${a} and ${b} · ${a} ⊕ ${b} = ${a ^ b} ${win ? '=' : '≠'} ${x}·${y} → <strong>${win ? 'win' : 'lose'}</strong>`);
        lines.push(`<span class="big">won ${nfmt(wins)} of ${nfmt(n)} · ${(wins / n * 100).toFixed(1)}%</span>`);
      } else lines.push('<span class="big">no rounds yet</span>');
      lines.push(mode === 'c'
        ? `this plan wins ${Math.round(e * 4)} of the 4 question pairs: ${(e * 100).toFixed(0)}% in the long run`
        : `polarizers ${deg().map(fmtDeg).join(', ')} · expected ${(e * 100).toFixed(1)}%${e > 0.75 + 1e-9 ? ', above what any plan can do' : ''}`);
      out.innerHTML = lines.join('<br>');
      if (!grid.hidden) renderGrid();
      upTex();
    }
    function renderGrid() {
      let h = '<table><tr><th>Linh ↓ · Minh →</th>' + PLANS.map(p => `<th>${p.label}</th>`).join('') + '</tr>';
      PLANS.forEach((p, i) => {
        h += `<tr><th>${p.label}</th>` + PLANS.map((_, j) => { const v = planRate(i, j); return `<td class="${v === 0.75 ? 'best' : ''}${i === pa && j === pb ? ' cur' : ''}" data-i="${i}" data-j="${j}" tabindex="0">${v * 100}%</td>`; }).join('') + '</tr>';
      });
      grid.innerHTML = h + '</table><div class="small">The best plans win 75%. None wins more. Click a plan to play it.</div>';
    }
    grid.onclick = e => { const td = e.target.closest('td[data-i]'); if (!td) return; pa = +td.dataset.i; pb = +td.dataset.j; buildPlans(); clear(); draw(); };
    grid.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); grid.onclick(e); } };

    function buildPlans() {
      [['#chsh-sa', 'a'], ['#chsh-sb', 'b']].forEach(([sel, who]) => {
        const box = $(sel), cur = who === 'a' ? pa : pb;
        box.innerHTML = PLANS.map((p, i) => `<button type="button" data-k="${i}" class="${i === cur ? 'on' : ''}" aria-pressed="${i === cur}">${p.label}</button>`).join('');
        box.onclick = e => { const bt = e.target.closest('button'); if (!bt) return; if (who === 'a') pa = +bt.dataset.k; else pb = +bt.dataset.k; buildPlans(); clear(); draw(); };
      });
    }
    function setMode(m) {
      mode = m;
      [['#chsh-mc', 'c'], ['#chsh-mq', 'q']].forEach(([sel, k]) => { $(sel).classList.toggle('on', k === m); $(sel).setAttribute('aria-pressed', k === m); });
      $('#chsh-cl').hidden = m !== 'c'; $('#chsh-qu').hidden = m !== 'q'; $('#chsh-all').hidden = m !== 'c';
      if (m !== 'c') { grid.hidden = true; $('#chsh-all').textContent = 'try all 16 plans'; }
      clear(); draw();
    }
    function showAngles() { ANG.forEach(s => { $(`#${s.id}v`).textContent = fmtDeg(+s.value); }); }

    $('#chsh-mc').onclick = () => setMode('c');
    $('#chsh-mq').onclick = () => setMode('q');
    ANG.forEach(s => { s.oninput = () => { showAngles(); clear(); draw(); }; });
    $('#chsh-one').onclick = () => { if (stopAnim) return; round(); draw(); };
    $('#chsh-many').onclick = () => {
      if (stopAnim) return;
      const goal = n + 1000;
      let done = false;
      const stop = tween(700, u => { const k = Math.round(goal - 1000 + u * 1000); while (n < k) round(); draw(); }, () => { done = true; stopAnim = null; while (n < goal) round(); draw(); });
      if (!done) stopAnim = stop;   // with reduced motion the tween finishes at once
    };
    $('#chsh-all').onclick = () => { grid.hidden = !grid.hidden; $('#chsh-all').textContent = grid.hidden ? 'try all 16 plans' : 'hide the 16 plans'; render(); };
    $('#chsh-reset').onclick = () => {
      ANG.forEach((s, i) => { s.value = [0, 45, 22.5, -22.5][i]; }); showAngles();
      if (mode === 'c') { pa = 2; pb = 0; buildPlans(); }
      clear(); draw();
    };
    PYHOOKS.chsh = { inject: () => ({ angles: deg() }) };
    buildPlans(); showAngles();
    fitCanvas(cv, w => (w < 520 ? 0.75 : 0.36), draw, 280);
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
