// Demos 7–10: the causal mask, three heads at once, positions (added vs RoPE), and the playground.
// Depends on /lib/ia/figure.js and core.js.
(() => {
  'use strict';
  const A = ATN, I = A.I2;
  const sc = (M, k) => M.map(r => r.map(v => Math.round(v * k * 10) / 10));
  // the heads from the puzzles, solved, plus the cheater and the plain average
  const HEADS = {
    start: { name: 'look at the start', view: 'letters', WQ: [[5, 0], [0, 0]], WK: [[-5, 0], [0, 0]] },
    back: { name: 'look one back', view: 'positions', WQ: sc(A.rotM(A.STEP), 5), WK: [[5, 0], [0, 5]] },
    twin: { name: 'find your twin', view: 'letters', WQ: [[5, 0], [0, 5]], WK: [[5, 0], [0, 5]] },
    ahead: { name: 'look one ahead', view: 'positions', WQ: sc(A.rotM(-A.STEP), 5), WK: [[5, 0], [0, 5]] },
    avg: { name: 'average everything', view: 'letters', WQ: [[0, 0], [0, 0]], WK: I() },
  };
  const radio = (btns, onPick) => btns.forEach(b => b.addEventListener('click', () => { btns.forEach(x => x.classList.toggle('on', x === b)); onPick(b); }));
  const upper = n => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => j > i));

  // ===================================================================================
  // Demo 7 · the causal mask
  // ===================================================================================
  (() => {
    const fig = $('#mask'); if (!fig) return;
    const WORD = 'tai toad';
    let head = 'ahead', mask = true, sel = 3;
    const keys = ['back', 'ahead', 'start', 'twin'];
    const btns = keys.map(k => { const b = document.createElement('button'); b.type = 'button'; b.dataset.h = k; b.textContent = HEADS[k].name; $('#mk-heads').appendChild(b); return b; });
    radio(btns, b => { head = b.dataset.h; draw(); });
    const calc = (m = mask) => A.run({ word: WORD, ...HEADS[head], mask: m });
    const peek = () => { const r = calc(false); let s = 0; for (let i = 1; i < r.n - 1; i++) s += r.A[i][i + 1]; return s / (r.n - 2); };
    const upMat = matUpdater('mask', () => { const r = calc(), lb = A.labels(r.toks); return meq([mt('S (scores)', r.S.map(row => row.map(v => (v === -Infinity ? -Infinity : v))), { rows: lb, cols: lb, d: 1 }), '→', mt('A', r.A, { rows: lb, cols: lb })]); });
    const upTex = mathUpdater('mask', () => {
      const r = calc(), i = sel;
      tex($('#mk-tex'), `s_{${i}j} = (${r.S[i].map(v => (v === -Infinity ? '-\\infty' : num(v, 1))).join(',\\ ')}) \\;\\Rightarrow\\; a_{${i}j} = (${r.A[i].map(v => num(v)).join(',\\ ')})`);
    });
    function draw() {
      const r = calc(), lb = A.labels(r.toks);
      btns.forEach(b => b.classList.toggle('on', b.dataset.h === head));
      A.heat($('#mk-grid'), r.toks, r.A, { sel, masked: mask ? upper(r.n) : null, onPick: i => { sel = i; draw(); }, cap: `${HEADS[head].name} · ${mask ? 'masked' : 'no mask'}` });
      const order = r.A[sel].map((w, j) => [w, j]).sort((a, b) => b[0] - a[0]);
      const p = peek();
      $('#mk-claim').textContent = A.pctS(p);
      $('#mk-out').innerHTML = `row <b>${lb[sel]}</b> looks at: ${order.slice(0, 3).map(([w, j]) => `${lb[j]} ${A.pctS(w)}`).join(', ')}` +
        (sel < r.n - 1 ? ` · the letter it must guess next is <b>${lb[sel + 1]}</b>, and it gets <b class="red">${A.pctS(r.A[sel][sel + 1])}</b>` : '') +
        `<br>without the mask, the look-one-ahead head puts on average ${A.pctS(p)} of each letter's attention on the next letter.`;
      upMat(); upTex();
    }
    $('#mk-on').addEventListener('change', e => { mask = e.target.checked; draw(); });
    $('#mk-reset').onclick = () => { head = 'ahead'; mask = true; sel = 3; $('#mk-on').checked = true; draw(); };
    PYHOOKS.mask = {
      inject: () => { const r = calc(false); return { tokens: r.toks.map(A.glyph), S: r.S, mask }; },
      apply: ex => { if (typeof ex.mask === 'boolean') { mask = ex.mask; $('#mk-on').checked = mask; draw(); return 'mask ' + (mask ? 'on' : 'off'); } return 'expected export = {"mask": True or False}'; },
    };
    draw();
  })();

  // ===================================================================================
  // Demo 8 · three heads, one token
  // ===================================================================================
  (() => {
    const fig = $('#multi'); if (!fig) return;
    const WORD = 'tai toad', HS = ['start', 'back', 'twin'];
    let sel = 7;
    const planes = $$('#mh-planes canvas').map(cv => A.Plane(cv, { auto: true }));
    const strip = A.Strip($('#mh-strip'), i => { sel = i; draw(); });
    const runs = () => HS.map(h => A.run({ word: WORD, ...HEADS[h] }));
    const upMat = matUpdater('multi', () => {
      const rs = runs(), lb = A.labels(rs[0].toks);
      return meq(rs.map((r, k) => mt(`head ${k + 1}: A`, r.A, { rows: lb, cols: lb })))
        + meq([mt('concat (y¹ | y² | y³)', rs[0].out.map((_, i) => rs.flatMap(r => r.out[i])), { rows: lb, cols: ['h1 x', 'h1 y', 'h2 x', 'h2 y', 'h3 x', 'h3 y'] })]);
    });
    const upTex = mathUpdater('multi', () => {
      const rs = runs();
      tex($('#mh-tex'), `\\begin{bmatrix} y^{(1)}_{${sel}} & y^{(2)}_{${sel}} & y^{(3)}_{${sel}}\\end{bmatrix} = \\begin{bmatrix}${rs.flatMap(r => r.out[sel]).map(v => num(v)).join(' & ')}\\end{bmatrix}`);
    });
    function draw() {
      const rs = runs(), lb = A.labels(rs[0].toks);
      rs.forEach((r, k) => planes[k].set({ keys: r.K.map((kv, j) => ({ v: kv, label: lb[j], w: j <= sel ? r.A[sel][j] : 0, dim: j > sel })), query: { v: r.Q[sel], label: 'q' + sub(sel) } }));
      strip.render(rs[0].toks, { sel, dimAfter: true });
      const got = rs.map(r => A.decode(r.out[sel]).t);
      $('#mh-out').innerHTML = `<b>${lb[sel]}</b> brings back: ${got.map((t, k) => `head ${k + 1} → <b class="red">${A.glyph(t)}</b>`).join(' · ')}`;
      upMat(); upTex();
    }
    $('#mh-reset').onclick = () => { sel = 7; draw(); };
    PYHOOKS.multi = {
      inject: () => { const r = A.run({ word: WORD }); return { tokens: r.toks.map(A.glyph), letters: r.L, positions: r.toks.map((_, i) => A.posArrow(i)), heads: HS.map(h => ({ name: HEADS[h].name, view: HEADS[h].view, WQ: HEADS[h].WQ, WK: HEADS[h].WK })) }; },
      apply: ex => { const t = +ex.token; if (Number.isInteger(t) && t >= 0 && t <= WORD.length) { sel = t; draw(); return 'token ' + t + ' selected'; } return 'expected export = {"token": 0..' + WORD.length + '}'; },
    };
    draw();
  })();

  // ===================================================================================
  // Demo 9 · positions: none, added, rotated
  // ===================================================================================
  (() => {
    const fig = $('#rope'); if (!fig) return;
    const ORIG = A.tokens('tai toad'), W = [[2, 0], [0, 2]], ADD = 0.7;
    let toks = ORIG.slice(), mode = 'none', th = 20, shift = 0, key = 0;
    const plane = A.Plane($('#rp-cv'), { auto: true });
    const strip = A.Strip($('#rp-strip'), j => { key = j; draw(); });
    // the last token asks; returns its weights over every token, its output, and the arrows for the plane
    function calc(tk = toks, sh = shift, m = mode) {
      const n = tk.length;
      const X = tk.map((t, i) => { const l = A.LETTER[t]; if (m !== 'add') return l.slice(); const p = A.ang((i + sh) * th); return [l[0] + ADD * p[0], l[1] + ADD * p[1]]; });
      const raw = X.map(x => A.vm(x, W));
      const rotd = m === 'rope' ? raw.map((v, i) => A.rot(v, (i + sh) * th)) : raw;
      const q = rotd[n - 1];
      const s = rotd.map(k => A.dot(q, k) / Math.SQRT2), a = A.softmax(s);
      const out = a.reduce((o, w, j) => [o[0] + w * A.LETTER[tk[j]][0], o[1] + w * A.LETTER[tk[j]][1]], [0, 0]);
      return { n, X, raw, K: rotd, q, s, a, out };
    }
    const close = (u, v) => Math.hypot(u[0] - v[0], u[1] - v[1]) < 5e-4;
    const upMat = matUpdater('rope', () => { const c = calc(), lb = A.labels(toks); return meq([mt('x W (before)', c.raw, { rows: lb, cols: ['x', 'y'] }), mode === 'rope' ? `rotate by (i+${shift})·${th}° →` : '→', mt('k', c.K, { rows: lb, cols: ['x', 'y'] }), mt('s', c.s, { rows: lb }), mt('a', c.a, { rows: lb }), mt('out', [c.out], { cols: ['x', 'y'] })]); });
    const upTex = mathUpdater('rope', () => {
      const c = calc(), i = c.n - 1, j = Math.min(key, i);
      tex($('#rp-tex'), mode === 'rope'
        ? `${A.rv(c.raw[i])}R(${(i + shift) * th}^\\circ)\\cdot ${A.rv(c.raw[j])}R(${(j + shift) * th}^\\circ) = ${A.rv(c.raw[i])}\\cdot ${A.rv(c.raw[j])}R(${(j - i) * th}^\\circ) = ${num(A.dot(c.q, c.K[j]))}`
        : `q_{${i}}\\cdot k_{${j}} = ${A.rv(c.q)}\\cdot${A.rv(c.K[j])} = ${num(A.dot(c.q, c.K[j]))}\\quad\\text{(${mode === 'add' ? 'added positions' : 'no positions'})}`);
    });
    function draw() {
      const c = calc(), lb = A.labels(toks), last = c.n - 1;
      plane.set({ keys: c.K.map((k, j) => ({ v: k, label: lb[j], w: c.a[j] })), query: { v: c.q, label: 'q' + sub(last) }, ghosts: mode === 'rope' ? c.raw.map(v => ({ v })) : [] });
      strip.render(toks, { sel: last, w: c.a, dimAfter: false });
      $('#rp-tho').textContent = th + '°';
      $$('[data-m]', fig).forEach(b => b.classList.toggle('on', b.dataset.m === mode));
      const o = calc(ORIG, shift), same = close(o.out, c.out), shuffled = toks.join('') !== ORIG.join('');
      const z = calc(toks, 0), dw = Math.max(...z.a.map((w, j) => Math.abs(w - c.a[j])));
      $('#rp-out').innerHTML = `<b>${lb[last]}</b> passes on ${A.vec(c.out, 3)}` +
        (shuffled ? ` · original order: ${A.vec(o.out, 3)} → <b class="${same ? 'teal' : 'red'}">${same ? 'the same: order is invisible' : 'different: order matters'}</b>` : ' · press <b>shuffle the middle</b> to compare') +
        `<br>shifted ${shift} seat${shift === 1 ? '' : 's'}${shift ? ` · weights vs no shift: <b class="${dw < 5e-4 ? 'teal' : 'red'}">${dw < 5e-4 ? 'unchanged' : `changed by up to ${Math.round(dw * 100)} points`}</b>` : ''}`;
      upMat(); upTex();
    }
    radio($$('[data-m]', fig), b => { mode = b.dataset.m; draw(); });
    $('#rp-th').addEventListener('input', e => { th = +e.target.value; draw(); });
    $('#rp-shuf').onclick = () => {
      const mid = toks.slice(1, -1), before = toks.join('');
      for (let t = 0; t < 20 && toks.join('') === before; t++) {
        for (let i = mid.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [mid[i], mid[j]] = [mid[j], mid[i]]; }
        toks = [toks[0], ...mid, toks[toks.length - 1]];
      }
      draw();
    };
    $('#rp-shift').onclick = () => { shift = (shift + 1) % 6; $('#rp-shift').textContent = shift === 5 ? 'shift back to 0' : 'shift right by 1'; draw(); };
    $('#rp-reset').onclick = () => { toks = ORIG.slice(); mode = 'none'; th = 20; shift = 0; key = 0; $('#rp-th').value = 20; $('#rp-shift').textContent = 'shift right by 1'; draw(); };
    PYHOOKS.rope = {
      inject: () => ({ tokens: toks.map(A.glyph), letters: toks.map(t => A.LETTER[t]), theta: th, W }),
      apply: ex => { const t = +ex.theta; if (isFinite(t)) { th = clamp(Math.round(t), 0, 40); $('#rp-th').value = th; if (mode === 'none') mode = 'rope'; draw(); return `θ = ${th}°, RoPE on`; } return 'expected export = {"theta": degrees}'; },
    };
    draw();
  })();

  // ===================================================================================
  // Demo 10 · the playground
  // ===================================================================================
  (() => {
    const fig = $('#pg'); if (!fig) return;
    const PRESETS = ['start', 'back', 'twin', 'ahead', 'avg'];
    const fresh = () => ({ word: 'tai toad', mask: true, rope: 0, selH: 1, selT: 8, heads: ['start', 'back', 'twin'].map(p => ({ on: true, preset: p, view: HEADS[p].view, WQ: A.copyM(HEADS[p].WQ), WK: A.copyM(HEADS[p].WK) })) });
    let S = fresh();
    const host = $('#pg-heads'), cards = [];
    S.heads.forEach((h, k) => {
      const c = document.createElement('div');
      c.className = 'pghead';
      c.innerHTML = `<div class="pgtop"><b>head ${k + 1}</b><label class="chk"><input type="checkbox" class="on" checked> on</label>
        <select class="view" aria-label="head ${k + 1} reads"><option value="letters">letters</option><option value="positions">positions</option></select>
        <select class="pre" aria-label="head ${k + 1} preset">${PRESETS.map(p => `<option value="${p}">${HEADS[p].name}</option>`).join('')}<option value="custom">custom</option></select></div>
        <div class="pgm"><div class="wq"></div><div class="wk"></div></div><div class="heatwrap"></div>`;
      host.appendChild(c);
      const card = { el: c };
      card.wq = A.MatEd($('.wq', c), 'W<sub>Q</sub>', h.WQ, m => { S.heads[k].WQ = m; S.heads[k].preset = 'custom'; draw(); }, { ops: ['I', '0', '×−1', '⟲', '⟳'] });
      card.wk = A.MatEd($('.wk', c), 'W<sub>K</sub>', h.WK, m => { S.heads[k].WK = m; S.heads[k].preset = 'custom'; draw(); }, { ops: ['I', '0', '×−1', '⟲', '⟳'] });
      $('.on', c).addEventListener('change', e => { S.heads[k].on = e.target.checked; draw(); });
      $('.view', c).addEventListener('change', e => { S.heads[k].view = e.target.value; S.heads[k].preset = 'custom'; draw(); });
      $('.pre', c).addEventListener('change', e => { if (e.target.value !== 'custom') setHead(k, e.target.value); draw(); });
      c.addEventListener('click', e => { if (!e.target.closest('button, select, input, tr')) { S.selH = k; draw(); } });
      cards.push(card);
    });
    function setHead(k, p) { const h = S.heads[k]; h.preset = p; h.view = HEADS[p].view; h.WQ = A.copyM(HEADS[p].WQ); h.WK = A.copyM(HEADS[p].WK); cards[k].wq.set(h.WQ, true); cards[k].wk.set(h.WK, true); }
    const plane = A.Plane($('#pg-cv'), { auto: true });
    const strip = A.Strip($('#pg-strip'), i => { S.selT = i; draw(); });
    const wordIn = $('#pg-word');
    wordIn.value = S.word;
    wordIn.addEventListener('input', () => {
      const w = A.cleanWord(wordIn.value);
      $('#pg-wmsg').textContent = w !== wordIn.value.toLowerCase() ? 'Only a, d, i, o, t and space have arrows here (up to 8 letters).' : '';
      if (w.length) { S.word = w; S.selT = w.length; draw(); }
    });
    $('#pg-mask').addEventListener('change', e => { S.mask = e.target.checked; draw(); });
    $('#pg-rope').addEventListener('input', e => { S.rope = +e.target.value; draw(); });
    const runH = h => A.run({ word: S.word, view: h.view, WQ: h.WQ, WK: h.WK, mask: S.mask, rope: S.rope });
    const upMat = matUpdater('pg', () => {
      const parts = [];
      S.heads.forEach((h, k) => { if (h.on) { const r = runH(h), lb = A.labels(r.toks); parts.push(mt(`head ${k + 1}: A`, r.A, { rows: lb, cols: lb }), mt(`head ${k + 1}: out`, r.out, { rows: lb, cols: ['x', 'y'] })); } });
      return parts.length ? meq(parts) : '<p class="small">All heads are off.</p>';
    });
    const upTex = mathUpdater('pg', () => {
      const h = S.heads[S.selH], r = runH(h), i = S.selT;
      tex($('#pg-tex'), `\\text{head ${S.selH + 1}:}\\quad q_{${i}} = ${A.rv(r.Q[i])} \\qquad a_{${i}j} = (${r.A[i].map(v => num(v)).join(',\\ ')}) \\qquad y_{${i}} = ${A.rv(r.out[i])}`);
    });
    function draw() {
      S.selT = clamp(S.selT, 0, S.word.length);
      $('#pg-ropeo').textContent = S.rope + '°';
      let lines = [];
      S.heads.forEach((h, k) => {
        const c = cards[k].el, r = runH(h);
        c.classList.toggle('sel', k === S.selH); c.classList.toggle('off', !h.on);
        $('.view', c).value = h.view; $('.pre', c).value = h.preset; $('.on', c).checked = h.on;
        A.heat($('.heatwrap', c), r.toks, r.A, { sel: S.selT, masked: S.mask ? upper(r.n) : null, nums: false, onPick: i => { S.selT = i; S.selH = k; draw(); } });
        if (h.on) {
          const lb = A.labels(r.toks), j = r.A[S.selT].indexOf(Math.max(...r.A[S.selT])), d = A.decode(r.out[S.selT]);
          lines.push(`head ${k + 1}: brightest ${lb[j]} ${A.pctS(r.A[S.selT][j])}, brings back ≈ <b class="red">${d.t ? A.glyph(d.t) : '–'}</b>`);
        }
      });
      const h = S.heads[S.selH], r = runH(h), lb = A.labels(r.toks), i = S.selT;
      plane.set({ keys: r.K.map((kv, j) => ({ v: kv, label: lb[j], w: S.mask && j > i ? 0 : r.A[i][j], dim: S.mask && j > i })), query: { v: r.Q[i], label: 'q' + sub(i) } });
      strip.render(r.toks, { sel: i, w: r.A[i], dimAfter: S.mask });
      $('#pg-out').innerHTML = `plane: head ${S.selH + 1}, <b>${lb[i]}</b> asking<br>` + (lines.length ? lines.join('<br>') : 'all heads are off');
      upMat(); upTex();
    }
    $('#pg-reset').onclick = () => {
      S = fresh(); wordIn.value = S.word; $('#pg-wmsg').textContent = ''; $('#pg-mask').checked = true; $('#pg-rope').value = 0;
      S.heads.forEach((h, k) => { cards[k].wq.set(h.WQ, true); cards[k].wk.set(h.WK, true); });
      draw();
    };
    PYHOOKS.pg = {
      inject: () => { const r = A.run({ word: S.word }); return { tokens: r.toks.map(A.glyph), letters: r.L, positions: r.toks.map((_, i) => A.posArrow(i)), rope: S.rope, mask: S.mask, heads: S.heads.map(h => ({ view: h.view, WQ: A.copyM(h.WQ), WK: A.copyM(h.WK) })) }; },
      apply: ex => {
        if (!Array.isArray(ex.heads)) return 'expected export = {"heads": [...]}';
        ex.heads.slice(0, 3).forEach((h, k) => {
          const H = S.heads[k];
          if (h.view === 'letters' || h.view === 'positions') H.view = h.view;
          if (h.WQ) { H.WQ = A.roundM(h.WQ.map(r => r.map(v => clamp(+v, -5, 5)))); cards[k].wq.set(H.WQ, true); }
          if (h.WK) { H.WK = A.roundM(h.WK.map(r => r.map(v => clamp(+v, -5, 5)))); cards[k].wk.set(H.WK, true); }
          H.preset = 'custom';
        });
        draw(); return 'heads updated';
      },
    };
    draw();
  })();
})();
