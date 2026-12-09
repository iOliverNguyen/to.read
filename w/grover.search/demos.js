// Grover's search: demos. Depends on /lib/ia/figure.js ($, $$, fmt, tex, mathUpdater, setup,
// evtPos, RED, TEAL, FG, MUTED, PYHOOKS, reduceMotion, nfmt). Every demo registers PYHOOKS[name] = {inject, apply}.
(() => {
  const LINE = '#d8d2cc';
  const MONO = '12px JetBrains Mono, monospace';
  const pct = (p, d = 0) => (p * 100).toFixed(d) + '%';
  const deg = r => (r * 180 / Math.PI);
  const chips = (fig, sel, val, on) => {
    const bs = $$(sel, fig);
    const mark = v => bs.forEach(b => b.classList.toggle('on', b.dataset.n === String(v)));
    bs.forEach(b => b.addEventListener('click', () => { mark(b.dataset.n); on(+b.dataset.n); }));
    mark(val);
    return mark;
  };
  // canvas sized to its css width; redraw on resize
  function fitCanvas(cv, aspect, draw, maxH = 1e9) {
    // aspect can be a function of the width (taller on phones)
    const go = () => { const w = cv.clientWidth || cv.parentElement.clientWidth || 360; const h = Math.min(maxH, Math.round(w * (typeof aspect === 'function' ? aspect(w) : aspect))); setup(cv, w, h); draw(); };
    new ResizeObserver(() => go()).observe(cv);
    go();
  }
  // animate a value from a to b; reduced motion jumps
  function tween(ms, step, done) {
    if (reduceMotion()) { step(1); done && done(); return () => {}; }
    const t0 = performance.now(); let stop = false;
    const f = now => { if (stop) return; const u = Math.min(1, (now - t0) / ms); step(u < 1 ? 1 - Math.pow(1 - u, 3) : 1); if (u < 1) requestAnimationFrame(f); else done && done(); };
    requestAnimationFrame(f);
    return () => { stop = true; };
  }

  window.GR = { tween, fitCanvas };   // shared with space.js

  // -------- shared: amplitude bars --------
  // amps in [-1, 1], zero line in the middle; opts: key (index or -1), mean (number or null), sel, labels
  function drawBars(ctx, W, H, amps, o = {}) {
    ctx.clearRect(0, 0, W, H);
    const N = amps.length, padL = 8, padR = 8, top = o.top || 10, bot = o.bot || 22;
    const y0 = top + (H - top - bot) / 2, s = (H - top - bot) / 2;
    const bw = (W - padL - padR) / N, gap = Math.min(4, bw * 0.2);
    ctx.strokeStyle = LINE; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(padL, y0 + 0.5); ctx.lineTo(W - padR, y0 + 0.5); ctx.stroke();
    ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.textAlign = 'left';
    ctx.fillText('+1', 2, top + 9); ctx.fillText('−1', 2, H - bot - 2);
    amps.forEach((a, i) => {
      const x = padL + i * bw + gap / 2, w = Math.max(1, bw - gap), h = Math.max(-1.05, Math.min(1.05, a)) * s;
      const isKey = o.key === i;
      ctx.fillStyle = a >= 0 ? RED : TEAL;
      ctx.globalAlpha = isKey ? 1 : 0.55;
      ctx.fillRect(x, h >= 0 ? y0 - h : y0, w, Math.abs(h));
      ctx.globalAlpha = 1;
      if (o.sel === i) { ctx.strokeStyle = FG; ctx.lineWidth = 1.5; ctx.strokeRect(x - 1, Math.min(y0 - h, y0) - 1, w + 2, Math.abs(h) + 2); }
    });
    if (o.key != null && o.key >= 0) {
      const x = padL + (o.key + 0.5) * bw;
      ctx.font = '13px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('🔑', x, H - 5);
    }
    if (o.labels) {
      ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.textAlign = 'center';
      amps.forEach((_, i) => { if (o.key !== i) ctx.fillText(String(i), padL + (i + 0.5) * bw, H - 6); });
    }
    if (o.mean != null) {
      const y = y0 - o.mean * s;
      ctx.strokeStyle = FG; ctx.lineWidth = 1.2; ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke(); ctx.setLineDash([]);
      // legend in the top-left corner, so it never sits on the bars
      ctx.font = MONO; ctx.textAlign = 'left'; ctx.fillStyle = FG;
      ctx.beginPath(); ctx.setLineDash([5, 4]); ctx.moveTo(30, top + 6); ctx.lineTo(56, top + 6); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillText('average ' + fmt(o.mean, 3), 62, top + 10);
    }
    return { y0, s, bw, padL };
  }

  // ===================================================================================
  // Demo 1 · try keys one by one
  // ===================================================================================
  (() => {
    const fig = $('#ring'); if (!fig) return;
    const cv = $('#ring-cv');
    let N = 16, key = 0, tried = new Set(), found = false, many = null;
    const newDoor = () => { key = Math.floor(Math.random() * N); tried = new Set(); found = false; };
    newDoor();
    const pos = (i, W, H) => { const r = Math.min(W, H) / 2 - 18, a = -Math.PI / 2 + i * 2 * Math.PI / N; return [W / 2 + r * Math.cos(a), H / 2 + r * Math.sin(a)]; };
    const upTex = mathUpdater('ring', () => tex($('#ring-tex'), `N = ${N}: \\quad \\frac{N+1}{2} = ${(N + 1) / 2}${many ? `\\qquad \\text{measured over 1000 searches: } ${many.avg.toFixed(2)}` : ''}`));
    function draw() {
      const ctx = cv.getContext('2d'), W = cv._w, H = cv._h;
      ctx.clearRect(0, 0, W, H);
      const rad = Math.max(2.5, Math.min(9, Math.PI * (Math.min(W, H) / 2 - 18) / N * 0.8));
      for (let i = 0; i < N; i++) {
        const [x, y] = pos(i, W, H);
        ctx.beginPath(); ctx.arc(x, y, rad, 0, 2 * Math.PI);
        const isKey = found && i === key;
        ctx.fillStyle = isKey ? RED : tried.has(i) ? TEAL : '#fff';
        ctx.globalAlpha = tried.has(i) && !isKey ? 0.6 : 1;
        ctx.fill(); ctx.globalAlpha = 1;
        ctx.strokeStyle = FG; ctx.lineWidth = 1; ctx.stroke();
      }
      ctx.textAlign = 'center'; ctx.fillStyle = FG;
      ctx.font = '28px sans-serif'; ctx.fillText(found ? '🔓' : '🔒', W / 2, H / 2 + 4);
      ctx.font = MONO; ctx.fillStyle = MUTED; ctx.fillText(`${tried.size} tried`, W / 2, H / 2 + 26);
      if (many) {
        // histogram of tries over 1000 searches, under the lock
        const bins = 16, hb = new Array(bins).fill(0);
        many.tries.forEach(t => hb[Math.min(bins - 1, Math.floor((t - 1) / N * bins))]++);
        const mx = Math.max(...hb), bw = 7, x0 = W / 2 - bins * bw / 2, yb = H / 2 + 58;
        ctx.fillStyle = TEAL;
        hb.forEach((c, i) => { const h = c / mx * 18; ctx.fillRect(x0 + i * bw, yb - h, bw - 1, h); });
        ctx.font = '10px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.fillText('1 … N tries', W / 2, yb + 11);
      }
      const out = [];
      out.push(`<span class="big">${found ? `found on try ${tried.size}` : `${tried.size} of ${N} tried`}</span>`);
      if (many) out.push(`1,000 searches: average <b>${many.avg.toFixed(1)}</b> tries, worst ${many.max} · (N+1)/2 = ${(N + 1) / 2}`);
      $('#ring-out').innerHTML = out.join('<br>');
      upTex();
    }
    function tryKey(i) {
      if (found) return;
      if (i == null) { const left = []; for (let j = 0; j < N; j++) if (!tried.has(j)) left.push(j); i = left[Math.floor(Math.random() * left.length)]; }
      if (tried.has(i)) return;
      tried.add(i); if (i === key) found = true;
      draw();
    }
    cv.addEventListener('click', e => {
      const [x, y] = evtPos(cv, e); let best = -1, bd = 1e9;
      for (let i = 0; i < N; i++) { const [px, py] = pos(i, cv._w, cv._h), d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; best = i; } }
      if (bd < 16) tryKey(best);
    });
    $('#ring-try').onclick = () => tryKey();
    $('#ring-find').onclick = () => { while (!found) tryKey(); };
    $('#ring-new').onclick = () => { newDoor(); draw(); };
    $('#ring-many').onclick = () => {
      const tries = []; for (let r = 0; r < 1000; r++) tries.push(1 + Math.floor(Math.random() * N));
      many = { tries, avg: tries.reduce((a, b) => a + b, 0) / tries.length, max: Math.max(...tries) };
      draw();
    };
    chips(fig, '[data-n]', N, n => { N = n; many = null; newDoor(); draw(); });
    PYHOOKS.ring = { inject: () => ({ N }) };
    fitCanvas(cv, 1, draw, 360);
  })();

  // ===================================================================================
  // Demo 2 · amplitudes you can drag
  // ===================================================================================
  (() => {
    const fig = $('#amp'); if (!fig) return;
    const cv = $('#amp-cv'), N = 8;
    const EQ = () => new Array(N).fill(1 / Math.sqrt(N));
    let a = EQ(), sel = 3, counts = null, geo = null;
    const total = () => a.reduce((s, v) => s + v * v, 0);
    const probs = () => { const t = total() || 1; return a.map(v => v * v / t); };
    const upTex = mathUpdater('amp', () => {
      const t = total(), p = probs();
      tex($('#amp-tex'), `\\textstyle\\sum_y a_y^2 = ${t.toFixed(3)} \\qquad P(${sel}) = \\frac{(${fmt(a[sel], 3).replace('−', '-')})^2}{${t.toFixed(3)}} = ${p[sel].toFixed(3)}`);
    });
    function draw() {
      const ctx = cv.getContext('2d'), W = cv._w, H = cv._h, stripH = 46;
      geo = drawBars(ctx, W, H - stripH, a, { sel, labels: true });
      // probability strip
      const p = probs(), y = H - stripH + 6, bw = geo.bw;
      ctx.font = '10px JetBrains Mono, monospace'; ctx.textAlign = 'center';
      p.forEach((v, i) => {
        const x = geo.padL + i * bw;
        ctx.fillStyle = '#e6e1dc'; ctx.fillRect(x + 2, y, bw - 4, 22);
        ctx.fillStyle = MUTED; ctx.fillRect(x + 2, y + 22 - v * 22 / Math.max(0.25, ...p), bw - 4, v * 22 / Math.max(0.25, ...p));
        ctx.fillStyle = FG; ctx.fillText(pct(v), x + bw / 2, y + 36);
        if (counts) { ctx.fillStyle = RED; ctx.fillText(String(counts[i]), x + bw / 2, y - 1 + 0); }
      });
      const out = [`selected: key ${sel} · amplitude <b>${fmt(a[sel], 3)}</b> · chance ${pct(probs()[sel], 1)}`];
      out.push(`sum of squares: ${total().toFixed(3)}${Math.abs(total() - 1) > 0.005 ? ' (the demo divides by it)' : ''}`);
      if (counts) out.push(`last 1,000 measurements: ${counts.join(' · ')}`);
      $('#amp-out').innerHTML = out.join('<br>');
      upTex();
    }
    // a click only selects a bar; the value changes once the pointer has actually moved (a drag)
    let press = null;
    const barAt = x => Math.max(0, Math.min(N - 1, Math.floor((x - geo.padL) / geo.bw)));
    cv.tabIndex = 0;
    cv.addEventListener('pointerdown', e => {
      const [x, y] = evtPos(cv, e);
      sel = barAt(x); press = { x, y, i: sel, moved: false, bars: y <= cv._h - 46 };
      cv.setPointerCapture(e.pointerId); draw();
    });
    cv.addEventListener('pointermove', e => {
      if (!press || !press.bars) return;
      const [x, y] = evtPos(cv, e);
      if (!press.moved && Math.hypot(x - press.x, y - press.y) < 4) return;
      press.moved = true;
      a[press.i] = Math.max(-1, Math.min(1, (geo.y0 - Math.min(y, cv._h - 46)) / geo.s)); counts = null; draw();
    });
    const endPress = () => { press = null; };
    cv.addEventListener('pointerup', endPress); cv.addEventListener('pointercancel', endPress);
    cv.addEventListener('keydown', e => {
      if (e.key === 'ArrowLeft') sel = (sel + N - 1) % N;
      else if (e.key === 'ArrowRight') sel = (sel + 1) % N;
      else if (e.key === 'ArrowUp') a[sel] = Math.min(1, a[sel] + 0.05);
      else if (e.key === 'ArrowDown') a[sel] = Math.max(-1, a[sel] - 0.05);
      else return;
      e.preventDefault(); counts = null; draw();
    });
    $('#amp-eq').onclick = () => { a = EQ(); counts = null; draw(); };
    $('#amp-flip').onclick = () => { a[sel] = -a[sel]; draw(); };
    $('#amp-meas').onclick = () => {
      if (total() < 1e-12) { $('#amp-out').innerHTML = 'every bar is at zero, so no key can come out: drag one up, or press <b>all equal</b>'; return; }
      const p = probs(), c = new Array(N).fill(0);
      for (let r = 0; r < 1000; r++) { let u = Math.random(), i = 0; while (i < N - 1 && u >= p[i]) { u -= p[i]; i++; } c[i]++; }
      counts = c; draw();
    };
    PYHOOKS.amp = {
      inject: () => ({ amps: a.slice() }),
      apply: ex => { const v = ex.amps; if (Array.isArray(v) && v.length === N && v.every(isFinite)) { a = v.map(x => Math.max(-1, Math.min(1, +x))); counts = null; draw(); return 'bars updated'; } return `expected export = {"amps": [${N} numbers]}`; },
    };
    fitCanvas(cv, w => w < 520 ? 0.8 : 0.42, draw, 300);
  })();

  // ===================================================================================
  // Demo 3 · the Grover machine (signature)
  // ===================================================================================
  (() => {
    const fig = $('#gm'); if (!fig) return;
    const cv = $('#gm-cv'), tr = $('#gm-tr');
    let N = 16, key = 11, a, shown, phase, steps, hist, stopAnim = () => {}, playing = null, measured = null;
    const theta = () => Math.asin(1 / Math.sqrt(N));
    const best = () => Math.floor(Math.PI / (4 * theta()));
    const mean = v => v.reduce((s, x) => s + x, 0) / v.length;
    function reset() {
      stopAnim(); stopPlay();
      a = new Array(N).fill(1 / Math.sqrt(N)); shown = a.slice(); phase = 'start'; steps = 0; hist = [1 / N]; measured = null;
    }
    function animateTo(next, done) {
      stopAnim();
      const from = shown.slice();
      a = next;
      stopAnim = tween(380, u => { shown = from.map((v, i) => v + (next[i] - v) * u); drawAll(); }, () => { shown = next.slice(); drawAll(); done && done(); });
    }
    // after a measurement the bars are used up: nothing moves until reset
    const usedUp = () => measured != null;
    function oracle(done) {
      if (usedUp() || phase === 'oracle') { done && done(); return; }
      const n = a.slice(); n[key] = -n[key]; phase = 'oracle'; animateTo(n, done);
    }
    // diffusion only completes a step: it is valid right after the oracle, and a no-op otherwise
    function diffuse(done) {
      if (usedUp() || phase !== 'oracle') { done && done(); return; }
      const m = mean(a), n = a.map(v => 2 * m - v);
      phase = 'diffuse';
      steps++; hist[steps] = n[key] * n[key];   // record now: a later click may cut the animation short
      animateTo(n, done);
    }
    // a full step updates the state at once (so fast clicks never get lost) and only animates the picture:
    // first to the flipped state, then to the reflected one
    const step = done => {
      if (usedUp()) { done && done(); return; }
      stopAnim();
      if (phase !== 'oracle') a[key] = -a[key];
      const mid = a.slice(), m = mean(mid), next = mid.map(v => 2 * m - v);
      steps++; hist[steps] = next[key] * next[key]; phase = 'diffuse'; a = next;
      const from = shown.slice(), lerp = (p, q, u) => p.map((v, i) => v + (q[i] - v) * u);
      stopAnim = tween(300, u => { shown = lerp(from, mid, u); drawAll(); }, () => {
        stopAnim = tween(300, u => { shown = lerp(mid, next, u); drawAll(); }, () => { shown = next.slice(); drawAll(); done && done(); });
      });
    };
    function stopPlay() { if (playing) { clearTimeout(playing); playing = null; $('#gm-play').textContent = '▶ play'; $('#gm-play').classList.remove('on'); } }
    function play() {
      if (playing) { stopPlay(); return; }
      if (usedUp()) return;
      $('#gm-play').textContent = '⏸ pause'; $('#gm-play').classList.add('on');
      const go = () => { if (!playing) return; if (usedUp() || steps >= 2 * best() + 2) { stopPlay(); return; } step(() => { if (playing) playing = setTimeout(go, 350); }); };
      playing = setTimeout(go, 0);
    }
    const upTex = mathUpdater('gm', () => {
      const m = mean(a), o = a[(key + 1) % N];
      tex($('#gm-tex'), `N=${N},\\ \\text{steps}=${steps}:\\quad a_{\\text{key}} = ${fmt(a[key], 3).replace('−', '-')},\\ \\ a_{\\text{other}} = ${fmt(o, 3).replace('−', '-')},\\ \\ \\bar a = ${fmt(m, 3).replace('−', '-')},\\ \\ P(\\text{key}) = ${(a[key] ** 2).toFixed(3)}`);
    });
    function drawTrace() {
      const ctx = tr.getContext('2d'), W = tr._w, H = tr._h;
      ctx.clearRect(0, 0, W, H);
      const T = Math.max(2 * best() + 2, steps), l = 30, r = 10, t = 14, b = 22;
      const X = s => l + s / T * (W - l - r), Y = p => t + (1 - p) * (H - t - b);
      ctx.strokeStyle = LINE; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(l, Y(0)); ctx.lineTo(W - r, Y(0)); ctx.moveTo(l, Y(1)); ctx.lineTo(W - r, Y(1)); ctx.stroke();
      ctx.font = '10px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.textAlign = 'right';
      ctx.fillText('100%', l - 3, Y(1) + 3); ctx.fillText('0', l - 3, Y(0) + 3);
      ctx.textAlign = 'left'; ctx.fillText('P(key) after each step', l, 10);
      ctx.textAlign = 'center';
      for (let s = 0; s <= T; s++) if (T <= 20 || s % Math.ceil(T / 10) === 0) ctx.fillText(String(s), X(s), H - 6);
      // ideal curve
      ctx.strokeStyle = '#bdb6ae'; ctx.lineWidth = 1.2; ctx.beginPath();
      for (let i = 0; i <= 200; i++) { const s = i / 200 * T, p = Math.sin((2 * s + 1) * theta()) ** 2; i ? ctx.lineTo(X(s), Y(p)) : ctx.moveTo(X(s), Y(p)); }
      ctx.stroke();
      // best marker
      ctx.setLineDash([3, 3]); ctx.strokeStyle = MUTED; ctx.beginPath(); ctx.moveTo(X(best()), t); ctx.lineTo(X(best()), Y(0)); ctx.stroke(); ctx.setLineDash([]);
      // measured points
      hist.forEach((p, s) => { if (p == null) return; ctx.beginPath(); ctx.arc(X(s), Y(p), s === steps ? 5 : 3.5, 0, 2 * Math.PI); ctx.fillStyle = RED; ctx.fill(); });
    }
    function drawAll() {
      const ctx = cv.getContext('2d');
      drawBars(ctx, cv._w, cv._h, shown, { key, mean: mean(shown) });
      drawTrace();
      const p = a[key] ** 2, b = best();
      const what = phase === 'start' ? 'all equal' : phase === 'oracle' ? 'after the oracle: the key is flipped, its chance is unchanged' : `after ${steps} step${steps === 1 ? '' : 's'}`;
      const note = phase !== 'oracle' && steps > b ? ` · <span class="red">past the best (${b}): swinging back</span>` : phase !== 'oracle' && steps === b ? ' · <b>the best step</b>' : '';
      $('#gm-out').innerHTML = `<span class="big">P(key) = ${pct(p, 1)}</span> · ${what}${note}<br>best for N = ${N}: ${b} step${b === 1 ? '' : 's'} · random guess: ${pct(1 / N, 1)}${measured != null ? `<br>measured: key ${measured} ${measured === key ? '🔓 opens the door' : '🔒 wrong key'} · the measurement used up the bars: press <b>reset</b> to start over` : ''}`;
      // buttons that make sense right now
      $('#gm-or').disabled = usedUp() || phase === 'oracle';
      $('#gm-df').disabled = usedUp() || phase !== 'oracle';
      $('#gm-step').disabled = $('#gm-play').disabled = $('#gm-meas').disabled = usedUp();
      upTex();
    }
    cv.addEventListener('click', e => {
      const [x] = evtPos(cv, e), i = Math.floor((x - 8) / ((cv._w - 16) / N));
      if (i >= 0 && i < N) { key = i; reset(); drawAll(); }
    });
    cv.tabIndex = 0;
    cv.addEventListener('keydown', e => {
      const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!d) return;
      e.preventDefault(); key = (key + d + N) % N; reset(); drawAll();
    });
    $('#gm-or').onclick = () => { stopPlay(); oracle(); };
    $('#gm-df').onclick = () => { stopPlay(); diffuse(); };
    $('#gm-step').onclick = () => { stopPlay(); step(); };
    $('#gm-play').onclick = play;
    $('#gm-meas').onclick = () => {
      stopPlay();
      let u = Math.random(), i = 0; while (i < N - 1 && u >= a[i] ** 2) { u -= a[i] ** 2; i++; }
      measured = i; drawAll();
    };
    $('#gm-reset').onclick = () => { reset(); drawAll(); };
    const mark = chips(fig, '[data-n]', N, n => { N = n; key = Math.min(key, N - 1); if (N === 16) key = 11; reset(); drawAll(); });
    const jumpTo = t => {
      reset();
      for (let s = 0; s < t; s++) { a[key] = -a[key]; const m = mean(a); a = a.map(v => 2 * m - v); hist[s + 1] = a[key] ** 2; }
      steps = t; phase = t ? 'diffuse' : 'start'; shown = a.slice(); drawAll();
    };
    PYHOOKS.gm = {
      inject: () => ({ N, key, steps }),
      apply: ex => { const t = Math.round(+ex.steps); if (isFinite(t) && t >= 0 && t <= 200) { jumpTo(t); return `jumped to ${t} steps`; } return 'expected export = {"steps": a whole number}'; },
    };
    reset();
    fitCanvas(cv, w => w < 520 ? 0.75 : 0.36, drawAll, 280);
    fitCanvas(tr, 0.42, drawTrace, 170);
    void mark;
  })();

  // ===================================================================================
  // Demo 4 · two mirrors make a rotation
  // ===================================================================================
  (() => {
    const fig = $('#rot'); if (!fig) return;
    const cv = $('#rot-cv');
    let n = 4, N = 16, phi, shownPhi, steps, phase, stop = () => {};
    const th = () => Math.asin(1 / Math.sqrt(N));
    const best = () => Math.floor(Math.PI / (4 * th()));
    function reset() { stop(); phi = th(); shownPhi = phi; steps = 0; phase = 'start'; }
    const upTex = mathUpdater('rot', () => tex($('#rot-tex'), `N=${N}:\\ \\theta = ${deg(th()).toFixed(2)}^\\circ,\\ \\ 2\\theta = ${deg(2 * th()).toFixed(2)}^\\circ,\\ \\ \\varphi = ${deg(phi).toFixed(1)}^\\circ,\\ \\ P = \\sin^2\\varphi = ${(Math.sin(phi) ** 2).toFixed(3)},\\ \\ t^\\ast = ${best()}`));
    function draw() {
      const ctx = cv.getContext('2d'), W = cv._w, H = cv._h;
      ctx.clearRect(0, 0, W, H);
      const cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.4;
      const P = a => [cx + R * Math.cos(a), cy - R * Math.sin(a)];
      ctx.strokeStyle = LINE; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI); ctx.stroke();
      ctx.strokeStyle = MUTED; ctx.beginPath(); ctx.moveTo(cx - R - 8, cy); ctx.lineTo(cx + R + 8, cy); ctx.moveTo(cx, cy + R + 8); ctx.lineTo(cx, cy - R - 8); ctx.stroke();
      ctx.font = MONO; ctx.fillStyle = MUTED; ctx.textAlign = 'right'; ctx.fillText('rest', cx + R + 8, cy + 16);
      ctx.textAlign = 'left'; ctx.fillText('key 🔑', cx + 6, cy - R - 4);
      // starting direction (the diffusion mirror)
      const [sx, sy] = P(th());
      ctx.setLineDash([5, 4]); ctx.strokeStyle = FG; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(cx - (sx - cx) * 0.15, cy - (sy - cy) * 0.15); ctx.lineTo(cx + (sx - cx) * 1.1, cy + (sy - cy) * 1.1); ctx.stroke(); ctx.setLineDash([]);
      // trail of past positions
      for (let s = 0; s <= steps && s < 400; s++) { const [x, y] = P((2 * s + 1) * th()); ctx.beginPath(); ctx.arc(x, y, 2.5, 0, 2 * Math.PI); ctx.fillStyle = '#bdb6ae'; ctx.fill(); }
      // state arrow
      const [ex, ey] = P(shownPhi), L = Math.hypot(ex - cx, ey - cy), ux = (ex - cx) / L, uy = (ey - cy) / L;
      ctx.strokeStyle = RED; ctx.fillStyle = RED; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(ex - ux * 8, ey - uy * 8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex - ux * 11 - uy * 5, ey - uy * 11 + ux * 5); ctx.lineTo(ex - ux * 11 + uy * 5, ey - uy * 11 - ux * 5); ctx.closePath(); ctx.fill();
      // projection on key axis
      ctx.setLineDash([2, 3]); ctx.strokeStyle = RED; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(cx, ey); ctx.stroke(); ctx.setLineDash([]);
      const p = Math.sin(phi) ** 2;
      const what = phase === 'oracle' ? 'oracle: reflected across "rest"' : phase === 'diffuse' ? 'diffuse: reflected across the dashed line' : 'start';
      $('#rot-or').disabled = phase === 'oracle'; $('#rot-df').disabled = phase !== 'oracle';
      $('#rot-out').innerHTML = `<span class="big">angle ${deg(phi).toFixed(1)}° · P(key) ${pct(p, 1)}</span><br>${what} · steps ${steps}<br>θ = ${deg(th()).toFixed(2)}°, each step turns 2θ = ${deg(2 * th()).toFixed(2)}° · best: ${best()} steps`;
      upTex();
    }
    // a reflection is drawn as a reflection: the tip slides straight across the mirror (along the chord),
    // kept on the circle. seq: target angles, played one after another
    function animate(seq) {
      stop();
      const run = (i, from) => {
        if (i >= seq.length) return;
        const to = seq[i], fx = Math.cos(from), fy = Math.sin(from), tx = Math.cos(to), ty = Math.sin(to);
        stop = tween(380, u => { shownPhi = Math.atan2(fy + (ty - fy) * u, fx + (tx - fx) * u); draw(); }, () => { shownPhi = to; draw(); run(i + 1, to); });
      };
      run(0, shownPhi);
    }
    const oracle = () => { if (phase === 'oracle') return; phase = 'oracle'; phi = -phi; animate([phi]); };
    // the diffusion completes a step, so it only runs right after the oracle
    const diffuse = () => { if (phase !== 'oracle') return; phase = 'diffuse'; steps++; phi = 2 * th() - phi; animate([phi]); };
    $('#rot-or').onclick = oracle;
    $('#rot-df').onclick = diffuse;
    $('#rot-step').onclick = () => {
      const seq = [];
      if (phase !== 'oracle') { phi = -phi; seq.push(phi); }
      phi = 2 * th() - phi; steps++; phase = 'diffuse'; seq.push(phi);
      animate(seq);
    };
    $('#rot-reset').onclick = () => { reset(); draw(); };
    const sl = $('#rot-n');
    sl.oninput = () => { n = +sl.value; N = 2 ** n; $('#rot-nv').textContent = nfmt(N); reset(); draw(); };
    PYHOOKS.rot = { inject: () => ({ N }) };
    reset();
    fitCanvas(cv, 1, draw, 360);
  })();

  // ===================================================================================
  // Playground · Grover vs trying keys
  // ===================================================================================
  (() => {
    const fig = $('#pg'); if (!fig) return;
    const cv = $('#pg-cv'), sn = $('#pg-n'), sm = $('#pg-m'), st = $('#pg-t');
    let race = null;
    const N = () => 2 ** +sn.value, M = () => Math.min(+sm.value, N() / 2), t = () => +st.value;
    const th = () => Math.asin(Math.sqrt(M() / N()));
    const best = () => Math.floor(Math.PI / (4 * th()));
    const P = s => Math.sin((2 * s + 1) * th()) ** 2;
    const short = v => v >= 1e6 ? v.toExponential(2).replace('e+', '×10^') : nfmt(v);
    function limits() {
      const b = best(), mx = Math.max(4, 2 * b + 2);
      st.max = mx; if (+st.value > mx) st.value = mx;
    }
    const upTex = mathUpdater('pg', () => {
      const p = P(t()), g = (t() + 1) / p, c = (N() + 1) / (M() + 1);
      tex($('#pg-tex'), `\\theta = ${deg(th()).toPrecision(4)}^\\circ,\\ p = ${p.toFixed(4)},\\ \\ \\text{Grover} = \\tfrac{${t()}+1}{p} \\approx ${short(g).replace('×10^', '\\times 10^{') + (short(g).includes('×') ? '}' : '')},\\ \\ \\text{classical} \\approx ${short(c).replace('×10^', '\\times 10^{') + (short(c).includes('×') ? '}' : '')}`);
    });
    function draw() {
      $('#pg-nv').textContent = '2^' + sn.value;
      $('#pg-mv').textContent = M();
      $('#pg-tv').textContent = nfmt(t());
      const ctx = cv.getContext('2d'), W = cv._w, H = cv._h;
      ctx.clearRect(0, 0, W, H);
      const T = +st.max, l = 30, r = 10, tp = 16, b = 22;
      const X = s => l + s / T * (W - l - r), Y = p => tp + (1 - p) * (H - tp - b);
      ctx.strokeStyle = LINE; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(l, Y(0)); ctx.lineTo(W - r, Y(0)); ctx.moveTo(l, Y(1)); ctx.lineTo(W - r, Y(1)); ctx.stroke();
      ctx.font = '10px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.textAlign = 'right';
      ctx.fillText('100%', l - 3, Y(1) + 3); ctx.fillText('0', l - 3, Y(0) + 3);
      ctx.textAlign = 'left'; ctx.fillText('P(right key) after t steps', l, 11);
      ctx.textAlign = 'center'; ctx.fillText('0', X(0), H - 6); ctx.fillText(nfmt(T), X(T) - 10, H - 6);
      ctx.strokeStyle = TEAL; ctx.lineWidth = 1.5; ctx.beginPath();
      const K = 400;
      for (let i = 0; i <= K; i++) { const s = i / K * T, y = Y(P(s)); i ? ctx.lineTo(X(s), y) : ctx.moveTo(X(s), y); }
      ctx.stroke();
      ctx.setLineDash([3, 3]); ctx.strokeStyle = MUTED; ctx.beginPath(); ctx.moveTo(X(best()), tp); ctx.lineTo(X(best()), Y(0)); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(X(t()), Y(P(t())), 5, 0, 2 * Math.PI); ctx.fillStyle = RED; ctx.fill();
      const p = P(t()), g = (t() + 1) / p, c = (N() + 1) / (M() + 1);
      const out = [`<span class="big">t = ${nfmt(t())}: P(right key) = ${pct(p, 1)}</span>`,
        `expected oracle calls · classical <b>${short(c)}</b> · Grover <b>${short(g)}</b> · ${c / g >= 1 ? `${short(c / g)}× fewer` : `${short(g / c)}× more`}`,
        `best t = ${nfmt(best())} ≈ (π/4)·√(N/M)`];
      if (race) out.push(`race ×1,000: classical averaged <b>${short(race.c)}</b> calls, Grover <b>${short(race.g)}</b> (${race.retry < 100 ? race.retry.toFixed(2) : short(race.retry)} attempts each)`);
      $('#pg-out').innerHTML = out.join('<br>');
      upTex();
    }
    const any = () => { race = null; limits(); draw(); };
    sn.oninput = any; sm.oninput = any; st.oninput = () => { race = null; draw(); };
    $('#pg-best').onclick = () => { st.value = best(); race = null; draw(); };
    $('#pg-reset').onclick = () => { sn.value = 10; sm.value = 1; limits(); st.value = best(); race = null; draw(); };
    $('#pg-race').onclick = () => {
      const n = N(), m = M(), p = P(t());
      let cs = 0, gs = 0, at = 0;
      for (let r = 0; r < 1000; r++) {
        // classical: position of the first right key in a random order = min of m distinct uniform positions
        const seen = new Set(); let mn = Infinity;
        while (seen.size < m) { const x = 1 + Math.floor(Math.random() * n); if (!seen.has(x)) { seen.add(x); mn = Math.min(mn, x); } }
        cs += mn;
        // Grover: repeat attempts of t steps + 1 check until the measurement is right
        // number of attempts is geometric(p): sample it directly instead of looping (p can be 1e-12)
        const k = p >= 1 - 1e-12 ? 1 : p <= 0 ? Infinity : Math.max(1, Math.ceil(Math.log(1 - Math.random()) / Math.log1p(-p)));
        gs += k * (t() + 1); at += k;
      }
      race = { c: cs / 1000, g: gs / 1000, retry: at / 1000 };
      draw();
    };
    PYHOOKS.pg = {
      inject: () => ({ N: N(), M: M(), t: t() }),
      apply: ex => { const v = Math.round(+ex.t); if (isFinite(v) && v >= 0) { st.value = Math.min(v, +st.max); race = null; draw(); return `t set to ${st.value}`; } return 'expected export = {"t": a whole number}'; },
    };
    limits(); st.value = best();
    fitCanvas(cv, 0.62, draw, 300);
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
