// Demo 6 · Be the head: set W_Q, W_K (and W_V) by hand until a head does what a puzzle asks.
// Solved heads go into the URL (#head=…) so they can be shared. Depends on figure.js and core.js.
(() => {
  'use strict';
  const A = ATN, fig = $('#head');
  if (!fig) return;
  const I = A.I2, R40 = A.rotM(A.STEP);
  const SOL = {
    start: { WQ: [[5, 0], [0, 0]], WK: [[-5, 0], [0, 0]] },
    prev: { WQ: A.roundM(R40.map(r => r.map(v => v * 5))), WK: [[5, 0], [0, 5]] },
    same: { WQ: [[5, 0], [0, 5]], WK: [[5, 0], [0, 5]] },
  };
  const HINT = {
    start: 'All six letters point right, and only the 🐸 points left. Try to make every query point the same way, then make the 🐸\'s key the only one that agrees with it. A row of zeros in a matrix throws one direction away, and <b>×−1</b> flips the rest.',
    prev: 'In the positions view each token\'s arrow is one clock step (40°) further round than the one before. If every query pointed one step <em>back</em>, which key would it line up with? <b>⟳</b> rotates a matrix\'s output 40° clockwise. Then make the arrows long (<b>×2</b>) so the spotlight is sharp.',
    same: 'A letter\'s own key points exactly where its own arrow points. Which matrix leaves arrows where they are? Then remember Demo 4: a longer query makes a sharper spotlight.',
    free: 'No goal here: change anything and watch. Every puzzle\'s matrices work here too.',
  };
  const DEF = { puzzle: 'start', view: 'letters', word: 'tai toad', WQ: I(), WK: I(), WV: I(), sel: 8 };
  let S = JSON.parse(JSON.stringify(DEF));
  const solved = new Set(A.store.get('solved', []));

  // ---- controls ----
  const puzBtns = [...Object.keys(A.PUZ), 'free'].map((p, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.p = p;
    b.textContent = p === 'free' ? 'free play' : `${'①②③'[i]} ${A.PUZ[p].name}`;
    b.onclick = () => pickPuzzle(p);
    $('#hd-puz').appendChild(b);
    return b;
  });
  const viewBtns = $$('[data-v]', fig);
  viewBtns.forEach(b => b.addEventListener('click', () => { S.view = b.dataset.v; draw(); }));
  const eq = { WQ: null, WK: null, WV: null };
  eq.WQ = A.MatEd($('#hd-wq'), 'W<sub>Q</sub>', S.WQ, m => { S.WQ = m; draw(); }, { note: 'query' });
  eq.WK = A.MatEd($('#hd-wk'), 'W<sub>K</sub>', S.WK, m => { S.WK = m; draw(); }, { note: 'key' });
  eq.WV = A.MatEd($('#hd-wv'), 'W<sub>V</sub>', S.WV, m => { S.WV = m; draw(); }, { note: 'value', ops: ['I', '0', '×−1', '⟲'] });
  const wordIn = $('#hd-word');
  wordIn.value = S.word;
  wordIn.addEventListener('input', () => {
    const w = A.cleanWord(wordIn.value);
    $('#hd-wmsg').textContent = w !== wordIn.value.toLowerCase() ? 'Only a, d, i, o, t and space have arrows here (up to 8 letters).' : '';
    if (w.length) { S.word = w; S.sel = Math.min(S.sel, w.length) || w.length; S.sel = w.length; draw(); }
  });
  const plane = A.Plane($('#hd-cv'), {
    auto: true,
    onKey: k => {
      const n = S.word.length + 1;
      if (k === 'ArrowLeft') S.sel = (S.sel + n - 1) % n; else if (k === 'ArrowRight') S.sel = (S.sel + 1) % n; else return false;
      draw(); return true;
    },
  });
  const strip = A.Strip($('#hd-strip'), i => { S.sel = i; draw(); });

  function setMats(m) {
    for (const k of ['WQ', 'WK', 'WV']) if (m[k]) { S[k] = A.copyM(m[k]); eq[k].set(S[k], true); }
  }
  function pickPuzzle(p) {
    S.puzzle = p;
    if (p !== 'free') { S.view = A.PUZ[p].view; S.word = 'tai toad'; wordIn.value = S.word; $('#hd-wmsg').textContent = ''; setMats({ WQ: I(), WK: I(), WV: I() }); S.sel = 8; }
    $('#hd-hint').open = false;
    draw();
  }

  // ---- the URL: #head=p:start;view:letters;w:tai_toad;q:…;k:…;val:… ----
  const enc = M => M.flat().map(v => +v.toFixed(1)).join(',');
  const dec = s => { const a = String(s).split(',').map(Number); return a.length === 4 && a.every(isFinite) ? [[a[0], a[1]], [a[2], a[3]]].map(r => r.map(v => clamp(v, -5, 5))) : null; };
  const linkHash = () => `#head=p:${S.puzzle};view:${S.view};w:${encodeURIComponent(S.word.replace(/ /g, '_'))};q:${enc(S.WQ)};k:${enc(S.WK)};val:${enc(S.WV)}`;
  function fromHash() {
    const h = decodeURIComponent(location.hash || '');
    if (!h.startsWith('#head=')) return false;
    const kv = Object.fromEntries(h.slice(6).split(';').map(p => [p.slice(0, p.indexOf(':')), p.slice(p.indexOf(':') + 1)]));
    if (kv.p in A.PUZ || kv.p === 'free') S.puzzle = kv.p;
    if (kv.view === 'letters' || kv.view === 'positions') S.view = kv.view;
    const w = A.cleanWord((kv.w || '').replace(/_/g, ' '));
    if (w) { S.word = w; wordIn.value = w; }
    S.sel = S.word.length;
    setMats({ WQ: dec(kv.q), WK: dec(kv.k), WV: dec(kv.val) });
    return true;
  }

  // ---- drawing ----
  const upMat = matUpdater('head', () => {
    const r = A.run(S), lb = A.labels(r.toks);
    return meq([mt('X', r.X, { rows: lb, cols: ['x', 'y'] }), mt('Q', r.Q, { rows: lb, cols: ['x', 'y'] }), mt('K', r.K, { rows: lb, cols: ['x', 'y'] }), mt('V', r.V, { rows: lb, cols: ['x', 'y'] })])
      + meq([mt('A', r.A, { rows: lb, cols: lb }), '·', mt('V', r.V, { rows: lb, cols: ['x', 'y'] }), '=', mt('out', r.out, { rows: lb, cols: ['x', 'y'] })]);
  });
  const upTex = mathUpdater('head', () => {
    const r = A.run(S), i = S.sel, t = A.tg(r.toks[i]) + `_{${i}}`;
    tex($('#hd-tex'), `q_{${i}} = x_{${i}}W_Q = ${A.rv(r.X[i])}${A.tm(S.WQ)} = ${A.rv(r.Q[i])} \\qquad s_{${i}j} = \\frac{q_{${i}}\\cdot k_j}{\\sqrt2} = (${r.S[i].slice(0, i + 1).map(v => num(v, 1)).join(',\\ ')})`);
    tex($('#hd-tex2'), `a_{${i}j} = (${r.A[i].slice(0, i + 1).map(v => num(v)).join(',\\ ')}) \\qquad y_{${i}} = ${A.rv(r.out[i])} \\;(${t}\\text{ passes on})`);
  });
  function draw() {
    const r = A.run(S), n = r.n;
    S.sel = clamp(S.sel, 0, n - 1);
    const i = S.sel, lb = A.labels(r.toks);
    const chk = S.puzzle !== 'free' ? A.check(r, S.puzzle) : null;
    plane.set({
      keys: r.K.map((k, j) => ({ v: k, label: lb[j], w: j <= i ? r.A[i][j] : 0, dim: j > i })),
      query: { v: r.Q[i], label: 'q' + sub(i) },
    });
    strip.render(r.toks, { sel: i, w: r.A[i], marks: chk ? chk.per.map(v => (v == null ? null : v >= A.PASS)) : null });
    puzBtns.forEach(b => { b.classList.toggle('on', b.dataset.p === S.puzzle); b.classList.toggle('done', solved.has(b.dataset.p)); });
    viewBtns.forEach(b => b.classList.toggle('on', b.dataset.v === S.view));
    // goal + progress
    if (chk) {
      if (chk.ok && !solved.has(S.puzzle)) { solved.add(S.puzzle); A.store.set('solved', [...solved]); puzBtns.forEach(b => b.classList.toggle('done', solved.has(b.dataset.p))); }
      if (chk.ok) try { history.replaceState(null, '', linkHash()); } catch (e) { /* file:// */ }
      $('#hd-goal').innerHTML = `${A.PUZ[S.puzzle].goal}${S.view !== A.PUZ[S.puzzle].view ? ` <span class="prog">(this puzzle is meant for the <b>${A.PUZ[S.puzzle].view}</b> view)</span>` : ''} ` +
        (chk.ok ? `<span class="ok">✓ solved: the worst letter puts ${A.pctS(chk.min)} on target. The link in the address bar holds your head.</span>` : `<span class="prog">${chk.hits} of ${chk.of} letters ✓ (each needs ${A.pctS(A.PASS)})</span>`);
    } else $('#hd-goal').innerHTML = 'Free play: no goal, just a head. Try a word of your own.';
    $('#hd-hinttext').innerHTML = HINT[S.puzzle];
    $('#hd-show').disabled = S.puzzle === 'free';
    // readout
    const order = r.A[i].map((w, j) => [w, j]).filter(([, j]) => j <= i).sort((a, b) => b[0] - a[0]);
    const d = A.decode(r.out[i], S.WV);
    $('#hd-out').innerHTML = `<b>${lb[i]}</b> asks with q = ${A.vec(r.Q[i])} · brightest: ${order.slice(0, 3).map(([w, j]) => `${lb[j]} ${A.pctS(w)}`).join(', ')}` +
      `<br>passes on ${A.vec(r.out[i])}${d.t ? `, closest to the letter <b>${A.glyph(d.t)}</b> (cos ${fmt(d.cos)})` : ', nothing'}${chk && i > 0 ? ` · share on target: <b class="red">${A.pctS(chk.per[i])}</b>` : ''}`;
    upMat(); upTex();
  }

  $('#hd-show').onclick = () => { if (SOL[S.puzzle]) { S.view = A.PUZ[S.puzzle].view; setMats(SOL[S.puzzle]); draw(); } };
  $('#hd-reset').onclick = () => {
    S = JSON.parse(JSON.stringify(DEF)); wordIn.value = S.word; $('#hd-wmsg').textContent = ''; $('#hd-linkmsg').textContent = '';
    setMats(S); $('#hd-hint').open = false;
    try { if (location.hash.startsWith('#head=')) history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ignore */ }
    draw();
  };
  $('#hd-link').onclick = () => {
    const h = linkHash();
    try { history.replaceState(null, '', h); } catch (e) { /* ignore */ }
    const url = location.href.split('#')[0] + h, msg = $('#hd-linkmsg');
    const done = ok => { msg.textContent = ok ? 'link copied ✓' : 'the link is in the address bar'; setTimeout(() => { msg.textContent = ''; }, 2500); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(() => done(true), () => done(false)); else done(false);
  };

  PYHOOKS.head = {
    inject: () => { const r = A.run(S); return { tokens: r.toks.map(A.glyph), X: r.X, puzzle: S.puzzle === 'free' ? 'same' : S.puzzle, WQ: A.copyM(S.WQ), WK: A.copyM(S.WK), PASS: A.PASS }; },
    apply: ex => {
      if (!ex.WQ || !ex.WK) return 'expected export = {"WQ": 2×2, "WK": 2×2}';
      setMats({ WQ: ex.WQ.map(r => r.map(Number)), WK: ex.WK.map(r => r.map(Number)) }); draw();
      const r = A.run(S);
      return S.puzzle === 'free' ? 'head updated' : A.check(r, S.puzzle).ok ? 'head updated: puzzle solved ✓' : 'head updated: not solved yet';
    },
  };

  if (fromHash()) {
    draw();
    // a shared head: bring it into view once the page has laid out
    window.addEventListener('load', () => setTimeout(() => fig.scrollIntoView({ block: 'start', behavior: 'auto' }), 150));
  } else draw();
})();
