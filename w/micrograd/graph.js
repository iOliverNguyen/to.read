// Building micrograd: the expression-graph view (SVG) and the controller that steps backward through it.
// Uses the globals from /lib/ia/figure.js ($, NS, fmt, esc, reduceMotion) and MG from core.js.

// ---------- naming and formatting ----------
const GV = (() => {
  const nfmt = v => (!isFinite(v) ? (v > 0 ? '∞' : '−∞') : Math.abs(v) >= 100 ? fmt(v, 1) : Math.abs(v) >= 10 ? fmt(v, 2) : fmt(v, 3));
  const tnum = v => num(v, Math.abs(v) >= 10 ? 2 : 3); // for TeX
  const sym = v => MG.OPS[v.op].sym;
  // a short name for a node: its label, its value if it's a constant, or a tiny formula
  function name(v, depth = 0) {
    if (v.label) return v.label;
    if (!v.prev.length) return String(+v.data.toFixed(4));
    if (depth > 1) return '…';
    const [a, b] = v.prev.map(p => name(p, depth + 1));
    if (v.op === 'neg') return `−${a}`;
    if (v.op === 'pow') return `${a}^${v.k}`;
    if (['tanh', 'exp', 'relu'].includes(v.op)) return `${v.op}(${a})`;
    return `(${a} ${sym(v)} ${b})`;
  }
  const short = v => { const n = name(v); return n.length <= 9 ? n.replace(/^\((.*)\)$/, '$1') : ''; };

  // ---------- the SVG view ----------
  // host: an element; opts.grad: show the grad line. Callbacks: onDrag(leaf), onClick(node).
  function view(host, { grad = true } = {}) {
    const self = { onDrag: null, onClick: null, g: null };
    let svg, boxes = new Map(), edges = [], vertical = false, lay;
    const BW = 104, BH = grad ? 44 : 28, KW = 46, KH = 24;

    function geom() {
      vertical = host.clientWidth > 0 && host.clientWidth < 540;
      const { layers, depth, L, slot } = lay;
      // waypoints for long edges: where a skipped layer's box area starts and ends
      const D = new Map();
      const maxN = Math.max(...layers.map(l => l.length));
      const P = new Map();
      if (!vertical) {
        const colW = 172, rowH = BH + 24, pad = 14;
        const W = pad * 2 + (depth - 1) * colW + BW + 34, H = pad * 2 + (maxN - 1) * rowH + BH;
        self.g.order.forEach(v => {
          const k = v.konst, w = k ? KW : BW, h = k ? KH : BH;
          const cx = pad + 34 + L.get(v) * colW + BW / 2 + (k ? BW / 2 - KW / 2 : 0), cy = H / 2 + slot.get(v) * rowH;
          P.set(v, { cx, cy, w, h, x: cx - w / 2, y: cy - h / 2 });
        });
        layers.forEach(ly => ly.forEach(v => { if (v.dummy) { const x = pad + 34 + L.get(v) * colW; D.set(v, { a: [x - 30, H / 2 + slot.get(v) * rowH], b: [x + BW, H / 2 + slot.get(v) * rowH] }); } }));
        return { W, H, P, D };
      }
      const colW = BW + 12, rowH = BH + 46, pad = 10;
      const W = pad * 2 + (maxN - 1) * colW + BW, H = pad * 2 + 30 + (depth - 1) * rowH + BH;
      self.g.order.forEach(v => {
        const k = v.konst, w = k ? KW : BW, h = k ? KH : BH;
        const cx = W / 2 + slot.get(v) * colW, cy = pad + 30 + L.get(v) * rowH + BH / 2 + (k ? BH / 2 - KH / 2 : 0);
        P.set(v, { cx, cy, w, h, x: cx - w / 2, y: cy - h / 2 });
      });
      layers.forEach(ly => ly.forEach(v => { if (v.dummy) { const x = W / 2 + slot.get(v) * colW, y = pad + 30 + L.get(v) * rowH; D.set(v, { a: [x, y - 30], b: [x, y + BH] }); } }));
      return { W, H, P, D };
    }
    const el = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; };

    function build() {
      host.innerHTML = '';
      const { W, H, P, D } = geom();
      svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'mg-graph' + (vertical ? ' vert' : ''), role: 'img', 'aria-label': 'The expression as a graph: inputs flow into operations, which flow into the output.' }, host);
      svg.style.maxWidth = W + 'px';
      el('defs', {}, svg).innerHTML = '<marker id="mg-ah" viewBox="0 0 10 10" refX="3" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L10,5 L0,10 L2.5,5 z" fill="#22272a"/></marker>';
      const gE = el('g', {}, svg), gB = el('g', {}, svg);
      boxes = new Map(); edges = [];
      self.g.order.forEach(v => {
        const p = P.get(v);
        // op badge, between the inputs and the box
        if (v.prev.length) {
          const bx = vertical ? p.cx : p.x - 22, by = vertical ? p.y - 22 : p.cy;
          v.prev.forEach((c, i) => {
            const q = P.get(c), way = (lay.routes.get(v.id + '>' + i) || []).map(w => D.get(w));
            const off = v.prev.length > 1 ? (i ? 4 : -4) : 0;
            // a smooth S-curve between two points, leaving and arriving along the flow direction
            const sc = ([x0, y0], [x1, y1]) => { if (!vertical) { const m = (x0 + x1) / 2; return ` C${m},${y0} ${m},${y1} ${x1},${y1}`; } const m = (y0 + y1) / 2; return ` C${x0},${m} ${x1},${m} ${x1},${y1}`; };
            let pt = vertical ? [q.cx, q.y + q.h] : [q.x + q.w, q.cy], d = `M${pt[0]},${pt[1]}`;
            way.forEach(w => { d += sc(pt, w.a) + ` L${w.b[0]},${w.b[1]}`; pt = w.b; });
            const end = vertical ? [bx + off, by - 17] : [bx - 17, by + off];
            d += sc(pt, end) + (vertical ? ` L${end[0]},${by - 13}` : ` L${bx - 13},${end[1]}`);
            const path = el('path', { d, class: 'mg-edge' }, gE);
            edges.push({ from: c, to: v, path });
          });
          el('path', { d: vertical ? `M${bx},${by + 12} L${bx},${p.y}` : `M${bx + 12},${by} L${p.x},${by}`, class: 'mg-edge' }, gE);
          const s = MG.OPS[v.op].sym, wide = s.length > 2;
          el('circle', { cx: bx, cy: by, r: 12, class: 'mg-op' }, gB);
          const t = el('text', { x: bx, y: by + (wide ? 3 : 5), 'text-anchor': 'middle', class: 'mg-opt' + (wide ? ' sm' : '') }, gB);
          t.textContent = v.op === 'pow' ? `^${+v.k.toFixed(2)}` : s;
        }
        const g = el('g', { class: 'mg-node' + (v.knob ? ' knob' : '') + (v.konst ? ' konst' : '') }, gB);
        const r = el('rect', { x: p.x, y: p.y, width: p.w, height: p.h, rx: 6 }, g);
        let lab, dat, gr;
        if (v.konst) {
          dat = el('text', { x: p.cx, y: p.cy + 4, 'text-anchor': 'middle', class: 'mg-k' }, g);
        } else {
          lab = el('text', { x: p.x + 7, y: p.y + 18, class: 'mg-lab' }, g); lab.textContent = short(v);
          dat = el('text', { x: p.x + p.w - 7, y: p.y + 18, 'text-anchor': 'end', class: 'mg-dat' }, g);
          if (grad) {
            el('text', { x: p.x + 7, y: p.y + 36, class: 'mg-gl' }, g).textContent = 'grad';
            gr = el('text', { x: p.x + p.w - 7, y: p.y + 36, 'text-anchor': 'end', class: 'mg-gr' }, g);
          }
        }
        if (v.knob) {
          g.setAttribute('tabindex', '0');
          g.setAttribute('aria-label', `${v.label}: drag sideways or use the arrow keys to change it`);
          drag(g, v);
        }
        g.addEventListener('click', () => { if (!g._dragged && self.onClick) self.onClick(v); });
        boxes.set(v, { g, r, dat, gr, lab });
      });
    }

    // drag a knob sideways (or up/down on a phone layout) to change its value
    function drag(g, v) {
      let x0, y0, d0, id = null;
      g.addEventListener('pointerdown', e => {
        id = e.pointerId; x0 = e.clientX; y0 = e.clientY; d0 = v.data; g._dragged = false;
        g.setPointerCapture(id); g.classList.add('drag'); e.preventDefault();
      });
      g.addEventListener('pointermove', e => {
        if (e.pointerId !== id) return;
        const dx = e.clientX - x0, dy = y0 - e.clientY, dd = Math.abs(dx) > Math.abs(dy) ? dx : dy;
        if (Math.abs(dd) > 2) g._dragged = true;
        if (!g._dragged) return;
        v.data = Math.round((d0 + dd * (e.shiftKey ? 0.002 : 0.02)) * 1000) / 1000;
        self.onDrag && self.onDrag(v);
      });
      const up = e => { if (e.pointerId !== id) return; id = null; g.classList.remove('drag'); setTimeout(() => { g._dragged = false; }, 0); };
      g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
      g.addEventListener('keydown', e => {
        const st = e.shiftKey ? 0.01 : 0.1;
        const k = { ArrowRight: st, ArrowUp: st, ArrowLeft: -st, ArrowDown: -st }[e.key];
        if (k == null) return;
        e.preventDefault(); v.data = Math.round((v.data + k) * 1000) / 1000; self.onDrag && self.onDrag(v);
      });
    }

    // st: { known: Set of nodes whose grad has been touched, final: Set, cur: node, flow: [children of cur], done: Set (manual mode), mark: Map(node → 'bad'|'ok') }
    self.paint = (st = {}) => {
      const known = st.known || new Set(), mx = Math.max(1e-9, ...self.g.order.filter(v => known.has(v)).map(v => Math.abs(v.grad)));
      boxes.forEach((b, v) => {
        b.dat.textContent = v.konst ? nfmt(v.data) : nfmt(v.data);
        if (b.gr) {
          const k = known.has(v);
          b.gr.textContent = k ? nfmt(v.grad) + (st.final && !st.final.has(v) ? '…' : '') : '?';
          b.gr.setAttribute('class', 'mg-gr' + (!k ? ' unk' : v.grad > 0 ? ' pos' : v.grad < 0 ? ' neg' : ''));
          const a = k ? (Math.abs(v.grad) / mx * 0.3).toFixed(3) : 0;
          b.r.style.fill = k && v.grad ? (v.grad > 0 ? `rgba(204,42,65,${a})` : `rgba(86,124,119,${a})`) : '';
        }
        b.g.classList.toggle('cur', st.cur === v);
        b.g.classList.toggle('done', !!(st.done && st.done.has(v)));
        b.g.classList.toggle('bad', !!(st.mark && st.mark.get(v) === 'bad'));
        b.g.classList.toggle('ok', !!(st.mark && st.mark.get(v) === 'ok'));
        b.g.classList.toggle('vis', !!(st.visit && st.visit === v));
      });
      edges.forEach(e => e.path.classList.toggle('flow', st.cur === e.to && !reduceMotion()));
      edges.forEach(e => e.path.classList.toggle('hot', st.cur === e.to));
    };
    self.set = g => { self.g = g; lay = MG.layout(g.order); build(); };
    let lastW = 0;
    new ResizeObserver(() => {
      const w = host.clientWidth; if (!self.g || Math.abs(w - lastW) < 2) return;
      const was = vertical; lastW = w;
      if ((w > 0 && w < 540) !== was) { build(); self.onRebuild && self.onRebuild(); }
    }).observe(host);
    return self;
  }

  // ---------- the stepper: one demo = presets + optional editor + view + backward steps ----------
  // cfg: { root (figure element), presets: [keys], src, editor, accumulate, onUpdate(state), mode: 'step'|'manual'|'forward' }
  function stepper(cfg) {
    const fig = cfg.fig, S = { k: 0, accumulate: cfg.accumulate !== false, check: null };
    const gv = view($('.mg-host', fig), { grad: cfg.mode !== 'forward' });
    const read = $('.mg-read', fig), err = $('.mg-err', fig), ta = $('textarea.mg-src', fig);
    let steps = [], g;
    S.gv = gv;

    function load(src) {
      try { g = MG.parse(src); } catch (e) { if (err) err.textContent = e.message; return false; }
      if (err) err.textContent = '';
      S.g = g; S.src = src; S.users = MG.layout(g.order).users;
      const nonleaf = g.order.filter(v => v.prev.length).reverse();
      steps = [{ seed: true, v: g.root }, ...nonleaf];
      S.steps = steps; S.k = 0; S.check = null; S.done = new Set(); S.mark = new Map(); S.clicks = [];
      gv.set(g);
      paint();
      return true;
    }
    // replay the first k steps from zero (after a leaf changed, or to jump)
    function replay() {
      g.order.forEach(v => { v.grad = 0; });
      for (let i = 0; i < S.k; i++) run(steps[i]);
    }
    function run(s) { if (s.seed) s.v.grad = 1; else s.pushGrad(S.accumulate); }
    function state() {
      const known = new Set(), final = new Set();
      for (let i = 0; i < S.k; i++) { const s = steps[i]; if (s.seed) known.add(s.v); else s.prev.forEach(p => known.add(p)); }
      if (cfg.mode === 'manual') S.done.forEach(v => v.prev.forEach(p => known.add(p)));
      if (cfg.mode === 'manual' && S.done.size) known.add(g.root);
      known.forEach(v => { if (S.users.get(v).every(u => (cfg.mode === 'manual' ? S.done.has(u) : steps.indexOf(u) > -1 && steps.indexOf(u) < S.k))) final.add(v); });
      if (known.has(g.root)) final.add(g.root);
      const cur = cfg.mode === 'manual' ? S.lastClick : S.k > 0 && !steps[S.k - 1].seed ? steps[S.k - 1] : null;
      return { known, final, cur, done: S.done, mark: S.mark, visit: S.visit };
    }
    function paint() {
      const st = state();
      S.st = st;
      gv.paint(st);
      if (cfg.onUpdate && S.ready) cfg.onUpdate(S, st);
    }
    gv.onDrag = () => {
      MG.forward(g.order);
      if (cfg.mode === 'manual') { g.order.forEach(v => { v.grad = 0; }); if (S.done.size) { g.root.grad = 1; S.clicks.forEach(v => v.pushGrad(true)); } }
      else replay();
      if (S.check) S.check = checks();
      paint();
    };
    gv.onRebuild = paint;
    // numerical check: nudge every knob a little, see how much the output moves
    function checks() { return g.order.filter(v => v.knob).map(v => ({ v, grad: v.grad, num: MG.nudge(v, g.root, g.order) })); }

    S.load = load; S.paint = paint; S.replay = replay; S.checks = checks;
    S.step = () => { if (S.k < steps.length) { run(steps[S.k]); S.k++; } paint(); };
    S.all = () => { S.k = steps.length; replay(); paint(); };
    S.reset = () => { S.k = 0; S.check = null; S.done = new Set(); S.mark = new Map(); S.clicks = []; S.lastClick = null; S.visit = null; replay(); g.order.forEach(v => { v.grad = 0; }); paint(); };
    S.runCheck = () => { if (S.k < steps.length) { S.k = steps.length; replay(); } S.check = checks(); paint(); };
    S.setAccumulate = a => { S.accumulate = a; replay(); if (S.check) S.check = checks(); paint(); };
    S.click = v => {}; // manual mode installs its own

    if (ta) {
      let t = null;
      ta.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { if (load(ta.value) && cfg.onEdit) cfg.onEdit(); }, 250); });
    }
    load(cfg.src);
    S.ready = true;
    return S;
  }

  // ---------- readout helpers ----------
  // what one backward step does, in words, with the numbers
  function explain(s, accumulate = true) {
    const pe = accumulate ? '+=' : '=';
    if (s.seed) return `<b>${esc(name(s.v))}.grad = 1</b>. Start at the output: nudging ${esc(name(s.v))} moves ${esc(name(s.v))} by exactly as much, so its slope with respect to itself is 1.`;
    const n = esc(name(s)), g = nfmt(s.grad);
    const lines = s.prev.map((c, i) => `<span class="mono">${esc(name(c))}.grad ${pe} ${g} × ${nfmt(s.local[i])} = ${nfmt(s.grad * s.local[i])}</span>`);
    const why = {
      '+': `<b>${n}</b> is a sum, and a sum passes blame straight through: each input gets ${n}.grad × 1.`,
      '−': `<b>${n}</b> is a difference: the first input gets ${n}.grad × 1, the second × −1.`,
      '×': `<b>${n}</b> is a product: each input gets ${n}.grad times <em>the other</em> input.`,
      '÷': `<b>${n}</b> = a ÷ b: a gets ${n}.grad × 1/b, and b gets ${n}.grad × −a/b².`,
      'neg': `<b>${n}</b> flips the sign, so it flips the blame: × −1.`,
      'pow': `<b>${n}</b> = a<sup>${s.k}</sup>: its local slope is ${s.k}·a<sup>${+(s.k - 1).toFixed(2)}</sup>.`,
      'tanh': `<b>${n}</b> = tanh(input): its local slope is 1 − ${n}² = 1 − ${nfmt(s.data)}² = ${nfmt(s.local[0])}.`,
      'exp': `<b>${n}</b> = e<sup>input</sup>, the function that is its own slope: local slope = ${n} itself.`,
      'relu': `<b>${n}</b> = relu(input): blame passes if the input was positive, and stops if not.`,
    }[s.op];
    return `${why}<br>${lines.join('<br>')}`;
  }
  // the nudge test as a small table
  function checkTable(rows) {
    return `<table class="mg-check"><tr><th></th><th>grad (backward)</th><th>nudge test</th><th></th></tr>${rows.map(r => {
      const ok = Math.abs(r.grad - r.num) < 1e-3 * Math.max(1, Math.abs(r.num));
      return `<tr><th>${esc(r.v.label)}</th><td>${nfmt(r.grad)}</td><td>${nfmt(r.num)}</td><td class="${ok ? 'ok' : 'bad'}">${ok ? '✓' : '✗'}</td></tr>`;
    }).join('')}</table>`;
  }
  return { view, stepper, explain, checkTable, name, short, nfmt, tnum };
})();
