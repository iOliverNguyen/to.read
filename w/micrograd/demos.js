// Building micrograd: every demo on the page.
// Uses the globals from /lib/ia/figure.js ($, $$, setup, evtPos, tex, mathUpdater, PYHOOKS, fmt, num, esc, ...),
// MG from core.js and GV from graph.js.

// the Value class from Demo 3's Python drawer, preloaded into the later drawers
const VALUE_PY = (() => {
  const ta = $('[data-py="blame"] textarea');
  const src = ta ? ta.textContent : '';
  const cut = src.indexOf('# run the figure');
  return 'import math\n' + (cut > 0 ? src.slice(src.indexOf('class Value'), cut) : '');
})();
const knobsOf = S => Object.fromEntries(S.g.order.filter(v => v.knob).map(v => [v.label, v.data]));
// the expression's source with the knobs at their current values
function liveSrc(S) {
  const k = knobsOf(S);
  return S.src.split('\n').map(l => { const m = l.match(/^\s*([A-Za-z_]\w*)\s*=/); return m && m[1] in k ? `${m[1]} = ${+k[m[1]].toFixed(4)}` : l; }).join('\n');
}
function chipGroup(host, onPick) {
  host.addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    $$('.chip', host).forEach(c => { c.classList.toggle('on', c === b); c.setAttribute('aria-pressed', c === b); });
    onPick(b);
  });
  $$('.chip', host).forEach(c => c.setAttribute('aria-pressed', c.classList.contains('on')));
}
const T = GV.tnum, N = GV.nfmt;

// ---------- Demo 1: nudge and measure ----------
(() => {
  const cv = $('#slope-cv'), hs = $('#slope-h');
  const f = x => 3 * x * x - 4 * x + 5, X0 = -1.5, X1 = 3.5, Y0 = -1, Y1 = 31;
  let x = 3, W = 0, H = 280;
  const h = () => 10 ** -(+hs.value);
  const px = v => 34 + (W - 44) * (v - X0) / (X1 - X0), py = v => 10 + (H - 34) * (1 - (v - Y0) / (Y1 - Y0));
  const ix = p => X0 + (p - 34) / (W - 44) * (X1 - X0);
  function draw() {
    W = cv.clientWidth || 600; H = W < 500 ? 230 : 280;
    const ctx = setup(cv, W, H);
    ctx.font = '11px JetBrains Mono, monospace'; ctx.lineWidth = 1;
    ctx.strokeStyle = '#d8d2cc'; ctx.fillStyle = MUTED;
    for (let v = 0; v <= 30; v += 10) { ctx.beginPath(); ctx.moveTo(34, py(v)); ctx.lineTo(W - 10, py(v)); ctx.stroke(); ctx.fillText(v, 4, py(v) + 4); }
    for (let v = -1; v <= 3; v++) { ctx.fillText(v, px(v) - 4, H - 8); }
    // curve
    ctx.strokeStyle = FG; ctx.lineWidth = 2; ctx.beginPath();
    for (let i = 0; i <= 200; i++) { const t = X0 + (X1 - X0) * i / 200; i ? ctx.lineTo(px(t), py(f(t))) : ctx.moveTo(px(t), py(f(t))); }
    ctx.stroke();
    const s = 6 * x - 4, hv = h(), sec = (f(x + hv) - f(x)) / hv;
    const line = (m, dash, col, w) => {
      ctx.save(); ctx.beginPath(); ctx.rect(34, 0, W - 44, H - 24); ctx.clip();
      ctx.setLineDash(dash); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath();
      ctx.moveTo(px(X0), py(f(x) + m * (X0 - x))); ctx.lineTo(px(X1), py(f(x) + m * (X1 - x))); ctx.stroke(); ctx.restore();
    };
    line(s, [5, 4], MUTED, 1.5);
    if (isFinite(sec)) line(sec, [], RED, 2);
    // the nudged point
    if (px(x + hv) - px(x) > 3) {
      ctx.fillStyle = '#fff'; ctx.strokeStyle = RED; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(px(x + hv), py(f(x + hv)), 5, 0, 7); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(px(x), py(f(x)), 7, 0, 7); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
  }
  function paint() {
    draw();
    const hv = h(), sec = (f(x + hv) - f(x)) / hv, s = 6 * x - 4;
    $('#slope-hv').textContent = 'h = ' + (+hs.value === 0 ? '1' : `10⁻${String(+hs.value).replace(/\d/g, d => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]).replace('.', '·')}`);
    const off = Math.abs(sec - s) > 1e-6 * Math.max(1, Math.abs(s)) && +hs.value > 7;
    $('#slope-read').innerHTML = `x = <b>${fmt(x)}</b> · rise ÷ run = (f(x + h) − f(x)) ÷ h = <b class="red">${isFinite(sec) ? (Math.abs(sec - Math.round(sec)) < 1e-9 ? fmt(sec, 2) : sec.toPrecision(8)) : '?'}</b> · true slope 6x − 4 = <b>${fmt(s, 3)}</b>` +
      (+hs.value >= 15.75 && sec === 0 ? ' · <b>x + h rounds back to x: the computer ran out of digits</b>' : off ? ' · rounding errors creep in' : '');
    upTex();
  }
  let drag = false;
  const move = e => { const [mx] = evtPos(cv, e); x = Math.round(clamp(ix(mx), -1.2, 3.2) * 100) / 100; paint(); };
  cv.addEventListener('pointerdown', e => { drag = true; cv.setPointerCapture(e.pointerId); move(e); });
  cv.addEventListener('pointermove', e => { if (drag) move(e); });
  cv.addEventListener('pointerup', () => { drag = false; });
  cv.tabIndex = 0;
  cv.addEventListener('keydown', e => { const d = { ArrowLeft: -0.05, ArrowRight: 0.05 }[e.key]; if (d) { e.preventDefault(); x = Math.round(clamp(x + d, -1.2, 3.2) * 100) / 100; paint(); } });
  hs.addEventListener('input', paint);
  const upTex = mathUpdater('slope', () => {
    const hv = h(), sec = (f(x + hv) - f(x)) / hv;
    tex($('#slope-tex'), `f'(x) = \\lim_{h \\to 0} \\frac{f(x+h) - f(x)}{h} \\approx \\frac{f(${num(x)} + ${hv === 1 ? '1' : `10^{-${hs.value}}`}) - f(${num(x)})}{${hv === 1 ? '1' : `10^{-${hs.value}}`}} = ${isFinite(sec) ? +sec.toPrecision(10) : '?'}`);
    tex($('#slope-tex2'), `f(x) = 3x^2 - 4x + 5 \\;\\Rightarrow\\; f'(x) = 6x - 4 = 6 \\cdot ${num(x)} - 4 = ${num(6 * x - 4)}`);
  });
  PYHOOKS.slope = { inject: () => ({ x }) };
  new ResizeObserver(() => draw()).observe(cv);
  paint();
})();

// ---------- Demo 2: the forward graph ----------
(() => {
  const S = GV.stepper({ fig: $('#value'), src: MG.PRESETS.lecture.src, mode: 'forward', onUpdate: () => paint() });
  function paint() {
    const k = knobsOf(S), e = k.a * k.b, d = e + k.c;
    $('#value-read').innerHTML = `e = a × b = <b>${N(e)}</b> · d = e + c = <b>${N(d)}</b> · L = d × f = <b class="red">${N(S.g.root.data)}</b>`;
    upTex();
  }
  const upTex = mathUpdater('value', () => {
    const k = knobsOf(S), e = k.a * k.b, d = e + k.c;
    tex($('#value-tex'), `\\begin{aligned} e &= a \\cdot b = ${T(k.a)} \\cdot ${T(k.b)} = ${T(e)} \\\\ d &= e + c = ${T(e)} + ${T(k.c)} = ${T(d)} \\\\ L &= d \\cdot f = ${T(d)} \\cdot ${T(k.f)} = ${T(d * k.f)} \\end{aligned}`);
  });
  PYHOOKS.value = { inject: () => knobsOf(S) };
  paint();
})();

// ---------- Demo 3: pass the blame back ----------
(() => {
  const fig = $('#blame'), keys = ['lecture', 'neuron', 'square', 'neuronLong'];
  const ph = $('#blame-presets'), ta = $('textarea.mg-src', fig);
  ph.innerHTML = keys.map((k, i) => `<button class="chip${i ? '' : ' on'}" data-k="${k}">${esc(MG.PRESETS[k].name)}</button>`).join('');
  ta.value = MG.PRESETS.lecture.src;
  const S = GV.stepper({ fig, src: MG.PRESETS.lecture.src, mode: 'step', onUpdate: () => paint(), onEdit: () => $$('.chip', ph).forEach(c => c.classList.remove('on')) });
  chipGroup(ph, b => { ta.value = MG.PRESETS[b.dataset.k].src; S.load(ta.value); $('.mg-err', fig).textContent = ''; });
  function paint() {
    const n = S.steps.length;
    let h;
    if (S.check) h = `<b>Nudge test.</b> Each input is nudged by ±0.0001 and the output re-computed, the slow way from Demo 1:` + GV.checkTable(S.check);
    else if (S.k === 0) h = `The forward pass is done: <b>${esc(GV.name(S.g.root))} = ${N(S.g.root.data)}</b>. No grads yet (the <b>?</b>s). Press <b>◀ backward step</b> to start at the output.`;
    else h = `<span class="mg-stepn">step ${S.k} of ${n}</span> ` + GV.explain(S.steps[S.k - 1]) + (S.k === n ? '<br><b>Done: every box has its grad.</b> Press <b>🔍 nudge test</b> to check them.' : '');
    $('#blame-read').innerHTML = h;
    $('#blame-step').disabled = S.k >= n;
    upTex();
  }
  $('#blame-step').onclick = () => { S.check = null; S.step(); };
  $('#blame-all').onclick = () => { S.check = null; S.all(); };
  $('#blame-check').onclick = () => S.runCheck();
  $('#blame-reset').onclick = () => S.reset();
  const upTex = mathUpdater('blame', () => {
    tex($('#blame-tex0'), `x.\\text{grad} \\mathrel{+}= v.\\text{grad} \\cdot \\frac{\\partial v}{\\partial x} \\qquad\\text{i.e.}\\qquad \\frac{\\partial L}{\\partial x} \\mathrel{+}= \\frac{\\partial L}{\\partial v} \\cdot \\frac{\\partial v}{\\partial x}`);
    const s = S.k > 0 ? S.steps[S.k - 1] : null, tx = v => `\\text{${GV.name(v).replace(/[{}\\]/g, '')}}`;
    if (!s) tex($('#blame-tex'), `\\text{(no step yet)}`);
    else if (s.seed) tex($('#blame-tex'), `\\frac{\\partial ${tx(s.v)}}{\\partial ${tx(s.v)}} = 1`);
    else tex($('#blame-tex'), `\\begin{aligned}${s.prev.map((c, i) => `\\frac{\\partial L}{\\partial ${tx(c)}} &\\mathrel{+}= \\frac{\\partial L}{\\partial ${tx(s)}} \\cdot \\frac{\\partial ${tx(s)}}{\\partial ${tx(c)}} = ${T(s.grad)} \\cdot ${T(s.local[i])} = ${T(s.grad * s.local[i])}`).join(' \\\\ ')}\\end{aligned}`);
  });
  PYHOOKS.blame = { inject: () => ({ program: liveSrc(S) }) };
  S.paint();
})();

// ---------- Demo 4: a value used twice ----------
(() => {
  const ph = $('#twice-presets');
  ph.innerHTML = `<button class="chip on" data-k="twice">(a·b)·(a+b)</button><button class="chip" data-k="double">a + a</button>`;
  const S = GV.stepper({ fig: $('#twice'), src: MG.PRESETS.twice.src, mode: 'step', onUpdate: () => paint() });
  const full = () => { S.k = S.steps.length; S.replay(); S.check = S.checks(); S.paint(); };
  function paint() {
    if (!S.check) return;
    const bad = S.check.some(r => Math.abs(r.grad - r.num) > 1e-3 * Math.max(1, Math.abs(r.num)));
    $('#twice-read').innerHTML = GV.checkTable(S.check) + (bad
      ? `<b class="red">The grads disagree with the nudge test.</b> <span class="mono">a</span> reaches the output along two paths, and with <span class="mono">=</span> the second path to arrive erased the first.`
      : `Every grad matches the nudge test. <span class="mono">a</span> collected blame from both of its paths${S.g.order.length <= 2 ? ': 1 from each side of the +' : ''}.`);
    upTex();
  }
  chipGroup(ph, b => { S.load(MG.PRESETS[b.dataset.k].src); full(); });
  chipGroup($('#twice-mode'), b => { S.setAccumulate(b.dataset.acc === '1'); full(); });
  const upTex = mathUpdater('twice', () => {
    const k = knobsOf(S);
    if ('b' in k) {
      const d = k.a * k.b, e = k.a + k.b;
      tex($('#twice-tex'), `\\frac{\\partial f}{\\partial a} = \\underbrace{\\frac{\\partial f}{\\partial d}\\frac{\\partial d}{\\partial a}}_{\\text{through } d} + \\underbrace{\\frac{\\partial f}{\\partial e}\\frac{\\partial e}{\\partial a}}_{\\text{through } e} = e \\cdot b + d \\cdot 1 = ${T(e)} \\cdot ${T(k.b)} + ${T(d)} = ${T(e * k.b + d)}`);
    } else tex($('#twice-tex'), `b = a + a \\;\\Rightarrow\\; \\frac{\\partial b}{\\partial a} = \\underbrace{1}_{\\text{left}} + \\underbrace{1}_{\\text{right}} = 2`);
  });
  PYHOOKS.twice = { prelude: VALUE_PY, inject: () => { const k = knobsOf(S); return { a: k.a, b: 'b' in k ? k.b : 3 }; } };
  S.gv.onDrag = (() => { const old = S.gv.onDrag; return v => { old(v); full(); }; })();
  full();
})();

// ---------- Demo 5: you are the backward pass ----------
(() => {
  const S = GV.stepper({ fig: $('#order'), src: MG.PRESETS.order.src, mode: 'manual', onUpdate: () => paint() });
  let msg = '', timer = null;
  const nonleaf = () => S.g.order.filter(v => v.prev.length);
  function paint() {
    const done = S.clicks.map(v => v.label);
    $('#order-trail').innerHTML = `backward order so far: ${done.length ? done.map(l => `<span class="mg-pill">${esc(l)}</span>`).join(' → ') : '<span class="muted">(click f to start)</span>'}` + (S.topoList ? `<br>topo = [${S.topoList.map(v => `<span class="mg-pill lite">${esc(v.label)}</span>`).join(', ')}]` : '');
    const all = S.clicks.length === nonleaf().length;
    $('#order-read').innerHTML = msg || (all ? `<b>Done.</b> You visited <b>${done.join(', ')}</b>: reverse topological order. Every box passed its blame on only after its grad was complete.` : 'A box is ready when every box that <em>uses</em> it is done.');
  }
  S.gv.onClick = v => {
    if (timer) return;
    S.mark = new Map();
    if (S.done.has(v)) msg = `<b>${v.label}</b> has already passed its blame back.`;
    else if (!v.prev.length) msg = `<b>${v.label}</b> is an input: it has nothing to pass blame to. Its grad is final once every box that uses it is done.`;
    else {
      const wait = S.users.get(v).filter(u => !S.done.has(u));
      if (wait.length) {
        S.mark.set(v, 'bad');
        msg = `<b class="red">Not yet.</b> <b>${v.label}</b> feeds ${wait.map(u => `<b>${u.label}</b>`).join(' and ')}, which ${wait.length > 1 ? "haven't" : "hasn't"} passed ${wait.length > 1 ? 'their' : 'its'} blame back yet. ${v.label}'s grad is still missing ${wait.length > 1 ? 'pieces' : 'a piece'}.`;
      } else {
        if (v === S.g.root) v.grad = 1;
        v.pushGrad(true); S.done.add(v); S.clicks.push(v); S.lastClick = v; S.mark.set(v, 'ok');
        msg = '';
      }
    }
    S.paint();
  };
  $('#order-reset').onclick = () => { if (timer) { clearInterval(timer); timer = null; } msg = ''; S.topoList = null; S.reset(); };
  $('#order-topo').onclick = () => {
    if (timer) return;
    msg = ''; S.topoList = []; S.reset(); S.topoList = [];
    const ev = MG.topoTrace(S.g.root);
    let i = 0, order = null;
    // one event per tick: build_topo's visits, then backward in the reversed list. Returns false when finished.
    const tick = () => {
      if (i < ev.length) {
        const e = ev[i++], nm = esc(GV.name(e.v));
        S.visit = e.v;
        if (e.kind === 'emit') S.topoList.push(e.v);
        msg = e.kind === 'visit' ? `build_topo visits <b>${nm}</b>${e.v.prev.length ? ', and first builds its inputs' : ''}.`
          : e.kind === 'skip' ? `<b>${nm}</b> is already in the list: skip it.`
          : `All of <b>${nm}</b>'s inputs are in the list, so <b>${nm}</b> joins it.`;
        S.paint(); return true;
      }
      if (!order) order = S.topoList.filter(v => v.prev.length).reverse();
      const v = order.shift();
      S.visit = null;
      if (v === S.g.root) v.grad = 1;
      v.pushGrad(true); S.done.add(v); S.clicks.push(v); S.lastClick = v;
      msg = order.length ? `Reversed, the list says <b>${esc(v.label)}</b> goes next.` : '';
      S.paint();
      return order.length > 0;
    };
    if (reduceMotion()) { while (tick()); return; }
    timer = setInterval(() => { if (!tick()) { clearInterval(timer); timer = null; } }, 550);
  };
  PYHOOKS.order = { prelude: VALUE_PY, inject: () => knobsOf(S) };
  S.paint();
})();

// ---------- Demo 6: one neuron, two ways ----------
(() => {
  let mode = 'neuron';
  const S = GV.stepper({ fig: $('#neuron'), src: MG.PRESETS.neuron.src, mode: 'step', onUpdate: () => paint() });
  chipGroup($('#neuron-mode'), b => {
    const k = knobsOf(S), all = S.k === S.steps.length && S.k > 0;
    mode = b.dataset.p;
    S.load(MG.PRESETS[mode].src.replace(/^(x1|x2|w1|w2|b) = .*$/gm, (l, n) => `${n} = ${+k[n].toFixed(4)}`));
    if (all) S.all();
  });
  function paint() {
    const k = knobsOf(S), n = S.steps.length, E = S.g.env;
    let h;
    if (S.k === 0) h = `o = tanh(n) = <b>${N(S.g.root.data)}</b>. Press <b>◀ backward step</b>, or <b>⏪ all the way</b>.`;
    else if (S.k < n) h = `<span class="mg-stepn">step ${S.k} of ${n}</span> ` + GV.explain(S.steps[S.k - 1]);
    else h = `<b>Done</b> in ${n} steps${mode === 'neuronLong' ? ' (the long way)' : ''}: w1.grad = <b>${N(E.w1.grad)}</b> · w2.grad = <b>${N(E.w2.grad)}</b> · b.grad = <b>${N(E.b.grad)}</b> · x1.grad = <b>${N(E.x1.grad)}</b>` +
      (k.x2 === 0 ? '<br>w2.grad is 0 because x2 is 0: a weight on a silent input gets no blame.' : '');
    $('#neuron-read').innerHTML = h;
    $('#neuron-step').disabled = S.k >= n;
    upTex();
  }
  $('#neuron-step').onclick = () => S.step();
  $('#neuron-all').onclick = () => S.all();
  $('#neuron-reset').onclick = () => S.reset();
  const upTex = mathUpdater('neuron', () => {
    const k = knobsOf(S), nn = k.x1 * k.w1 + k.x2 * k.w2 + k.b, o = Math.tanh(nn), l = 1 - o * o;
    tex($('#neuron-tex'), `n = x_1 w_1 + x_2 w_2 + b = ${T(nn)}, \\qquad o = \\tanh n = \\frac{e^{2n} - 1}{e^{2n} + 1} = ${T(o)}`);
    tex($('#neuron-tex2'), `\\frac{\\partial o}{\\partial w_1} = \\underbrace{(1 - o^2)}_{${T(l)}} \\cdot \\underbrace{x_1}_{${T(k.x1)}} = ${T(l * k.x1)}, \\quad \\frac{\\partial o}{\\partial w_2} = (1 - o^2)\\, x_2 = ${T(l * k.x2)}, \\quad \\frac{\\partial o}{\\partial b} = 1 - o^2 = ${T(l)}`);
  });
  PYHOOKS.neuron = { prelude: VALUE_PY, inject: () => knobsOf(S) };
  S.paint();
})();

// ---------- Demo 7: train 41 Values ----------
(() => {
  const D = MG.TINY;
  let net, hist, t, timer = null, nodes = 0, zero = true;
  const lrIn = $('#mlp-lr');
  function reset() { stop(); net = MG.mlp(3, [4, 4, 1], { seed: 1 }); nodes = 0; t = 0; hist = [MG.tinyLoss(net).loss.data]; paint(); }
  function step() {
    const { loss } = MG.tinyLoss(net);
    const order = MG.backward(loss, { zero });
    nodes = order.length;
    const lr = +lrIn.value;
    net.params().forEach(p => { p.data -= lr * p.grad; });
    t++; hist.push(MG.tinyLoss(net).loss.data);
  }
  function stop() { if (timer) { clearInterval(timer); timer = null; } $('#mlp-run').textContent = '⏩ 20 steps'; }
  function drawNet() {
    const svg = $('#mlp-net'), sizes = net.sizes, W = 300, H = 200;
    const X = l => 24 + l * (W - 48) / (sizes.length - 1), Y = (l, i) => H / 2 + (i - (sizes[l] - 1) / 2) * 42;
    let h = '';
    net.layers.forEach((L, li) => L.neurons.forEach((n, j) => n.w.forEach((w, i) => {
      const a = Math.min(1, Math.abs(w.data) / 2), wd = (0.5 + Math.min(6, Math.abs(w.data) * 1.6)).toFixed(2);
      h += `<line x1="${X(li)}" y1="${Y(li, i)}" x2="${X(li + 1)}" y2="${Y(li + 1, j)}" stroke="${w.data > 0 ? RED : TEAL}" stroke-opacity="${(0.25 + 0.6 * a).toFixed(2)}" stroke-width="${wd}"/>`;
    })));
    sizes.forEach((n, l) => { for (let i = 0; i < n; i++) h += `<circle cx="${X(l)}" cy="${Y(l, i)}" r="8" fill="${l ? '#fff' : FG}" stroke="${FG}" stroke-width="1.5"/>`; });
    svg.innerHTML = h;
  }
  function paint() {
    drawNet();
    const { loss, preds } = MG.tinyLoss(net);
    $('#mlp-rows').innerHTML = D.xs.map((x, i) => {
      const p = preds[i].data, y = D.ys[i], L = 50 + Math.min(p, 0) * 50, Wd = Math.abs(p) * 50;
      return `<div class="mg-row"><span class="mono">x = (${x.map(v => fmt(v, v % 1 ? 1 : 0)).join(', ')})</span>
        <span class="mg-track"><span class="mg-zero"></span><span class="mg-fill ${p > 0 ? 'pos' : 'neg'}" style="left:${L}%;width:${Wd}%"></span><span class="mg-tick ${y > 0 ? 'pos' : 'neg'}" style="left:${50 + y * 50}%"></span></span>
        <span class="mono mg-pv">${fmt(p)}<span class="muted"> → ${y > 0 ? '+1' : '−1'}</span></span></div>`;
    }).join('');
    chart();
    const big = Math.max(...net.params().map(p => Math.abs(p.data)));
    $('#mlp-read').innerHTML = `step <b>${t}</b> · loss <b class="red">${loss.data < 0.001 ? loss.data.toExponential(1) : fmt(loss.data, 3)}</b> · biggest weight <b>${fmt(big)}</b>` + (nodes ? ` · each step builds <b>${nodes}</b> Values for ${net.params().length} parameters` : '') + (zero ? '' : ' · <b class="red">zero_grad is off</b>: grads pile up');
    $('#mlp-lrv').textContent = (+lrIn.value).toFixed(2);
    upTex();
  }
  function chart() {
    const cv = $('#mlp-cv'), W = cv.clientWidth || 300, H = 120, ctx = setup(cv, W, H), l = 38, r = 8, tp = 8, b = 18;
    const n = Math.max(20, hist.length - 1), X = i => l + (W - l - r) * i / n;
    const lo = -3, hi = 1.2, Y = v => tp + (H - tp - b) * (1 - (Math.log10(Math.max(v, 1e-3)) - lo) / (hi - lo));
    ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.strokeStyle = '#d8d2cc'; ctx.lineWidth = 1;
    [10, 1, 0.1, 0.01, 0.001].forEach(v => { ctx.beginPath(); ctx.moveTo(l, Y(v)); ctx.lineTo(W - r, Y(v)); ctx.stroke(); ctx.fillText(String(v), 0, Y(v) + 4); });
    ctx.textAlign = 'right'; ctx.fillText('loss, log scale · steps →', W - r, H - 3); ctx.textAlign = 'left';
    ctx.strokeStyle = RED; ctx.lineWidth = 2; ctx.beginPath();
    hist.forEach((v, i) => (i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v)))); ctx.stroke();
  }
  $('#mlp-step').onclick = () => { stop(); step(); paint(); };
  $('#mlp-run').onclick = () => {
    if (timer) { stop(); return; }
    let left = 20;
    if (reduceMotion()) { while (left--) step(); paint(); return; }
    $('#mlp-run').textContent = '⏸ pause';
    timer = setInterval(() => { step(); paint(); if (--left <= 0) stop(); }, 90);
  };
  $('#mlp-reset').onclick = reset;
  $('#mlp-zero').onclick = e => {
    zero = !zero; const b = e.currentTarget;
    b.classList.toggle('on', zero); b.setAttribute('aria-pressed', zero); b.textContent = zero ? 'zero_grad ✓' : 'zero_grad ✗';
    if (zero) net.params().forEach(p => { p.grad = 0; });
    paint();
  };
  lrIn.addEventListener('input', paint);
  const upTex = mathUpdater('mlp', () => {
    const { loss, preds } = MG.tinyLoss(net);
    tex($('#mlp-tex'), `\\text{neuron}(x) = \\tanh\\Big(\\textstyle\\sum_i w_i x_i + b\\Big), \\qquad \\text{loss} = \\textstyle\\sum_{k=1}^{4} (\\hat y_k - y_k)^2 = ${preds.map((p, i) => `(${T(p.data)} ${D.ys[i] > 0 ? '-' : '+'} 1)^2`).join(' + ')} = ${T(loss.data)}`);
    tex($('#mlp-tex2'), `p \\leftarrow p - \\eta \\cdot \\frac{\\partial\\, \\text{loss}}{\\partial p}, \\qquad \\eta = ${(+lrIn.value).toFixed(2)}`);
  });
  PYHOOKS.mlp = {
    prelude: VALUE_PY,
    inject: () => ({ params: net.params().map(p => p.data), xs: D.xs, ys: D.ys, lr: +lrIn.value }),
    apply: ex => { stop(); net.params().forEach((p, i) => { p.data = ex.params[i]; p.grad = 0; }); t += 20; hist.push(MG.tinyLoss(net).loss.data); paint(); return 'trained weights sent to the figure ↑'; },
  };
  new ResizeObserver(() => chart()).observe($('#mlp-cv'));
  reset();
})();

// ---------- Demo 8: two moons ----------
(() => {
  const cv = $('#moons-cv');
  let pts, net, k, timer = null, arch = [16, 16], pen = 1, last = null, W = 600, H = 380, built = 0, ms = 0, upTex = () => {};
  const X0 = -1.6, X1 = 2.6, Y0 = -1.15, Y1 = 1.55;
  const sx = v => (v - X0) / (X1 - X0) * W, sy = v => (1 - (v - Y0) / (Y1 - Y0)) * H;
  function fresh() { net = MG.mlp(2, [...arch, 1], { seed: 3, act: 'relu', lastAct: 'lin' }); k = 0; last = null; built = 0; }
  function reset() { stop(); pts = MG.moons(100, 0.1, 7); fresh(); paint(); }
  function step() {
    const t0 = performance.now();
    const r = MG.moonsLoss(net, pts), order = MG.backward(r.loss);
    const lr = 1 - 0.9 * Math.min(k, 99) / 100;
    net.params().forEach(p => { p.data -= lr * p.grad; });
    built = order.length; ms = performance.now() - t0; k++;
    last = { loss: r.loss.data, acc: r.acc, lr };
  }
  function stop() { if (timer) { cancelAnimationFrame(timer); timer = null; } $('#moons-go').textContent = '▶ train 100 steps'; }
  function draw() {
    W = cv.clientWidth || 600; H = Math.round(W * (Y1 - Y0) / (X1 - X0));
    const ctx = setup(cv, W, H), c = W < 500 ? 6 : 8;
    for (let px = 0; px < W; px += c) for (let py = 0; py < H; py += c) {
      const s = net.fast([X0 + (px + c / 2) / W * (X1 - X0), Y0 + (1 - (py + c / 2) / H) * (Y1 - Y0)]);
      const a = Math.min(1, Math.abs(s)) * 0.32;
      ctx.fillStyle = s > 0 ? `rgba(204,42,65,${a})` : `rgba(86,124,119,${a})`; ctx.fillRect(px, py, c, c);
    }
    pts.forEach(p => {
      ctx.fillStyle = p.c > 0 ? RED : TEAL; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(sx(p.x), sy(p.y), W < 500 ? 4 : 5, 0, 7); ctx.fill(); ctx.stroke();
    });
  }
  function paint() {
    draw();
    $('#moons-read').innerHTML = last
      ? `step <b>${k}</b> · loss <b class="red">${fmt(last.loss, 3)}</b> · accuracy <b>${Math.round(last.acc * 100)}%</b> · learning rate ${fmt(last.lr)} · this step built <b>${built.toLocaleString('en-US')}</b> Values (${net.params().length} parameters) in ${ms.toFixed(0)} ms`
      : `${pts.length} points · ${net.params().length} parameters · press <b>▶ train 100 steps</b>`;
    upTex();
  }
  $('#moons-go').onclick = () => {
    if (timer) { stop(); return; }
    let left = 100;
    if (reduceMotion()) { while (left--) step(); paint(); return; }
    $('#moons-go').textContent = '⏸ pause';
    const loop = () => { step(); paint(); if (--left > 0) timer = requestAnimationFrame(loop); else stop(); };
    timer = requestAnimationFrame(loop);
  };
  $('#moons-step').onclick = () => { stop(); step(); paint(); };
  $('#moons-reset').onclick = reset;
  chipGroup($('#moons-arch'), b => { stop(); arch = b.dataset.a.split(',').map(Number); fresh(); paint(); });
  chipGroup($('#moons-pen'), b => { pen = +b.dataset.c; });
  cv.addEventListener('click', e => {
    const [mx, my] = evtPos(cv, e);
    pts.push({ x: X0 + mx / W * (X1 - X0), y: Y0 + (1 - my / H) * (Y1 - Y0), c: pen });
    paint();
  });
  upTex = mathUpdater('moons', () => tex($('#moons-tex'), `\\text{loss} = \\frac{1}{N}\\sum_{i=1}^{N} \\max\\big(0,\\; 1 - y_i\\, s_i\\big) + \\alpha \\sum_p p^2, \\qquad \\alpha = 10^{-4},\\; N = ${pts.length}` + (last ? ` \\;\\Rightarrow\\; ${T(last.loss)}` : '')));
  new ResizeObserver(() => draw()).observe(cv);
  reset();
})();

// ---------- inline math in the prose ----------
(() => {
  const go = () => window.renderMathInElement && window.renderMathInElement(document.body, {
    delimiters: [{ left: '\\(', right: '\\)', display: false }],
    ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'], throwOnError: false,
  });
  if (window.renderMathInElement) go(); else window.addEventListener('load', go);
})();
