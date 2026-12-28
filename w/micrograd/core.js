// Building micrograd: the engine, the expression parser, the graph layout and the two datasets. No DOM.
// Every demo in demos.js uses it, and it also loads in Node (module.exports at the end), so the numbers
// quoted in the text can be checked by a script.

const MG = (() => {
  // ---------- seeded randomness, so the page tells the same story every time ----------
  function rng(seed) {
    return () => {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gauss(r) { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }

  // ---------- the ops: how each one computes its output, and its local slopes ----------
  // fwd(xs, k) → output; loc(xs, out, k) → d out / d xs[i] for each input. k is the exponent for pow.
  const OPS = {
    '+': { fwd: ([a, b]) => a + b, loc: () => [1, 1], sym: '+' },
    '−': { fwd: ([a, b]) => a - b, loc: () => [1, -1], sym: '−' },
    '×': { fwd: ([a, b]) => a * b, loc: ([a, b]) => [b, a], sym: '×' },
    '÷': { fwd: ([a, b]) => a / b, loc: ([a, b]) => [1 / b, -a / (b * b)], sym: '÷' },
    'neg': { fwd: ([a]) => -a, loc: () => [-1], sym: '−' },
    'pow': { fwd: ([a], k) => a ** k, loc: ([a], o, k) => [k * a ** (k - 1)], sym: '^' },
    'tanh': { fwd: ([a]) => Math.tanh(a), loc: (xs, t) => [1 - t * t], sym: 'tanh' },
    'exp': { fwd: ([a]) => Math.exp(a), loc: (xs, e) => [e], sym: 'exp' },
    'relu': { fwd: ([a]) => (a > 0 ? a : 0), loc: ([a]) => [a > 0 ? 1 : 0], sym: 'relu' },
  };

  // ---------- Value: a number that remembers where it came from ----------
  let ids = 0;
  class Value {
    constructor(data, prev = [], op = '', label = '', k) {
      this.data = data; this.grad = 0;
      this.prev = prev; this.op = op; this.label = label; this.k = k;
      this.local = prev.length ? OPS[op].loc(prev.map(p => p.data), data, k) : [];
      this.id = ids++;
    }
    static of(v) { return v instanceof Value ? v : new Value(v); }
    add(o) { return mk('+', [this, Value.of(o)]); }
    sub(o) { return mk('−', [this, Value.of(o)]); }
    mul(o) { return mk('×', [this, Value.of(o)]); }
    div(o) { return mk('÷', [this, Value.of(o)]); }
    neg() { return mk('neg', [this]); }
    pow(k) { return mk('pow', [this], k); }
    tanh() { return mk('tanh', [this]); }
    exp() { return mk('exp', [this]); }
    relu() { return mk('relu', [this]); }
    // recompute this node from its inputs (after a leaf changed)
    refresh() {
      if (!this.prev.length) return;
      const xs = this.prev.map(p => p.data);
      this.data = OPS[this.op].fwd(xs, this.k);
      this.local = OPS[this.op].loc(xs, this.data, this.k);
    }
    // micrograd's _backward: hand my grad to each input, times its local slope.
    // accumulate=false is the bug from the lecture: `=` instead of `+=`.
    pushGrad(accumulate = true) {
      this.prev.forEach((p, i) => { const g = this.grad * this.local[i]; p.grad = accumulate ? p.grad + g : g; });
    }
  }
  function mk(op, prev, k) { return new Value(OPS[op].fwd(prev.map(p => p.data), k), prev, op, '', k); }

  // every node reachable from root, children before parents (micrograd's build_topo, without recursion)
  function topo(root) {
    const out = [], seen = new Set(), stack = [[root, 0]];
    seen.add(root);
    while (stack.length) {
      const top = stack[stack.length - 1], [v, i] = top;
      if (i < v.prev.length) {
        top[1]++;
        const c = v.prev[i];
        if (!seen.has(c)) { seen.add(c); stack.push([c, 0]); }
      } else { stack.pop(); out.push(v); }
    }
    return out;
  }
  // the recursive version, step by step, for the topo-sort animation: [{kind:'visit'|'emit', v}]
  function topoTrace(root) {
    const ev = [], seen = new Set();
    (function build(v) {
      if (seen.has(v)) { ev.push({ kind: 'skip', v }); return; }
      seen.add(v); ev.push({ kind: 'visit', v });
      [...v.prev].sort((x, y) => (x.label < y.label ? -1 : 1)).forEach(build);
      ev.push({ kind: 'emit', v });
    })(root);
    return ev;
  }
  // zero=false skips zeroing: the forgotten zero_grad, where old grads pile onto new ones
  function backward(root, { accumulate = true, order = topo(root), zero = true } = {}) {
    if (zero) order.forEach(v => { v.grad = 0; });
    root.grad = 1;
    for (let i = order.length - 1; i >= 0; i--) order[i].pushGrad(accumulate);
    return order;
  }
  function forward(order) { order.forEach(v => v.refresh()); }

  // ---------- a tiny language for the graph demos: lines of `name = expression` ----------
  // numbers, names, + − * / **, unary minus, ( ), tanh(x) exp(x) relu(x) and x.tanh() etc.
  // A line whose right side has no names is a leaf (a knob you can drag). The last line is the output.
  function tokenize(s) {
    const t = [], re = /\s*(\d+\.?\d*(?:e-?\d+)?|\.\d+|[A-Za-z_][A-Za-z_0-9]*|\*\*|[-+*/().=])/y;
    let m; re.lastIndex = 0;
    while (re.lastIndex < s.length) {
      const at = re.lastIndex;
      m = re.exec(s);
      if (!m) { if (/^\s*$/.test(s.slice(at))) break; throw new Error(`I don't understand "${s.slice(at).trim()[0]}"`); }
      t.push(m[1]);
    }
    return t;
  }
  const FUNCS = ['tanh', 'exp', 'relu'];
  function parse(src) {
    const env = {}, lines = src.split('\n').map(l => l.replace(/#.*/, '').trim()).filter(Boolean);
    if (!lines.length) throw new Error('write at least one line, like  a = 2');
    let last = null;
    lines.forEach((line, li) => {
      const m = line.match(/^([A-Za-z_][A-Za-z_0-9]*)\s*=\s*(.+)$/);
      if (!m) throw new Error(`line ${li + 1}: expected  name = expression`);
      const [, name, rhs] = m;
      if (FUNCS.includes(name)) throw new Error(`line ${li + 1}: "${name}" is a function name, pick another`);
      const toks = tokenize(rhs);
      let p = 0;
      const peek = () => toks[p], eat = x => { if (toks[p] !== x) throw new Error(`line ${li + 1}: expected "${x}"${toks[p] ? ` near "${toks[p]}"` : ' at the end'}`); p++; };
      // each node is {num} (a plain number, not yet a Value) or {v} (a Value)
      const V = n => (n.v ? n.v : new Value(n.num, [], '', '', undefined));
      const bin = (op, a, b) => (a.v || b.v ? { v: V(a)[op](V(b)) } : { num: OPS[{ add: '+', sub: '−', mul: '×', div: '÷' }[op]].fwd([a.num, b.num]) });
      function expr() { let a = term(); while (peek() === '+' || peek() === '-') { const o = toks[p++]; a = bin(o === '+' ? 'add' : 'sub', a, term()); } return a; }
      function term() { let a = unary(); while (peek() === '*' || peek() === '/') { const o = toks[p++]; a = bin(o === '*' ? 'mul' : 'div', a, unary()); } return a; }
      function unary() { if (peek() === '-') { p++; const a = unary(); return a.v ? { v: a.v.neg() } : { num: -a.num }; } if (peek() === '+') { p++; return unary(); } return power(); }
      function power() {
        const a = postfix();
        if (peek() === '**') {
          p++; const e = unary();
          if (e.v) throw new Error(`line ${li + 1}: the exponent after ** must be a plain number`);
          return a.v ? { v: a.v.pow(e.num) } : { num: a.num ** e.num };
        }
        return a;
      }
      function postfix() {
        let a = primary();
        while (peek() === '.') {
          p++; const f = toks[p++];
          if (!FUNCS.includes(f)) throw new Error(`line ${li + 1}: ".${f}()" isn't one of .tanh() .exp() .relu()`);
          eat('('); eat(')');
          a = { v: V(a)[f]() };
        }
        return a;
      }
      function primary() {
        const x = toks[p++];
        if (x === undefined) throw new Error(`line ${li + 1}: the line ends too early`);
        if (x === '(') { const a = expr(); eat(')'); return a; }
        if (/^[\d.]/.test(x)) return { num: parseFloat(x) };
        if (FUNCS.includes(x)) { eat('('); const a = expr(); eat(')'); return { v: V(a)[x]() }; }
        if (/^[A-Za-z_]/.test(x)) { if (!env[x]) throw new Error(`line ${li + 1}: "${x}" isn't defined yet`); return { v: env[x] }; }
        throw new Error(`line ${li + 1}: unexpected "${x}"`);
      }
      const r = expr();
      if (p < toks.length) throw new Error(`line ${li + 1}: unexpected "${toks[p]}"`);
      let v;
      if (r.v) v = r.v; // `x = y` just gives y a second name; the node keeps its first label
      else { v = new Value(r.num); v.knob = true; }
      if (!v.label) v.label = name;
      env[name] = v; last = v;
    });
    if (last.prev.length === 0) throw new Error('the last line should combine other values, like  L = a * b');
    const order = topo(last);
    // numbers written inside an expression (the 2 in 2 * n) are constants: drawn small, not draggable
    order.forEach(v => { if (!v.prev.length && !v.knob) v.konst = true; });
    return { root: last, order, env };
  }

  // numerical slope of root with respect to leaf, by nudging: (f(x+h) − f(x−h)) / 2h
  function nudge(leaf, root, order, h = 1e-4) {
    const x0 = leaf.data;
    leaf.data = x0 + h; forward(order); const up = root.data;
    leaf.data = x0 - h; forward(order); const dn = root.data;
    leaf.data = x0; forward(order);
    return (up - dn) / (2 * h);
  }

  // ---------- layered layout: inputs on the left (or top), the output on the right (or bottom) ----------
  // returns {pos: Map(v → {layer, slot}), layers: [[v]], depth}
  function layout(order) {
    const L = new Map();
    order.forEach(v => { if (v.prev.length) L.set(v, 1 + Math.max(...v.prev.map(p => (p.prev.length ? L.get(p) : 0)))); });
    // leaves sit one layer before their first user
    const users = new Map(order.map(v => [v, []]));
    order.forEach(v => v.prev.forEach(p => users.get(p).push(v)));
    order.forEach(v => { if (!v.prev.length) L.set(v, Math.max(0, Math.min(...users.get(v).map(u => L.get(u))) - 1)); });
    // op nodes also move right next to their first user when that leaves no gap (keeps edges short)
    for (let i = order.length - 1; i >= 0; i--) {
      const v = order[i];
      if (!v.prev.length || !users.get(v).length) continue;
      const want = Math.min(...users.get(v).map(u => L.get(u))) - 1;
      if (want > L.get(v)) L.set(v, want);
    }
    // edges that skip layers get a virtual waypoint in each layer they cross, so they can be routed around boxes
    const up = new Map(), down = new Map(), routes = new Map();
    order.forEach(v => { up.set(v, []); down.set(v, []); });
    order.forEach(u => u.prev.forEach((c, i) => {
      let last = c; const chain = [];
      for (let l = L.get(c) + 1; l < L.get(u); l++) {
        const d = { dummy: true }; L.set(d, l); up.set(d, [last]); down.set(d, []); down.get(last).push(d); chain.push(d); last = d;
      }
      up.get(u).push(last); down.get(last).push(u);
      routes.set(u.id + '>' + i, chain);
    }));
    const all = [...L.keys()];
    const depth = Math.max(...L.values()) + 1;
    const layers = Array.from({ length: depth }, () => []);
    all.forEach(v => layers[L.get(v)].push(v));
    // barycentre sweeps to reduce crossings
    const slot = new Map();
    const setSlots = () => layers.forEach(ly => ly.forEach((v, i) => slot.set(v, i - (ly.length - 1) / 2)));
    setSlots();
    const mean = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
    for (let it = 0; it < 8; it++) {
      for (let d = 1; d < depth; d++) { layers[d].sort((a, b) => (mean(up.get(a).map(p => slot.get(p))) ?? 0) - (mean(up.get(b).map(p => slot.get(p))) ?? 0)); setSlots(); }
      for (let d = depth - 2; d >= 0; d--) { layers[d].sort((a, b) => (mean(down.get(a).map(u => slot.get(u))) ?? 0) - (mean(down.get(b).map(u => slot.get(u))) ?? 0)); setSlots(); }
    }
    return { L, slot, layers, depth, users, routes };
  }

  // ---------- the presets ----------
  const PRESETS = {
    lecture: { name: 'a·b + c, times f', src: 'a = 2\nb = -3\nc = 10\ne = a * b\nd = e + c\nf = -2\nL = d * f' },
    neuron: { name: 'a neuron', src: 'x1 = 2\nx2 = 0\nw1 = -3\nw2 = 1\nb = 6.8814\nx1w1 = x1 * w1\nx2w2 = x2 * w2\ns = x1w1 + x2w2\nn = s + b\no = tanh(n)' },
    neuronLong: { name: 'tanh, the long way', src: 'x1 = 2\nx2 = 0\nw1 = -3\nw2 = 1\nb = 6.8814\nx1w1 = x1 * w1\nx2w2 = x2 * w2\ns = x1w1 + x2w2\nn = s + b\nE = exp(2 * n)\no = (E - 1) / (E + 1)' },
    twice: { name: 'used twice', src: 'a = -2\nb = 3\nd = a * b\ne = a + b\nf = d * e' },
    double: { name: 'a + a', src: 'a = 3\nb = a + a' },
    order: { name: 'who goes first', src: 'a = 2\nb = -0.5\nc = a * b\nd = c + a\ne = tanh(d)\nf = e * c' },
    square: { name: 'x² − 4x', src: 'x = 3\nq = x * x\nr = 4 * x\ny = q - r' },
  };

  // ---------- neural nets out of Values (micrograd's nn.py) ----------
  function mlp(nin, nouts, { seed = 1, act = 'tanh', lastAct = act } = {}) {
    const r = rng(seed), sizes = [nin, ...nouts];
    const layers = nouts.map((n, li) => ({
      act: li === nouts.length - 1 ? lastAct : act,
      neurons: Array.from({ length: n }, () => ({
        w: Array.from({ length: sizes[li] }, () => new Value(r() * 2 - 1)),
        b: new Value(act === 'relu' ? 0 : r() * 2 - 1),
      })),
    }));
    const params = () => layers.flatMap(l => l.neurons.flatMap(n => [...n.w, n.b]));
    // with Values: builds the graph
    function call(x) {
      let h = x.map(Value.of);
      layers.forEach(l => {
        h = l.neurons.map(n => {
          let s = n.b;
          n.w.forEach((w, i) => { s = w.mul(h[i]).add(s); });
          return l.act === 'tanh' ? s.tanh() : l.act === 'relu' ? s.relu() : s;
        });
      });
      return h.length === 1 ? h[0] : h;
    }
    // plain numbers, no graph: for heatmaps
    function fast(x) {
      let h = x;
      layers.forEach(l => {
        h = l.neurons.map(n => {
          let s = n.b.data;
          for (let i = 0; i < n.w.length; i++) s += n.w[i].data * h[i];
          return l.act === 'tanh' ? Math.tanh(s) : l.act === 'relu' ? (s > 0 ? s : 0) : s;
        });
      });
      return h.length === 1 ? h[0] : h;
    }
    return { layers, params, call, fast, sizes };
  }
  const sum = vs => vs.reduce((a, b) => a.add(b));

  // the lecture's four examples: three inputs, a target of +1 or −1
  const TINY = { xs: [[2, 3, -1], [3, -1, 0.5], [0.5, 1, 1], [1, 1, -1]], ys: [1, -1, -1, 1] };
  function tinyLoss(net) {
    const preds = TINY.xs.map(x => net.call(x));
    const loss = sum(preds.map((p, i) => p.sub(TINY.ys[i]).pow(2)));
    return { loss, preds };
  }

  // two moons, as sklearn's make_moons(n, noise): labels −1 / +1
  function moons(n = 100, noise = 0.1, seed = 7) {
    const r = rng(seed), pts = [];
    const half = Math.floor(n / 2);
    for (let i = 0; i < half; i++) { const t = Math.PI * i / (half - 1); pts.push({ x: Math.cos(t) + noise * gauss(r), y: Math.sin(t) + noise * gauss(r), c: -1 }); }
    for (let i = 0; i < n - half; i++) { const t = Math.PI * i / (n - half - 1); pts.push({ x: 1 - Math.cos(t) + noise * gauss(r), y: 0.5 - Math.sin(t) + noise * gauss(r), c: 1 }); }
    return pts;
  }
  // micrograd's demo loss: SVM max-margin plus a little L2
  function moonsLoss(net, pts, alpha = 1e-4) {
    const scores = pts.map(p => net.call([p.x, p.y]));
    const losses = scores.map((s, i) => s.mul(-pts[i].c).add(1).relu());
    const data = sum(losses).mul(1 / pts.length);
    const reg = sum(net.params().map(p => p.mul(p))).mul(alpha);
    const acc = scores.filter((s, i) => (s.data > 0) === (pts[i].c > 0)).length / pts.length;
    return { loss: data.add(reg), acc };
  }

  return { rng, gauss, OPS, Value, topo, topoTrace, backward, forward, parse, nudge, layout, PRESETS, mlp, sum, TINY, tinyLoss, moons, moonsLoss };
})();

if (typeof module !== 'undefined') module.exports = MG;
