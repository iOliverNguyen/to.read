// How the Go garbage collector works: demos. Depends on /lib/ia/figure.js ($, $$, fmt, tex, mathUpdater, setup, evtPos,
// RED, TEAL, FG, MUTED, PYHOOKS, reduceMotion). Demos that have a 🐍 drawer register PYHOOKS[name] = {inject, apply}.
//
// Models, simplified on purpose (each one is said so in the text):
//  - tri: tri-color mark and sweep on a hand-drawn graph, grey objects kept on a LIFO stack.
//  - bar: the lost-object race, with and without Go's hybrid write barrier (shade old and new pointer).
//  - pace: the heap goal of runtime/mgcpacer.go, goal = marked + (marked + roots) · GOGC/100, capped by GOMEMLIMIT,
//    a fixed mark speed for the 25% background worker, and assists (50% CPU) when there is no headroom left.
//  - tea: the same random heap marked twice: object by object (graph flood) and span by span (Green Tea, a FIFO of
//    spans with per-object seen/scanned bits). A "jump" is a switch to a different span: a stand-in for a cache miss.
(() => {
  const LINE = '#d8d2cc', GREY = '#b9b4ae', WHITE = '#ffffff';

  // ---------- small canvas helpers ----------
  function fitCanvas(cv, aspect, draw, maxH = 1e9) {
    const go = () => {
      const w = cv.clientWidth || cv.parentElement.clientWidth || 360;
      const h = Math.min(maxH, Math.round(w * (typeof aspect === 'function' ? aspect(w) : aspect)));
      setup(cv, w, h); draw();
    };
    new ResizeObserver(go).observe(cv);
    go();
  }
  function arrow(ctx, x0, y0, x1, y1, color, width = 1.5, dash = null) {
    const L = Math.hypot(x1 - x0, y1 - y0);
    if (L < 1) return;
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width;
    const ux = (x1 - x0) / L, uy = (y1 - y0) / L, hl = Math.min(9, L * 0.45), hw = hl * 0.5;
    ctx.setLineDash(dash || []);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1 - ux * hl * 0.8, y1 - uy * hl * 0.8); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - ux * hl - uy * hw, y1 - uy * hl + ux * hw); ctx.lineTo(x1 - ux * hl * 0.75, y1 - uy * hl * 0.75); ctx.lineTo(x1 - ux * hl + uy * hw, y1 - uy * hl - ux * hw); ctx.closePath(); ctx.fill();
  }
  const text = (ctx, s, x, y, { color = FG, size = 12, align = 'left', weight = '', base = 'alphabetic' } = {}) => {
    ctx.font = `${weight} ${size}px JetBrains Mono, monospace`; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = base; ctx.fillText(s, x, y);
  };
  const FILL = { white: WHITE, grey: GREY, black: FG };

  // ---------- an object graph: roots (boxes) on the left, objects (circles) ----------
  // nodes: {id, root?, x, y} in 0..1; edges: {a, b, cut?, hot?, dead?}; state: id -> white|grey|black|freed
  function graphView(cv) {
    const RW = 70, RH = 26;
    const layout = (g) => {
      const W = cv._w, H = cv._h, r = W < 480 ? 13 : 16, pad = 18;
      const pos = {};
      for (const n of g.nodes) pos[n.id] = n.root ? [pad + RW / 2, pad + n.y * (H - 2 * pad)] : [pad + RW + 20 + n.x * (W - 2 * pad - RW - 40), pad + n.y * (H - 2 * pad)];
      return { pos, r };
    };
    function draw(g, state, { cur = null, note = null } = {}) {
      const ctx = cv.getContext('2d'), W = cv._w, H = cv._h;
      ctx.clearRect(0, 0, W, H);
      const { pos, r } = layout(g), byId = Object.fromEntries(g.nodes.map(n => [n.id, n]));
      for (const e of g.edges) {
        const a = byId[e.a], [ax, ay] = pos[e.a], [bx, by] = pos[e.b];
        const twin = g.edges.some(f => f.a === e.b && f.b === e.a);
        let x0 = ax, y0 = ay, x1 = bx, y1 = by;
        const L = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / L, uy = (y1 - y0) / L;
        if (a.root) { x0 = ax + RW / 2; y0 = ay; } else { x0 += ux * (r + 2); y0 += uy * (r + 2); }
        x1 -= ux * (r + 3); y1 -= uy * (r + 3);
        if (twin) { x0 -= uy * 5; y0 += ux * 5; x1 -= uy * 5; y1 += ux * 5; }
        const color = e.dead ? RED : e.hot ? RED : e.cut ? LINE : MUTED;
        arrow(ctx, x0, y0, x1, y1, color, e.hot || e.dead ? 2.5 : 1.5, e.cut || e.dead ? [4, 4] : null);
      }
      for (const n of g.nodes) {
        const [x, y] = pos[n.id];
        if (n.root) {
          ctx.fillStyle = '#f8f7f5'; ctx.strokeStyle = FG; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.roundRect(x - RW / 2, y - RH / 2, RW, RH, 6); ctx.fill(); ctx.stroke();
          text(ctx, n.id, x, y + 1, { size: 12, align: 'center', base: 'middle' });
          continue;
        }
        const s = state[n.id] || 'white';
        if (n.id === cur) { ctx.strokeStyle = RED; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(x, y, r + 5, 0, 2 * Math.PI); ctx.stroke(); }
        ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI);
        if (s === 'freed') { ctx.setLineDash([3, 3]); ctx.strokeStyle = MUTED; ctx.lineWidth = 1.2; ctx.stroke(); ctx.setLineDash([]); }
        else { ctx.fillStyle = FILL[s]; ctx.fill(); ctx.strokeStyle = FG; ctx.lineWidth = 1.5; ctx.stroke(); }
        text(ctx, n.id, x, y + 1, { size: r > 14 ? 14 : 12, align: 'center', base: 'middle', weight: '600', color: s === 'black' ? '#fff' : s === 'freed' ? MUTED : FG });
      }
      if (note) text(ctx, note.s, note.x * W, note.y * H, { color: RED, size: 13, align: 'center', weight: '600' });
    }
    function hit(g, e) {
      const [px, py] = evtPos(cv, e), { pos, r } = layout(g);
      return g.nodes.find(n => !n.root && Math.hypot(pos[n.id][0] - px, pos[n.id][1] - py) <= r + 6);
    }
    return { draw, hit };
  }

  // ===================================================================================
  // Demo 1 · tri-color mark and sweep
  // ===================================================================================
  (() => {
    const fig = $('#tri'); if (!fig) return;
    const cv = $('#tri-cv'), out = $('#tri-out'), view = graphView(cv);
    const g = {
      nodes: [
        { id: 'stack', root: 1, y: 0.22 }, { id: 'globals', root: 1, y: 0.68 },
        { id: 'a', x: 0.05, y: 0.08 }, { id: 'b', x: 0.05, y: 0.4 }, { id: 'c', x: 0.05, y: 0.72 },
        { id: 'd', x: 0.4, y: 0.04 }, { id: 'e', x: 0.4, y: 0.34 }, { id: 'h', x: 0.4, y: 0.66 },
        { id: 'f', x: 0.78, y: 0.04 }, { id: 'g', x: 0.78, y: 0.36 }, { id: 'k', x: 1.0, y: 0.62 },
        { id: 'i', x: 0.4, y: 0.98 }, { id: 'j', x: 0.78, y: 0.98 },
      ],
      edges: [['stack', 'a'], ['stack', 'b'], ['globals', 'c'], ['a', 'd'], ['a', 'e'], ['b', 'e'], ['d', 'f'], ['e', 'g'], ['c', 'h'], ['k', 'g'], ['i', 'j'], ['j', 'i']].map(([a, b]) => ({ a, b })),
    };
    const objs = g.nodes.filter(n => !n.root).map(n => n.id);
    let state, grey, phase, cur, msg, timer = null;
    function reset(m) {
      stop(); state = Object.fromEntries(objs.map(id => [id, 'white'])); grey = []; phase = 'idle'; cur = null;
      g.edges.forEach(e => (e.hot = false));
      msg = m || 'Everything starts white: nothing is known to be alive yet.';
      render();
    }
    function step() {
      g.edges.forEach(e => (e.hot = false)); cur = null;
      if (phase === 'idle') {
        for (const e of g.edges) {
          if (e.cut || !g.nodes.find(n => n.id === e.a).root) continue;
          if (state[e.b] === 'white') { state[e.b] = 'grey'; grey.push(e.b); }
          e.hot = true;
        }
        phase = 'mark'; msg = `Scan the roots: everything they point to turns grey (${grey.join(', ')}).`;
      } else if (phase === 'mark') {
        if (!grey.length) { phase = 'done'; msg = 'No grey objects left: marking is done. Every black object is alive.'; }
        else {
          const o = grey.pop(); cur = o; state[o] = 'black';
          const found = [];
          for (const e of g.edges) {
            if (e.a !== o || e.cut) continue;
            e.hot = true;
            if (state[e.b] === 'white') { state[e.b] = 'grey'; grey.push(e.b); found.push(e.b); }
          }
          const kids = g.edges.filter(e => e.a === o && !e.cut).length;
          msg = `Scan ${o}: ${kids ? `follow its ${kids} pointer${kids > 1 ? 's' : ''}` : 'it has no pointers'}${found.length ? `, shade ${found.join(', ')} grey` : kids ? ', nothing new' : ''}. ${o} is black.`;
        }
      } else if (phase === 'done') {
        const dead = objs.filter(id => state[id] === 'white');
        dead.forEach(id => (state[id] = 'freed'));
        phase = 'swept';
        msg = dead.length ? `Sweep: the ${dead.length} white objects (${dead.join(', ')}) are freed. Their memory is reused by the next allocations.` : 'Sweep: nothing is white, nothing to free.';
      }
      render();
      return phase !== 'swept';
    }
    function stop() { if (timer) clearInterval(timer); timer = null; $('#tri-play').textContent = '▶ play'; }
    function play() {
      if (timer) return stop();
      if (phase === 'swept') reset();
      if (reduceMotion()) { while (step()); return; }
      $('#tri-play').textContent = '❚❚ pause';
      timer = setInterval(() => { if (!step()) stop(); }, 750);
    }
    function render() {
      view.draw(g, state, { cur });
      const count = s => objs.filter(id => state[id] === s).length;
      out.innerHTML = `<div>${msg}</div><div class="small">grey stack: [${grey.join(', ')}] · black ${count('black')} · white ${count('white')}${count('freed') ? ` · freed ${count('freed')}` : ''}</div>`;
    }
    cv.addEventListener('click', e => {
      const n = view.hit(g, e); if (!n) return;
      const into = g.edges.filter(x => x.b === n.id);
      if (!into.length) return;
      const cut = !into[0].cut;
      into.forEach(x => (x.cut = cut));
      reset(`${cut ? 'Cut' : 'Restored'} the pointer${into.length > 1 ? 's' : ''} to ${n.id}. Press ▶ play to collect again.`);
    });
    $('#tri-play').addEventListener('click', play);
    $('#tri-step').addEventListener('click', () => { stop(); if (phase === 'swept') reset(); else step(); });
    $('#tri-reset').addEventListener('click', () => { g.edges.forEach(e => (e.cut = false)); reset(); });
    PYHOOKS.tri = {
      inject: () => ({
        roots: g.edges.filter(e => !e.cut && g.nodes.find(n => n.id === e.a).root).map(e => e.b),
        pointers: g.edges.filter(e => !e.cut && !g.nodes.find(n => n.id === e.a).root).map(e => [e.a, e.b]),
        objects: objs,
      }),
    };
    fitCanvas(cv, w => (w < 520 ? 0.78 : 0.46), () => view.draw(g, state || {}, { cur }), 380);
    reset();
  })();

  // ===================================================================================
  // Demo 2 · the lost object, and the write barrier
  // ===================================================================================
  (() => {
    const fig = $('#bar'); if (!fig) return;
    const cv = $('#bar-cv'), out = $('#bar-out'), view = graphView(cv);
    let i = -1, barrier = false;
    const N = 5;
    function snap() {
      const s = { A: 'white', B: 'white', C: 'white' };
      const AC = { a: 'A', b: 'C' }, BC = { a: 'B', b: 'C' };
      const edges = [{ a: 'stack', b: 'A' }, { a: 'stack', b: 'B' }, BC];
      let msg = 'Before marking: A, B and C are white. B points to C.', cur = null, note = null;
      if (i >= 0) { s.A = 'grey'; s.B = 'grey'; msg = 'The GC scans the stack: A and B turn grey.'; }
      if (i >= 1) { s.A = 'black'; cur = 'A'; msg = 'The GC scans A. It has no pointers, so A is black: the GC will never look at it again this cycle.'; }
      if (i >= 2) {
        edges.push(AC); cur = null;
        if (i === 2) AC.hot = true;
        if (barrier) s.C = 'grey';
        msg = barrier ? 'Your goroutine runs <code>A.next = C</code>. The write barrier runs with the store and shades C grey.' : 'Your goroutine runs <code>A.next = C</code>. A black object now points to a white one, and nobody tells the GC.';
      }
      if (i >= 3) {
        BC.cut = true; if (i === 3) BC.dead = true;
        msg = barrier ? 'Your goroutine runs <code>B.next = nil</code>. The barrier shades the old value too: C, already grey.' : 'Your goroutine runs <code>B.next = nil</code>. Now only A, the black one, points to C.';
      }
      if (i >= 4) {
        s.B = 'black'; cur = 'B';
        if (barrier) { s.C = 'black'; msg = 'The GC scans B, then C. No grey left: marking is done.'; }
        else msg = 'The GC scans B: its pointer is gone, nothing to follow. No grey left: marking is done.';
      }
      if (i >= 5) {
        cur = null;
        if (s.C === 'white') { s.C = 'freed'; AC.dead = true; note = { s: '💥 A points to freed memory', x: 0.62, y: 0.95 }; msg = '<span class="warn">Sweep frees C, which is still in use.</span> The next allocation reuses its memory and <code>A.next</code> now points at someone else\'s data.'; }
        else msg = 'Sweep: nothing is white. C survives, as it should.';
      }
      return { s, edges, msg, cur, note };
    }
    const nodes = [{ id: 'stack', root: 1, y: 0.42 }, { id: 'A', x: 0.25, y: 0.1 }, { id: 'B', x: 0.25, y: 0.74 }, { id: 'C', x: 0.85, y: 0.42 }];
    function render() {
      const { s, edges, msg, cur, note } = snap();
      view.draw({ nodes, edges }, s, { cur, note });
      out.innerHTML = `<div>${msg}</div><div class="small">step ${i + 1} of ${N + 1} · ${barrier ? 'write barrier on' : 'no write barrier'}</div>`;
      $('#bar-next').disabled = i >= N;
    }
    const setChips = () => $$('[data-bar]', fig).forEach(b => b.classList.toggle('on', (b.dataset.bar === 'on') === barrier));
    $$('[data-bar]', fig).forEach(b => b.addEventListener('click', () => { barrier = b.dataset.bar === 'on'; setChips(); render(); }));
    $('#bar-next').addEventListener('click', () => { if (i < N) i++; render(); });
    $('#bar-reset').addEventListener('click', () => { i = -1; render(); });
    setChips();
    fitCanvas(cv, w => (w < 520 ? 0.7 : 0.36), render, 300);
  })();

  // ===================================================================================
  // Demo 3 · the pacer: GOGC and GOMEMLIMIT
  // ===================================================================================
  const ROOTS = 8, SCAN = 2000, SPAN_T = 10;   // MB of stacks + globals; MB/s the background mark workers scan (2 of 8 cores); seconds shown
  function pace({ live, rate, gogc, limit }) {
    const goalOf = m => Math.min(gogc == null ? Infinity : m + (m + ROOTS) * gogc / 100, limit == null ? Infinity : limit);
    const Tm0 = (live + ROOTS) / SCAN;            // mark time at the normal 25% CPU
    const dt = 0.002, pts = [], marks = [];
    let h = live, marked = live, goal = goalOf(marked), t = 0, mark = null, peak = h, cpu = 0;
    while (t < SPAN_T) {
      if (!mark && h >= goal - rate * Tm0) {
        const room = goal - h >= rate * Tm0 * 0.5;   // enough headroom to mark at 25%? otherwise assists push GC to 50%
        mark = { t0: t, left: room ? Tm0 : Tm0 / 2, frac: room ? 0.25 : 0.5, goal };
      }
      h += rate * dt; t += dt;
      if (mark) {
        mark.left -= dt;
        if (mark.left <= 0) {
          const len = t - mark.t0;
          marks.push({ t0: mark.t0, t1: t, frac: mark.frac, goal: mark.goal });
          cpu += len * mark.frac;
          marked = live + rate * len;               // objects allocated during the mark are born black: they survive this cycle
          peak = Math.max(peak, h);
          h = marked; goal = goalOf(marked); mark = null;
        }
      }
      peak = Math.max(peak, h);
      if (pts.length === 0 || t - pts[pts.length - 1][0] >= 0.01 || !mark) pts.push([t, h]);
    }
    return { pts, marks, peak, cycles: marks.length / SPAN_T, cpu: cpu / SPAN_T, goal: goalOf(marked), marked, tm: Tm0 };
  }
  (() => {
    const fig = $('#pace'); if (!fig) return;
    const cv = $('#pace-cv'), out = $('#pace-out');
    const P = { live: 200, rate: 400, gogc: 100, limit: null }, LIM0 = 500;
    let limOn = false, gogcOff = false, R = null;
    const sl = id => $('#' + id);
    const params = () => ({ live: P.live, rate: P.rate, gogc: gogcOff ? null : P.gogc, limit: limOn ? P.limit : null });

    const upTex = mathUpdater('pace', () => {
      // the last cycle's marked heap: the live heap plus what was allocated (born black) while it marked
      const p = params(), m = fmt(R.marked, 0), g = p.gogc == null ? '\\infty' : fmt(R.marked + (R.marked + ROOTS) * p.gogc / 100, 0);
      tex($('#pace-tex'), `T_{\\text{mark}} = \\frac{${p.live} + ${ROOTS}}{${SCAN}\\,\\text{MB/s}} = ${fmt(R.tm * 1000, 0)}\\,\\text{ms}` +
        `\\qquad \\text{marked} \\approx ${p.live} + ${p.rate} \\times ${fmt((R.marked - p.live) / p.rate, 3)}\\,\\text{s} = ${m}\\,\\text{MB}` +
        `\\qquad \\text{goal} = ${m} + (${m} + ${ROOTS}) \\times \\frac{${p.gogc == null ? '\\text{off}' : p.gogc}}{100} = ${g}\\,\\text{MB}` +
        (p.limit != null ? `\\quad\\Rightarrow\\quad \\min(\\text{goal}, ${p.limit}) = ${fmt(R.goal, 0)}\\,\\text{MB}` : ''));
    });

    function draw() {
      const ctx = cv.getContext('2d'), W = cv._w, H = cv._h;
      ctx.clearRect(0, 0, W, H);
      const p = params(), padL = 48, padR = 12, padT = 24, padB = 28;
      const top = Math.max(R.peak, p.limit || 0, p.live * 1.3) * 1.12;
      const X = t => padL + (t / SPAN_T) * (W - padL - padR), Y = v => padT + (1 - Math.min(v, top) / top) * (H - padT - padB);
      // mark phases
      for (const m of R.marks) { ctx.fillStyle = m.frac > 0.25 ? 'rgba(204,42,65,0.22)' : 'rgba(204,42,65,0.09)'; ctx.fillRect(X(m.t0), padT, Math.max(1, X(m.t1) - X(m.t0)), H - padT - padB); }
      // axes and ticks
      ctx.strokeStyle = LINE; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(padL, padT); ctx.lineTo(padL, H - padB); ctx.lineTo(W - padR, H - padB); ctx.stroke();
      const stepMB = [50, 100, 200, 250, 500, 1000, 2000, 5000].find(s => top / s <= 5) || 10000;
      for (let v = 0; v <= top; v += stepMB) { text(ctx, `${v}`, padL - 6, Y(v) + 4, { color: MUTED, size: 11, align: 'right' }); }
      text(ctx, 'MB', padL - 6, 12, { color: MUTED, size: 11, align: 'right' });
      for (let s = 0; s <= SPAN_T; s += 2) text(ctx, `${s}s`, X(s), H - padB + 16, { color: MUTED, size: 11, align: 'center' });
      // live heap
      ctx.setLineDash([5, 4]); ctx.strokeStyle = TEAL; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(padL, Y(p.live)); ctx.lineTo(W - padR, Y(p.live)); ctx.stroke();
      if (p.limit != null) { ctx.strokeStyle = RED; ctx.beginPath(); ctx.moveTo(padL, Y(p.limit)); ctx.lineTo(W - padR, Y(p.limit)); ctx.stroke(); }
      ctx.setLineDash([]);
      // heap in use
      ctx.strokeStyle = FG; ctx.lineWidth = 2; ctx.beginPath();
      R.pts.forEach(([t, v], k) => (k ? ctx.lineTo(X(t), Y(v)) : ctx.moveTo(X(t), Y(v)))); ctx.stroke();
      text(ctx, 'live heap', W - padR - 4, Y(p.live) + 14, { color: TEAL, size: 11, align: 'right' });
      if (p.limit != null) text(ctx, 'GOMEMLIMIT', W - padR - 4, Y(p.limit) - 5, { color: RED, size: 11, align: 'right' });
      if (R.peak >= top) text(ctx, '↑ still growing', padL + 8, padT + 12, { color: RED, size: 12, weight: '600' });
    }
    function update() {
      R = pace(params());
      const p = params();
      $('#pace-live-v').textContent = `${P.live} MB`; $('#pace-rate-v').textContent = `${P.rate}`; $('#pace-gogc-v').textContent = gogcOff ? 'off' : `${P.gogc}`;
      $('#pace-lim-v').textContent = limOn ? `${P.limit} MB` : 'off';
      sl('pace-lim').disabled = !limOn;
      $$('[data-gogc]', fig).forEach(b => b.classList.toggle('on', (b.dataset.gogc === 'off') === gogcOff));
      $$('[data-lim]', fig).forEach(b => b.classList.toggle('on', (b.dataset.lim === 'on') === limOn));
      let warn = '';
      if (!R.marks.length) warn = '<div class="warn">No GC at all: the heap grows until the machine runs out of memory.</div>';
      else if (R.marks.some(m => m.frac > 0.25)) warn = `<div class="warn">No headroom: the GC runs back to back and allocating goroutines have to help (mark assists). Go caps GC at about 50% of the CPU instead of spiralling${p.limit != null && R.peak > p.limit ? ', and the heap goes over the limit' : ''}.</div>`;
      out.innerHTML = `<div class="big">${fmt(R.cycles, 1)} GC cycles/s · peak heap ${fmt(R.peak, 0)} MB · GC CPU ≈ ${fmt(R.cpu * 100, 1)}%</div>${warn}`;
      draw(); upTex();
    }
    [['pace-live', 'live'], ['pace-rate', 'rate'], ['pace-gogc', 'gogc'], ['pace-lim', 'limit']].forEach(([id, k]) => {
      sl(id).addEventListener('input', () => { P[k] = +sl(id).value; if (k === 'gogc') gogcOff = false; update(); });
    });
    $$('[data-gogc]', fig).forEach(b => b.addEventListener('click', () => { gogcOff = b.dataset.gogc === 'off'; update(); }));
    $$('[data-lim]', fig).forEach(b => b.addEventListener('click', () => { limOn = b.dataset.lim === 'on'; if (limOn && P.limit == null) P.limit = LIM0; update(); }));
    $('#pace-reset').addEventListener('click', () => {
      Object.assign(P, { live: 200, rate: 400, gogc: 100, limit: LIM0 }); limOn = false; gogcOff = false;
      sl('pace-live').value = 200; sl('pace-rate').value = 400; sl('pace-gogc').value = 100; sl('pace-lim').value = LIM0; update();
    });
    P.limit = LIM0;
    PYHOOKS.pace = {
      inject: () => ({ live_mb: P.live, alloc_mb_s: P.rate, roots_mb: ROOTS, scan_mb_s: SCAN }),
      apply: ex => {
        const v = +ex.gogc;
        if (isFinite(v) && v > 0) { P.gogc = Math.round(clamp(v, 10, 400)); sl('pace-gogc').value = P.gogc; gogcOff = false; update(); }
      },
    };
    fitCanvas(cv, w => (w < 520 ? 0.75 : 0.4), () => { if (!R) R = pace(params()); draw(); }, 340);
    update();
  })();

  // ===================================================================================
  // Demo 4 · graph flood vs Green Tea (the signature)
  // ===================================================================================
  function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const NSPAN = 24, SLOTS = 16;   // 24 spans of 16 object slots: one size class, say 512-byte objects in 8 KiB spans
  function makeHeap(seed, locality) {
    const r = rng(seed), objs = [];          // objs[k] = {span, slot, ptrs: [k...]}
    for (let s = 0; s < NSPAN; s++) for (let k = 0; k < SLOTS; k++) if (r() < 0.72) objs.push({ span: s, slot: k, ptrs: [] });
    const bySpan = Array.from({ length: NSPAN }, () => []);
    objs.forEach((o, k) => bySpan[o.span].push(k));
    objs.forEach(o => {
      const n = r() < 0.15 ? 0 : r() < 0.35 ? 1 : r() < 0.75 ? 2 : 3;
      for (let j = 0; j < n; j++) {
        const same = r() < locality && bySpan[o.span].length > 1;
        const pool = same ? bySpan[o.span] : null;
        o.ptrs.push(same ? pool[Math.floor(r() * pool.length)] : Math.floor(r() * objs.length));
      }
    });
    const roots = []; while (roots.length < 6) { const k = Math.floor(r() * objs.length); if (!roots.includes(k)) roots.push(k); }
    return { objs, roots, bySpan };
  }
  // both markers expose: tick() -> scanned one object (false when done); state[k] 0 white,1 grey/seen,2 black/scanned; cur, curSpan, jumps, scanned, trail
  function floodMarker(H) {
    const st = new Uint8Array(H.objs.length), stack = [];
    const m = { st, cur: -1, curSpan: -1, jumps: 0, scanned: 0, trail: [], queued: null, name: 'flood' };
    H.roots.forEach(k => { if (!st[k]) { st[k] = 1; stack.push(k); } });
    m.tick = () => {
      if (!stack.length) { m.cur = -1; return false; }
      const k = stack.pop(), o = H.objs[k];
      if (o.span !== m.curSpan) { m.jumps++; m.trail.push(o.span); if (m.trail.length > 14) m.trail.shift(); m.curSpan = o.span; }
      m.cur = k; st[k] = 2; m.scanned++;
      for (const c of o.ptrs) if (!st[c]) { st[c] = 1; stack.push(c); }
      return true;
    };
    return m;
  }
  function teaMarker(H) {
    const st = new Uint8Array(H.objs.length), queue = [], queued = new Uint8Array(NSPAN);
    const m = { st, cur: -1, curSpan: -1, jumps: 0, scanned: 0, trail: [], queued, name: 'tea' };
    const see = k => {
      if (st[k]) return; st[k] = 1;
      const s = H.objs[k].span;
      if (s !== m.curSpan && !queued[s]) { queued[s] = 1; queue.push(s); }
    };
    H.roots.forEach(see);
    m.tick = () => {
      let next = -1;
      for (;;) {
        if (m.curSpan >= 0) next = H.bySpan[m.curSpan].find(k => st[k] === 1) ?? -1;
        if (next >= 0) break;
        if (!queue.length) { m.cur = -1; m.curSpan = -1; return false; }
        const s = queue.shift(); queued[s] = 0;
        m.curSpan = s; m.jumps++; m.trail.push(s); if (m.trail.length > 14) m.trail.shift();
      }
      m.cur = next; st[next] = 2; m.scanned++;
      for (const c of H.objs[next].ptrs) see(c);
      return true;
    };
    return m;
  }
  (() => {
    const fig = $('#tea'); if (!fig) return;
    const cvs = [$('#tea-a'), $('#tea-b')], outs = [$('#tea-a-out'), $('#tea-b-out')];
    let seed = 7, locality = 0.3, H, M, timer = null;
    function reset() {
      stop(); H = makeHeap(seed, locality); M = [floodMarker(H), teaMarker(H)];
      render();
    }
    function geom(cv) {
      const W = cv._w, H = cv._h, cols = 6, rows = NSPAN / cols, pad = 6;
      const bw = (W - 2 * pad) / cols, bh = (H - 2 * pad) / rows;
      return { pad, cols, bw, bh, at: s => [pad + (s % cols) * bw, pad + Math.floor(s / cols) * bh] };
    }
    function drawOne(cv, m) {
      const ctx = cv.getContext('2d'), W = cv._w, Hh = cv._h, G = geom(cv);
      ctx.clearRect(0, 0, W, Hh);
      const cell = Math.min((G.bw - 10) / 4, (G.bh - 10) / 4);
      const slotXY = (s, k) => { const [x, y] = G.at(s); const ox = (G.bw - cell * 4) / 2, oy = (G.bh - cell * 4) / 2; return [x + ox + (k % 4) * cell, y + oy + Math.floor(k / 4) * cell]; };
      for (let s = 0; s < NSPAN; s++) {
        const [x, y] = G.at(s);
        ctx.fillStyle = '#f8f7f5'; ctx.strokeStyle = LINE; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.roundRect(x + 2, y + 2, G.bw - 4, G.bh - 4, 4); ctx.fill(); ctx.stroke();
        if (m.queued && m.queued[s]) { ctx.strokeStyle = TEAL; ctx.setLineDash([4, 3]); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.roundRect(x + 2, y + 2, G.bw - 4, G.bh - 4, 4); ctx.stroke(); ctx.setLineDash([]); }
      }
      H.objs.forEach((o, k) => {
        const [x, y] = slotXY(o.span, o.slot), st = m.st[k];
        ctx.fillStyle = st === 2 ? FG : st === 1 ? GREY : WHITE;
        ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
        if (st === 0) { ctx.strokeStyle = GREY; ctx.lineWidth = 1; ctx.strokeRect(x + 1.5, y + 1.5, cell - 3, cell - 3); }
      });
      // the jump trail between span centres, newest brightest
      const ctr = s => { const [x, y] = G.at(s); return [x + G.bw / 2, y + G.bh / 2]; };
      for (let j = 1; j < m.trail.length; j++) {
        const [x0, y0] = ctr(m.trail[j - 1]), [x1, y1] = ctr(m.trail[j]);
        ctx.globalAlpha = 0.12 + 0.6 * (j / m.trail.length);
        ctx.strokeStyle = RED; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      if (m.curSpan >= 0) { const [x, y] = G.at(m.curSpan); ctx.strokeStyle = RED; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.roundRect(x + 2, y + 2, G.bw - 4, G.bh - 4, 4); ctx.stroke(); }
      if (m.cur >= 0) {
        const [x, y] = slotXY(H.objs[m.cur].span, H.objs[m.cur].slot);
        ctx.strokeStyle = RED; ctx.lineWidth = 1.2;
        for (const c of H.objs[m.cur].ptrs) { const [cx, cy] = slotXY(H.objs[c].span, H.objs[c].slot); ctx.beginPath(); ctx.moveTo(x + cell / 2, y + cell / 2); ctx.lineTo(cx + cell / 2, cy + cell / 2); ctx.stroke(); }
      }
    }
    function render() {
      M.forEach((m, j) => drawOne(cvs[j], m));
      const per = m => (m.jumps ? fmt(m.scanned / m.jumps, 1) : '–');
      M.forEach((m, j) => { outs[j].innerHTML = `scanned <b>${m.scanned}</b> · jumps <b>${m.jumps}</b> · ${per(m)} objects per jump`; });
      $('#tea-loc-v').textContent = `${Math.round(locality * 100)}%`;
      const done = M.every(m => m.cur < 0 && m.scanned > 0);
      $('#tea-sum').innerHTML = done
        ? `Both marked the same ${M[0].scanned} live objects. Green Tea jumped <b>${M[1].jumps}</b> times instead of <b>${M[0].jumps}</b>: <b>${fmt(100 * (1 - M[1].jumps / M[0].jumps), 0)}% fewer</b> trips to a new span.`
        : `${H.objs.length} objects in ${NSPAN} spans · ${H.roots.length} roots · ${Math.round(locality * 100)}% of pointers stay in their own span`;
    }
    function tick() { const a = M[0].tick(), b = M[1].tick(); render(); return a || b; }
    function stop() { if (timer) clearInterval(timer); timer = null; $('#tea-play').textContent = '▶ mark'; }
    function play() {
      if (timer) return stop();
      if (M.every(m => m.cur < 0 && m.scanned > 0)) reset();
      if (reduceMotion()) { while (M[0].tick() | M[1].tick()); render(); return; }
      $('#tea-play').textContent = '❚❚ pause';
      timer = setInterval(() => { if (!tick()) stop(); }, 70);
    }
    $('#tea-play').addEventListener('click', play);
    $('#tea-step').addEventListener('click', () => { stop(); tick(); });
    $('#tea-reset').addEventListener('click', reset);
    $('#tea-new').addEventListener('click', () => { seed = (seed * 7919 + 13) % 100000; reset(); });
    $('#tea-loc').addEventListener('input', e => { locality = +e.target.value / 100; reset(); });
    PYHOOKS.tea = {
      inject: () => ({ locality, seed, n_spans: NSPAN, slots: SLOTS }),
      apply: ex => { const v = +ex.locality; if (isFinite(v)) { locality = clamp(v, 0, 0.9); $('#tea-loc').value = Math.round(locality * 100); reset(); } },
    };
    H = makeHeap(seed, locality); M = [floodMarker(H), teaMarker(H)];
    cvs.forEach(cv => fitCanvas(cv, 4 / 6 + 0.02, () => render()));
    reset();
  })();

  // ---------- typeset the static math ($$ … $$ and \( … \)) in the prose, drawers and cheat sheet ----------
  const typeset = () => window.renderMathInElement && window.renderMathInElement(document.body, {
    delimiters: [{ left: '$$', right: '$$', display: true }, { left: '\\(', right: '\\)', display: false }],
    ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'], throwOnError: false,
  });
  if (window.renderMathInElement) { typeset(); fitMathSoon(); } else window.addEventListener('load', () => { typeset(); fitMathSoon(); });
})();
