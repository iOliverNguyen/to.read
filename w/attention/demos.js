// Demos 1–5: the bag of words, the fuzzy dictionary, the dot product, the spotlight, and √d_k.
// Depends on /lib/ia/figure.js and core.js. Each demo registers PYHOOKS[name] = {inject, apply}.
(() => {
  'use strict';
  const A = ATN;
  const radio = (btns, onPick) => btns.forEach(b => b.addEventListener('click', () => { btns.forEach(x => x.classList.toggle('on', x === b)); onPick(b); }));
  // keyboard on a plane: arrows rotate a vector by 5°, +/- scale it
  const keyVec = (get, set) => (k) => {
    const v = get();
    if (k === 'ArrowLeft' || k === 'ArrowUp') set(A.rot(v, 5));
    else if (k === 'ArrowRight' || k === 'ArrowDown') set(A.rot(v, -5));
    else if (k === '+' || k === '=') set(v.map(x => x * 1.1));
    else if (k === '-') set(v.map(x => x / 1.1));
    else return false;
    return true;
  };

  // ===================================================================================
  // Demo 1 · the bag of words
  // ===================================================================================
  (() => {
    const fig = $('#bag'); if (!fig) return;
    const DEF = { Linh: [0.95, 0.35], pays: [-0.25, -0.9], Minh: [0.35, 0.95] };
    let arrows = JSON.parse(JSON.stringify(DEF)), order = ['Linh', 'pays', 'Minh'];
    const avg = () => { const v = [0, 0]; order.forEach(w => { v[0] += arrows[w][0] / order.length; v[1] += arrows[w][1] / order.length; }); return v; };
    const plane = A.Plane($('#bag-cv'), {
      range: 1.4,
      pick: v => { let best = null, bd = 0.35; for (const w of order) { const d = Math.hypot(arrows[w][0] - v[0], arrows[w][1] - v[1]); if (d < bd) { bd = d; best = w; } } return best; },
      onDrag: (v, w) => { arrows[w] = v.map(x => clamp(Math.round(x * 100) / 100, -1.3, 1.3)); draw(); },
    });
    const perms = a => a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map(p => [x, ...p]));
    const upMat = matUpdater('bag', () => meq([mt('X', order.map(w => arrows[w]), { rows: order, cols: ['x', 'y'] }), 'mean ↓ →', mt('x̄', [avg()], { cols: ['x', 'y'] })]));
    const upTex = mathUpdater('bag', () => tex($('#bag-tex'), `\\bar x = \\tfrac13\\left(${order.map(w => A.tv(arrows[w])).join('+')}\\right) = ${A.tv(avg(), 3)}`));
    function draw() {
      const m = avg();
      plane.set({ keys: order.map(w => ({ v: arrows[w], label: w })), extra: [{ v: m, color: RED, dash: [5, 4], label: 'average' }], pct: false });
      $('#bag-strip').innerHTML = order.map(w => `<span class="wd">${w}</span>`).join('');
      const rows = perms(order).map(p => { const a = [0, 0]; p.forEach(w => { a[0] += arrows[w][0] / 3; a[1] += arrows[w][1] / 3; }); return `${p.join(' ').padEnd(15, '\u00a0')} → ${A.vec(a, 3)}`; });
      $('#bag-out').innerHTML = `<b>all ${rows.length} orders:</b><br>` + rows.join('<br>');
      upMat(); upTex();
    }
    $('#bag-swap').onclick = () => { const i = order.indexOf('Linh'), j = order.indexOf('Minh'); [order[i], order[j]] = [order[j], order[i]]; draw(); };
    $('#bag-shuf').onclick = () => { const o = order.join(); do { order.sort(() => Math.random() - 0.5); } while (order.join() === o); draw(); };
    $('#bag-reset').onclick = () => { arrows = JSON.parse(JSON.stringify(DEF)); order = ['Linh', 'pays', 'Minh']; draw(); };
    PYHOOKS.bag = {
      inject: () => ({ words: order.slice(), arrows: JSON.parse(JSON.stringify(arrows)) }),
      apply: ex => { const o = ex.order; if (Array.isArray(o) && o.length === 3 && o.every(w => w in arrows)) { order = o.slice(); draw(); return 'order set to: ' + o.join(' '); } return 'expected a list of the three words'; },
    };
    draw();
  })();

  // ===================================================================================
  // Demo 2 · the fuzzy dictionary
  // ===================================================================================
  (() => {
    const fig = $('#dict'); if (!fig) return;
    // keys: hand-placed (right = animal, up = lives in or near water); values: the average length, in characters,
    // of that kind's names in the tiny GPT's training list (TG.DATA.train in ../tiny.gpt/data.js)
    const D = [
      { name: '🐟 fish', k: [0.6, 1.4], v: 15.710 },
      { name: '🐸 frogs', k: [1.3, 0.7], v: 18.288 },
      { name: '🐍 snakes', k: [1.2, -0.9], v: 18.499 },
      { name: '🌳 trees', k: [-1.4, -0.6], v: 13.547 },
    ];
    const Q0 = [2.0, 1.4];
    let q = Q0.slice(), mode = 'soft';
    const set = v => { q = v.map(x => Math.round(clamp(x, -2.9, 2.9) * 100) / 100); draw(); };
    const plane = A.Plane($('#dict-cv'), { range: 3, onDrag: set, onKey: keyVec(() => q, set) });
    const calc = () => {
      const s = D.map(d => A.dot(q, d.k));
      let w = A.softmax(s);
      if (mode === 'hard') { const m = s.indexOf(Math.max(...s)); w = s.map((_, i) => (i === m ? 1 : 0)); }
      return { s, w, ans: w.reduce((a, x, i) => a + x * D[i].v, 0) };
    };
    const upMat = matUpdater('dict', () => { const c = calc(); return meq([mt('K', D.map(d => d.k), { rows: D.map(d => d.name), cols: ['x', 'y'] }), '·', mt('q', [q], { cols: ['x', 'y'] }), '=', mt('s', c.s, { rows: D.map(d => d.name) }), '→', mt('a', c.w, { rows: D.map(d => d.name) }), '·', mt('v', D.map(d => d.v), { rows: D.map(d => d.name) }), '=', mt('answer', [[c.ans]])]); });
    const upTex = mathUpdater('dict', () => {
      const c = calc();
      tex($('#dict-tex'), `s = (${c.s.map(v => num(v)).join(',\\ ')}) \\;\\Rightarrow\\; a = (${c.w.map(v => num(v)).join(',\\ ')}) \\;\\Rightarrow\\; ${c.w.map((w, i) => `${num(w)}\\cdot ${num(D[i].v, 1)}`).join(' + ')} = ${num(c.ans, 1)}`);
    });
    function draw() {
      const c = calc();
      plane.set({
        keys: D.map((d, i) => ({ v: d.k, label: d.name, w: c.w[i] })), query: { v: q, label: 'query' },
        post: (ctx, P) => { // the hand-picked axes
          const [w] = P([3, 0]);
          ctx.save(); ctx.font = '11px "JetBrains Mono", monospace'; ctx.fillStyle = MUTED; ctx.textBaseline = 'middle';
          const o = P([0, 0]);
          ctx.textAlign = 'right'; ctx.fillText('animal →', w - 4, o[1] - 9);
          ctx.textAlign = 'left'; ctx.fillText('← plant', 4, o[1] - 9);
          ctx.fillText('↑ near water', o[0] + 5, 10); ctx.fillText('↓ dry land', o[0] + 5, w - 10);
          ctx.restore();
        },
      });
      $('#dict-rows').innerHTML = `<table class="heat"><tr><th></th><th>score</th><th>weight</th><th>value</th></tr>${D.map((d, i) => `<tr><th>${d.name}</th><td>${fmt(c.s[i])}</td><td style="background:rgba(204,42,65,${(c.w[i] * 0.8).toFixed(3)});color:${c.w[i] > 0.55 ? '#fff' : 'inherit'}">${A.pctS(c.w[i])}</td><td>${d.v.toFixed(1)}</td></tr>`).join('')}</table>`;
      $('#dict-out').innerHTML = `<span class="big">answer: ${c.ans.toFixed(1)} characters</span><br><span class="small">${mode === 'hard' ? 'exact: the single best match' : c.w.map((w, i) => `${A.pctS(w)}·${D[i].v.toFixed(1)}`).join(' + ')}</span>`;
      upMat(); upTex();
    }
    radio($$('[data-m]', fig), b => { mode = b.dataset.m; draw(); });
    $('#dict-reset').onclick = () => { q = Q0.slice(); mode = 'soft'; $$('[data-m]', fig).forEach(b => b.classList.toggle('on', b.dataset.m === 'soft')); draw(); };
    PYHOOKS.dict = {
      inject: () => ({ kinds: D.map(d => d.name), keys: D.map(d => d.k), values: D.map(d => d.v), query: q.slice() }),
      apply: ex => { if (ex.query && ex.query.length === 2) { set(ex.query.map(Number)); return `query moved to ${A.vec(q)}`; } return 'expected export = {"query": [x, y]}'; },
    };
    draw();
  })();

  // ===================================================================================
  // Demo 3 · the dot product
  // ===================================================================================
  (() => {
    const fig = $('#dot'); if (!fig) return;
    const Q0 = [1.4, 0.4], K0 = [0.6, 1.2];
    let q = Q0.slice(), k = K0.slice(), last = 'q';
    const r = v => v.map(x => Math.round(clamp(x, -1.9, 1.9) * 100) / 100);
    const plane = A.Plane($('#dot-cv'), {
      range: 2,
      pick: v => { const dq = Math.hypot(v[0] - q[0], v[1] - q[1]), dk = Math.hypot(v[0] - k[0], v[1] - k[1]); last = dq <= dk ? 'q' : 'k'; return last; },
      onDrag: (v, w) => { if (w === 'q') q = r(v); else k = r(v); draw(); },
      onKey: keyVec(() => (last === 'q' ? q : k), v => { if (last === 'q') q = r(v); else k = r(v); draw(); }),
    });
    const upMat = matUpdater('dot', () => meq([mt('q', [q], { cols: ['1', '2'] }), '×', mt('k', [k], { cols: ['1', '2'] }), '=', mt('products', [[q[0] * k[0], q[1] * k[1]]], { cols: ['1', '2'] }), 'sum →', mt('q·k', [[A.dot(q, k)]])]));
    const upTex = mathUpdater('dot', () => {
      const c = A.dot(q, k) / (A.len(q) * A.len(k) || 1);
      tex($('#dot-tex'), `${num(q[0])}\\cdot${num(k[0])} + ${num(q[1])}\\cdot${num(k[1])} = ${num(A.dot(q, k))} = ${num(A.len(q))}\\cdot${num(A.len(k))}\\cdot\\cos ${Math.round(Math.acos(clamp(c, -1, 1)) * 180 / Math.PI)}^\\circ`);
    });
    function draw() {
      const s = A.dot(q, k), lq = A.len(q) || 1, proj = [q[0] * s / (lq * lq), q[1] * s / (lq * lq)];
      plane.set({
        keys: [{ v: k, label: 'k' }], query: { v: q, label: 'q' }, beams: false, pct: false,
        post: (ctx, P) => {
          const o = P([0, 0]), p = P(proj), kt = P(k);
          ctx.save();
          ctx.strokeStyle = 'rgba(34,39,42,0.35)'; ctx.setLineDash([3, 3]); ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(kt[0], kt[1]); ctx.lineTo(p[0], p[1]); ctx.stroke(); ctx.setLineDash([]);
          ctx.strokeStyle = s >= 0 ? 'rgba(204,42,65,0.45)' : 'rgba(86,124,119,0.7)'; ctx.lineWidth = 8; ctx.lineCap = 'butt';
          ctx.beginPath(); ctx.moveTo(o[0], o[1]); ctx.lineTo(p[0], p[1]); ctx.stroke();
          ctx.restore();
        },
      });
      const c = s / (lq * (A.len(k) || 1)), deg = Math.round(Math.acos(clamp(c, -1, 1)) * 180 / Math.PI);
      $('#dot-out').innerHTML = `<span class="big">q · k = <b class="${s >= 0 ? 'red' : 'teal'}">${fmt(s)}</b></span><br>= ${fmt(q[0])}×${fmt(k[0])} + ${fmt(q[1])}×${fmt(k[1])}<br>= |q| ${fmt(lq)} × |k| ${fmt(A.len(k))} × cos ${deg}° (${fmt(c)})`;
      upMat(); upTex();
    }
    $$('[data-p]', fig).forEach(b => b.addEventListener('click', () => {
      const d = A.len(k) || 1, u = [q[0] / (A.len(q) || 1), q[1] / (A.len(q) || 1)];
      const p = b.dataset.p;
      if (p === 'same') k = r([u[0] * d, u[1] * d]);
      else if (p === 'right') k = r(A.rot([u[0] * d, u[1] * d], 90));
      else if (p === 'opp') k = r([-u[0] * d, -u[1] * d]);
      else if (p === 'long') k = r([u[0] * Math.min(1.9, 2 * d), u[1] * Math.min(1.9, 2 * d)]);
      draw();
    }));
    $('#dot-reset').onclick = () => { q = Q0.slice(); k = K0.slice(); draw(); };
    PYHOOKS.dot = {
      inject: () => ({ q: q.slice(), k: k.slice() }),
      apply: ex => { if (ex.q) q = r(ex.q.map(Number)); if (ex.k) k = r(ex.k.map(Number)); draw(); return `q·k is now ${fmt(A.dot(q, k))}`; },
    };
    draw();
  })();

  // ===================================================================================
  // Demo 4 · the spotlight
  // ===================================================================================
  (() => {
    const fig = $('#spot'); if (!fig) return;
    const toks = A.tokens('tai toad'), K = toks.map(t => A.LETTER[t]), labels = A.labels(toks);
    const Q0 = [1.2, 0.95];
    let q = Q0.slice(), lt = 0;
    const T = () => Math.pow(10, lt);
    const set = v => { q = v.map(x => Math.round(clamp(x, -2.4, 2.4) * 100) / 100); draw(); };
    const plane = A.Plane($('#spot-cv'), { range: 2.5, onDrag: set, onKey: keyVec(() => q, set) });
    const strip = A.Strip($('#spot-strip'));
    const calc = () => { const s = K.map(k => A.dot(q, k)); return { s, w: A.softmax(s.map(x => x / T())) }; };
    const upMat = matUpdater('spot', () => { const c = calc(); return meq([mt('K', K, { rows: labels, cols: ['x', 'y'] }), '·', mt('q', [q], { cols: ['x', 'y'] }), '=', mt('s', c.s, { rows: labels }), `÷ T=${fmt(T())} → softmax →`, mt('a', c.w, { rows: labels })]); });
    const upTex = mathUpdater('spot', () => {
      const c = calc(), m = c.w.indexOf(Math.max(...c.w));
      tex($('#spot-tex'), `a_{${A.tg(toks[m])}_{${m}}} = \\frac{e^{${num(c.s[m])}/${num(T())}}}{${c.s.map(s => `e^{${num(s)}/${num(T())}}`).slice(0, 4).join('+')}+\\dots} = ${num(c.w[m], 3)}`);
    });
    function draw() {
      const c = calc();
      plane.set({ keys: K.map((k, i) => ({ v: k, label: labels[i], w: c.w[i] })), query: { v: q, label: 'q' } });
      strip.render(toks, { w: c.w, dimAfter: false, pick: false });
      $('#spot-to').textContent = fmt(T());
      const order = c.w.map((w, i) => [w, i]).sort((a, b) => b[0] - a[0]);
      $('#spot-out').innerHTML = `|q| = ${fmt(A.len(q))} · τ = ${fmt(T())}<br>brightest: ${order.slice(0, 3).map(([w, i]) => `${labels[i]} ${A.pctS(w)}`).join(', ')}`;
      upMat(); upTex();
    }
    $('#spot-t').addEventListener('input', e => { lt = +e.target.value; draw(); });
    $('#spot-reset').onclick = () => { q = Q0.slice(); lt = 0; $('#spot-t').value = 0; draw(); };
    PYHOOKS.spot = {
      inject: () => ({ tokens: toks.map(A.glyph), K, query: q.slice(), tau: T() }),
      apply: ex => {
        if (ex.query) set(ex.query.map(Number));
        if (ex.tau > 0) { lt = clamp(Math.log10(ex.tau), -1.5, 1.5); $('#spot-t').value = lt; draw(); }
        return `query ${A.vec(q)}, τ = ${fmt(T())}`;
      },
    };
    draw();
  })();

  // ===================================================================================
  // Demo 5 · why divide by √d_k
  // ===================================================================================
  (() => {
    const fig = $('#sqrtd'); if (!fig) return;
    const DS = [2, 8, 32, 128, 512];
    let d = 2, scaled = true, seed = 7;
    const rng = s => () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const gauss = r => () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
    const draw1 = (g, dd) => { const q = Array.from({ length: dd }, g), ks = Array.from({ length: 8 }, () => Array.from({ length: dd }, g)); return ks.map(k => k.reduce((a, x, i) => a + x * q[i], 0)); };
    // the typical biggest weight over many draws, for this d
    const summary = {};
    const avgMax = dd => {
      if (summary[dd]) return summary[dd];
      const g = gauss(rng(12345 + dd)); let raw = 0, sc = 0, ss = 0; const N = 300;
      for (let t = 0; t < N; t++) { const s = draw1(g, dd); raw += Math.max(...A.softmax(s)); sc += Math.max(...A.softmax(s.map(x => x / Math.sqrt(dd)))); ss += s.reduce((a, x) => a + x * x, 0) / 8; }
      return (summary[dd] = { raw: raw / N, sc: sc / N, std: Math.sqrt(ss / N) });
    };
    const calc = () => { const s = draw1(gauss(rng(seed * 1000 + d)), d), u = scaled ? s.map(x => x / Math.sqrt(d)) : s; return { s, u, w: A.softmax(u) }; };
    const dBtns = DS.map(x => { const b = document.createElement('button'); b.type = 'button'; b.textContent = x; b.className = x === d ? 'on' : ''; b.onclick = () => setD(x); $('#sq-d').appendChild(b); return b; });
    const setD = x => { d = x; dBtns.forEach(b => b.classList.toggle('on', +b.textContent === d)); draw(); };
    const upMat = matUpdater('sqrtd', () => { const c = calc(); return meq([mt('q·k', c.s, { rows: [...'12345678'].map(i => 'k' + sub(i)) }), scaled ? `÷ √${d} →` : '→', mt('score', c.u, { rows: [...'12345678'].map(i => 'k' + sub(i)) }), 'softmax →', mt('a', c.w, { rows: [...'12345678'].map(i => 'k' + sub(i)) })]); });
    const upTex = mathUpdater('sqrtd', () => { const m = avgMax(d); tex($('#sq-tex'), `d_k = ${d}:\\quad \\text{spread of } q\\cdot k \\approx ${num(m.std, 1)} \\approx \\sqrt{${d}} = ${num(Math.sqrt(d), 1)}`); });
    function draw() {
      const c = calc(), mx = Math.max(...c.w);
      $('#sq-bars').innerHTML = c.w.map((w, i) => `<div class="bar"><span>${A.pctS(w)}</span><i style="height:${(w * 100).toFixed(1)}%;opacity:${w === mx ? 1 : 0.55}"></i>k${sub(i + 1)}</div>`).join('');
      const m = avgMax(d);
      $('#sq-out').innerHTML = `d_k = ${d} · scores spread about ±${fmt(m.std, 1)} (√d_k = ${fmt(Math.sqrt(d), 1)})<br>over 300 draws, the biggest weight averages <b class="red">${A.pctS(m.raw)}</b> with q·k and <b class="red">${A.pctS(m.sc)}</b> with q·k / √d<sub>k</sub>`;
      upMat(); upTex();
    }
    radio($$('[data-s]', fig), b => { scaled = b.dataset.s === 'scaled'; draw(); });
    $('#sq-new').onclick = () => { seed++; draw(); };
    $('#sq-reset').onclick = () => { seed = 7; scaled = true; $$('[data-s]', fig).forEach(b => b.classList.toggle('on', b.dataset.s === 'scaled')); setD(2); };
    PYHOOKS.sqrtd = {
      inject: () => ({ d_k: d }),
      apply: ex => { const x = +ex.d_k; if (DS.includes(x)) { setD(x); return 'd_k = ' + x; } return 'd_k must be one of ' + DS.join(', '); },
    };
    draw();
  })();
})();
