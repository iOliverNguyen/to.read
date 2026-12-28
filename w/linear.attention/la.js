// A memory that doesn't grow: every demo on the page. The math lives in core.js (LA).
// Uses the globals from /lib/ia/figure.js ($, $$, setup, mt, tex, mathUpdater, PYHOOKS, fmt, esc, clamp, evtPos, ...).

const LAUI = (() => {
  const RA = (a) => `rgba(204,42,65,${a.toFixed(3)})`, TA = (a) => `rgba(86,124,119,${a.toFixed(3)})`;
  // a cell colour: red positive, teal negative, against a fixed scale (1 = a fresh note)
  const cellC = (v, scale = 1, k = 0.85) => { const t = clamp(v / scale, -1, 1); return t >= 0 ? RA(Math.abs(t) * k) : TA(Math.abs(t) * k); };
  const bin = b => { // binary units, like "128 KiB per token" in the long-context article
    if (b >= 1024 ** 3) return +(b / 1024 ** 3).toPrecision(3) + ' GiB';
    if (b >= 1024 ** 2) return +(b / 1024 ** 2).toPrecision(3) + ' MiB';
    if (b >= 1024) return +(b / 1024).toPrecision(3) + ' KiB';
    return Math.round(b) + ' bytes';
  };
  const tokLabel = n => (n >= 1048576 ? (n / 1048576) + 'M' : n >= 1024 ? Math.round(n / 1024) + 'K' : String(n));
  const emoTex = e => `\\langle\\text{${LA.TYPES[e]}}\\rangle`;
  const vtex = (v, d = 2) => `\\begin{bmatrix}${v.map(x => num(x, d)).join(' & ')}\\end{bmatrix}`;
  // top letters of a 26-number read, as text or TeX
  const tops = (y, n = 3) => [...y].map((v, j) => [j, v]).sort((a, b) => b[1] - a[1]).slice(0, n);
  const resize = [];
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => resize.forEach(f => f()), 100); });
  // 26 bars, one per letter: value y[j]; marks the answer and the expected letter
  function bars(ctx, x0, y0, W, H, y, { scale = 1, want = -1, pick = -2, label = true, line = true } = {}) {
    const n = y.length, bw = W / n, mid = y0 + H * 0.62, up = H * 0.62 - 2, dn = H * 0.38 - (label ? 14 : 2);
    ctx.strokeStyle = 'rgba(34,39,42,0.25)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x0, Math.round(mid) + 0.5); ctx.lineTo(x0 + W, Math.round(mid) + 0.5); ctx.stroke();
    if (line) { // the answer line: a letter must reach 0.2
      const ly = mid - up * (LA.ANSWER / scale);
      ctx.setLineDash([3, 3]); ctx.strokeStyle = 'rgba(34,39,42,0.3)'; ctx.beginPath(); ctx.moveTo(x0, ly); ctx.lineTo(x0 + W, ly); ctx.stroke(); ctx.setLineDash([]);
    }
    for (let j = 0; j < n; j++) {
      const v = clamp(y[j] / scale, -1, 1.15), x = x0 + j * bw + bw * 0.15, w = bw * 0.7;
      ctx.fillStyle = v >= 0 ? (j === pick ? RED : 'rgba(34,39,42,0.45)') : TEAL;
      if (v >= 0) ctx.fillRect(x, mid - v * up, w, v * up); else ctx.fillRect(x, mid, w, -v * dn);
      if (label) {
        ctx.font = `${j === want ? 600 : 400} ${bw < 11 ? 9 : 11}px JetBrains Mono, monospace`; ctx.textAlign = 'center';
        ctx.fillStyle = j === want ? RED : MUTED; ctx.fillText(LA.LET[j], x0 + j * bw + bw / 2, y0 + H - 2);
      }
    }
  }
  function mathAll() {
    const go = () => window.renderMathInElement && window.renderMathInElement(document.body, {
      delimiters: [{ left: '\\[', right: '\\]', display: true }, { left: '\\(', right: '\\)', display: false }],
      ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'], throwOnError: false,
    });
    if (window.renderMathInElement) go(); else window.addEventListener('load', go);
  }
  return { cellC, bin, tokLabel, emoTex, vtex, tops, resize, bars, mathAll, RA, TA };
})();

// ---------- Demo 1: the same answer, two ways ----------
(() => {
  if (!$('#sum')) return;
  const N = LA.nameRun(), T = LA.NAME.length;
  let i = T - 1, mode = 'lin';
  const cv = $('#s-cv');
  const tokHtml = t => (t === '🐸' ? '🐸' : esc(t));
  $('#s-toks').innerHTML = LA.NAME.map((t, j) => `<button class="chip la-tok${j === 0 ? ' start' : ''}" data-i="${j}" aria-label="token ${j}: ${t === '🐸' ? 'the prompt 🐸' : t === '␣' ? 'space' : t === '.' ? 'the end' : t}">${tokHtml(t)}</button>`).join('');
  let cell = 20, pad = 22;
  function draw() {
    const W = Math.min(cv.parentElement.clientWidth, 340);
    pad = 22; cell = (W - pad) / T;
    const H = pad + T * cell, ctx = setup(cv, W, H);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    const A = mode === 'soft' ? N.soft : N.lin;
    ctx.font = '12px JetBrains Mono, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let j = 0; j < T; j++) {
      ctx.fillStyle = j === i ? RED : MUTED;
      ctx.fillText(LA.NAME[j], pad + j * cell + cell / 2, pad / 2);
      ctx.fillText(LA.NAME[j], pad / 2, pad + j * cell + cell / 2);
    }
    for (let r = 0; r < T; r++) for (let c = 0; c <= r; c++) {
      ctx.fillStyle = LAUI.RA(0.04 + 0.86 * A[r][c]);
      ctx.fillRect(pad + c * cell + 0.5, pad + r * cell + 0.5, cell - 1, cell - 1);
    }
    ctx.strokeStyle = FG; ctx.lineWidth = 2; ctx.strokeRect(pad + 1, pad + i * cell + 1, (i + 1) * cell - 2, cell - 2);
    ctx.textBaseline = 'alphabetic';
  }
  function side() {
    $$('#s-toks .la-tok').forEach(b => b.classList.toggle('on', +b.dataset.i === i));
    $$('#s-mode .chip').forEach(b => b.classList.toggle('on', b.dataset.m === mode));
    const lab = ['1', '2', '3', '4'];
    const kept = 2 * LA.DQ * (i + 1);
    if (mode === 'lin') {
      $('#s-mem').innerHTML = `<div class="meq">${mt(`S<sub>${i}</sub>`, N.Ss[i], { rows: lab, cols: lab })}${mt(`z<sub>${i}</sub>`, [N.zs[i]], { cols: lab })}</div>`;
      $('#s-stats').innerHTML = `<div>token ${i} reads with one query</div><div>the list: <b>${kept}</b> numbers (k and v of ${i + 1} tokens)</div><div>the running sums: <b class="red">20</b> numbers, at every token</div>`;
    } else {
      $('#s-mem').innerHTML = `<p class="small">No running sum. Each weight is \\(e^{s_{ij}}\\) over a total of <em>this</em> query's exponentials, so nothing can be added up before the query arrives: all ${i + 1} keys and values must stay.</p>`;
      $('#s-stats').innerHTML = `<div>the list: <b>${kept}</b> numbers (k and v of ${i + 1} tokens)</div><div>largest weight in the row: <b class="red">${Math.round(100 * Math.max(...N.soft[i]))}%</b></div>`;
      if (window.renderMathInElement) window.renderMathInElement($('#s-mem'), { delimiters: [{ left: '\\(', right: '\\)', display: false }] });
    }
    const rowsH = mode === 'lin'
      ? [['from the weights (grid)', N.yGrid(i)], ['from S and z (running sum)', N.yRun(i)]]
      : [['softmax attention', N.ySoft(i)], ['no softmax, for comparison', N.yGrid(i)]];
    const diff = Math.max(...N.yGrid(i).map((v, c) => Math.abs(v - N.yRun(i)[c])));
    $('#s-out').innerHTML = `<table class="la-t"><tr><th>output y<sub>${i}</sub> of "${esc(LA.NAME[i])}"</th><th>1</th><th>2</th><th>3</th><th>4</th></tr>` +
      rowsH.map(([n, y]) => `<tr><td>${n}</td>${y.map(v => `<td>${fmt(v, 4)}</td>`).join('')}</tr>`).join('') +
      `</table><div class="small">${mode === 'lin' ? `largest difference between the two: ${diff.toExponential(1)}` : 'two different answers: the softmax is a different weighting, not a reordering'}</div>`;
  }
  const upTex = mathUpdater('sum', () => {
    const q = N.fQ[i];
    tex($('#s-tex'), `y_{${i}} = \\frac{\\sum_{j \\le ${i}} \\big(\\phi(q_{${i}}) \\cdot \\phi(k_j)\\big)\\, v_j}{\\sum_{j \\le ${i}} \\phi(q_{${i}}) \\cdot \\phi(k_j)} = \\frac{\\phi(q_{${i}})\\, S_{${i}}}{\\phi(q_{${i}}) \\cdot z_{${i}}}, \\quad S_{${i}} = S_{${i - 1 < 0 ? '-1' : i - 1}} + \\phi(k_{${i}})^{\\top} v_{${i}}, \\quad z_{${i}} = z_{${i - 1 < 0 ? '-1' : i - 1}} + \\phi(k_{${i}})`);
    tex($('#s-tex2'), `\\phi(q_{${i}}) = ${LAUI.vtex(q)}, \\quad \\phi(q_{${i}}) \\cdot z_{${i}} = ${num(LA.dot(q, N.zs[i]), 3)}, \\quad y_{${i}} = ${LAUI.vtex(N.yRun(i), 3)}`);
  });
  function paint() { draw(); side(); upTex(); }
  $('#s-toks').addEventListener('click', e => { const b = e.target.closest('.la-tok'); if (b) { i = +b.dataset.i; paint(); } });
  $('#s-mode').addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) { mode = b.dataset.m; paint(); } });
  cv.addEventListener('pointerdown', e => { const [, y] = evtPos(cv, e); const r = Math.floor((y - pad) / cell); if (r >= 0 && r < T) { i = r; paint(); } });
  cv.addEventListener('keydown', e => { const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); i = clamp(i + d, 0, T - 1); paint(); } });
  PYHOOKS.sum = {
    inject: () => ({ tokens: LA.NAME, X: N.X, W_Q: LA.WQ, W_K: LA.WK, W_V: LA.WV, i }),
    apply: ex => { if (ex.i != null) { i = clamp(Math.round(ex.i), 0, T - 1); mode = 'lin'; paint(); return `token ${i}`; } },
  };
  LAUI.resize.push(draw);
  paint();
})();

// ---------- Demo 2: the memory game ----------
const GAME = (() => {
  if (!$('#game')) return null;
  const R = LA.RULES, cv = $('#g-cv'), out = $('#g-out');
  const st = { notes: LA.START.slice(), alpha: 0.9, view: 'plain', ask: 3, key: 3, S: null };
  const g = LA.rng(4242);
  const listeners = [];
  $('#g-keys').innerHTML = LA.EMO.map((e, k) => `<button class="chip la-emo" data-k="${k}" aria-label="write to ${e} (${LA.TYPES[k]})">${e}</button>`).join('');
  $('#g-ask').insertAdjacentHTML('beforeend', LA.EMO.map((e, k) => `<button class="chip la-emo" data-k="${k}" aria-label="ask ${e} (${LA.TYPES[k]})">${e}</button>`).join(''));
  $('#g-rules').insertAdjacentHTML('beforeend', R.map(r => `<button class="chip" data-r="${r.id}">${r.name}</button>`).join(''));
  const rule = () => R.find(r => r.id === st.view);
  function compute() { st.S = LA.play(st.notes, st.alpha); }
  function notesStrip() {
    const n = st.notes.length;
    $('#g-notes').innerHTML = `<span class="lbl">notes</span>` + (n ? st.notes.map(([k, c], t) => k < 0
      ? `<span class="la-note end" title="the end of a name">·</span>`
      : `<button class="la-note${t === n - 1 ? ' last' : ''}${k === st.ask ? ' asked' : ''}" data-k="${k}" title="ask ${LA.EMO[k]}">${LA.EMO[k]}${LA.LET[c]}</button>`).join('') : '<span class="small">empty: write a note</span>');
  }
  let cell = 12, x0 = 0, hdr = 16;
  function draw() {
    const W = Math.max(260, cv.parentElement.clientWidth);
    const lab = 18, kc = 1, gap = 10;
    cell = Math.min(24, Math.floor((W - lab - gap) / (LA.NV + kc)));
    x0 = lab + kc * cell + gap; hdr = 16;
    const H = hdr + LA.DK * cell + 4, ctx = setup(cv, W, H);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    const S = st.S[st.view], k = LA.KEYS[st.ask];
    const L = LA.latest(st.notes).get(st.ask), y = LA.read(S, k), pick = LA.pick(y);
    ctx.font = '11px JetBrains Mono, monospace'; ctx.textAlign = 'center';
    ctx.fillStyle = MUTED; ctx.fillText('k', lab + cell / 2, 12);
    for (let j = 0; j < LA.NV; j++) { ctx.fillStyle = L && j === L.val ? RED : MUTED; ctx.font = `${L && j === L.val ? 600 : 400} ${cell < 13 ? 9 : 11}px JetBrains Mono, monospace`; ctx.fillText(LA.LET[j], x0 + j * cell + cell / 2, 12); }
    ctx.font = '10px JetBrains Mono, monospace';
    for (let r = 0; r < LA.DK; r++) {
      ctx.fillStyle = MUTED; ctx.textAlign = 'right'; ctx.fillText(r + 1, lab - 4, hdr + r * cell + cell / 2 + 3);
      ctx.fillStyle = LAUI.cellC(k[r]); ctx.fillRect(lab + 0.5, hdr + r * cell + 0.5, cell - 1, cell - 1);
      for (let j = 0; j < LA.NV; j++) { ctx.fillStyle = LAUI.cellC(S[r * LA.NV + j]); ctx.fillRect(x0 + j * cell + 0.5, hdr + r * cell + 0.5, cell - 1, cell - 1); }
    }
    ctx.strokeStyle = 'rgba(34,39,42,0.12)'; ctx.lineWidth = 1;
    for (let j = 0; j <= LA.NV; j++) { ctx.beginPath(); ctx.moveTo(x0 + j * cell + 0.5, hdr); ctx.lineTo(x0 + j * cell + 0.5, hdr + LA.DK * cell); ctx.stroke(); }
    ctx.strokeStyle = FG; ctx.lineWidth = 1.5; ctx.strokeRect(x0 - 0.5, hdr - 0.5, LA.NV * cell + 1, LA.DK * cell + 1); ctx.strokeRect(lab - 0.5, hdr - 0.5, cell + 1, LA.DK * cell + 1);
    if (pick >= 0) { ctx.strokeStyle = RED; ctx.lineWidth = 2; ctx.strokeRect(x0 + pick * cell + 1, hdr + 1, cell - 2, LA.DK * cell - 2); }
    // the readout
    const W2 = W, H2 = 92, c2 = setup(out, W2, H2);
    c2.fillStyle = '#fff'; c2.fillRect(0, 0, W2, H2);
    c2.font = '11px JetBrains Mono, monospace'; c2.fillStyle = MUTED; c2.textAlign = 'left';
    c2.fillText(`${LA.EMO[st.ask]} k S`, 2, 12);
    LAUI.bars(c2, x0, 4, LA.NV * cell, H2 - 6, y, { want: L ? L.val : -1, pick });
  }
  function verdict() {
    const S = st.S[st.view], y = LA.read(S, LA.KEYS[st.ask]), pick = LA.pick(y), L = LA.latest(st.notes).get(st.ask);
    const t = LAUI.tops(y, 3), name = rule().name, e = LA.EMO[st.ask];
    let s;
    if (pick >= 0) s = `<b>${name}</b>, asked ${e}: <b class="red">${LA.LET[pick]}</b> (${fmt(y[pick])})`;
    else if (t[0][1] < LA.ANSWER) s = `<b>${name}</b>, asked ${e}: nothing reaches 0.2 (brightest: ${LA.LET[t[0][0]]} at ${fmt(t[0][1])}), so no answer`;
    else { const tied = t.filter(([, v]) => v > 0.99 * t[0][1]).map(([j]) => LA.LET[j]); s = `<b>${name}</b>, asked ${e}: ${tied.join(', ')} tie at ${fmt(t[0][1])}, so no answer`; }
    s += L ? ` · the latest note says <b>${LA.LET[L.val]}</b>, ${L.age === 0 ? 'just written' : L.age + ' note' + (L.age > 1 ? 's' : '') + ' ago'} ${pick === L.val ? '<span class="la-ok">✓</span>' : '<span class="la-no">✗</span>'}` : ` · ${e} hasn't been written in this name`;
    $('#g-verdict').innerHTML = s;
  }
  const ids = [...R.map(r => r.id), 'cache'];
  const names = { plain: 'plain sum', gate: 'gate', delta: 'delta rule', gdelta: 'gate + delta', cache: 'the whole list (attention)' };
  function recalls() { const o = {}; for (const r of ids) o[r] = LA.recall(st.S, st.notes, r); return o; }
  function score() {
    const n = st.notes.filter(([k]) => k >= 0).length, rc = recalls();
    const rows = ids.map(r => {
      const { ok, n: m, per } = rc[r], stale = LA.stale(st.S, st.notes, r), still = stale.filter(([, a]) => a >= 0);
      const chips = per.map(([k, a, good]) => `<span class="la-ans ${good ? 'ok' : 'no'}" title="${LA.TYPES[k]}">${LA.EMO[k]}${a >= 0 ? LA.LET[a] : '?'}</span>`).join('');
      return `<tr class="${r === st.view ? 'on' : ''}"><td>${names[r]}</td><td>${r === 'cache' ? n * (LA.DK + LA.NV) : LA.DK * LA.NV}</td><td><b>${ok} of ${m}</b></td><td class="la-chips">${chips || '<span class="small">nothing yet</span>'}</td><td>${stale.length ? `${still.length} of ${stale.length}` : '<span class="small">none</span>'}</td></tr>`;
    }).join('');
    $('#g-score').innerHTML = `<table class="la-t la-score"><tr><th>memory</th><th>numbers kept</th><th>recall</th><th>answers for this name</th><th>old emoji it still answers</th></tr>${rows}</table>`;
  }
  const upTex = mathUpdater('game', () => {
    const last = [...st.notes].reverse().find(([k]) => k >= 0), r = rule();
    if (!last) { tex($('#g-tex'), '\\text{no notes yet}'); tex($('#g-tex2'), '\\hat v = k\\,S = 0'); return; }
    const [k, c] = last, gate = r.gate ? `${num(st.alpha)}\\,` : '';
    const write = r.delta ? `\\big(v - k\\,${r.gate ? `(${num(st.alpha)}\\,S)` : 'S'}\\big)` : 'v';
    tex($('#g-tex'), `\\text{${r.name}}: \\quad S \\leftarrow ${gate}S + k^{\\top} ${write}, \\qquad k = k_{${LAUI.emoTex(k)}} = ${LAUI.vtex(LA.KEYS[k])}, \\quad v = \\text{one-hot}(\\text{${LA.LET[c]}})`);
    const y = LA.read(st.S[st.view], LA.KEYS[st.ask]), t = LAUI.tops(y, 3);
    tex($('#g-tex2'), `\\hat v = k_{${LAUI.emoTex(st.ask)}}\\, S = [\\,${t.map(([j, v]) => `\\text{${LA.LET[j]}}: ${num(v)}`).join(',\\; ')},\\; \\dots\\,]`);
  });
  function paint() {
    compute(); notesStrip(); draw(); verdict(); score(); upTex();
    $$('#g-keys .la-emo').forEach(b => b.classList.toggle('on', +b.dataset.k === st.key));
    $$('#g-ask .la-emo').forEach(b => b.classList.toggle('on', +b.dataset.k === st.ask));
    $$('#g-rules .chip').forEach(b => b.classList.toggle('on', b.dataset.r === st.view));
    $('#g-alpha').value = st.alpha; $('#g-asl output').textContent = st.alpha.toFixed(2);
    $('#g-undo').disabled = !st.notes.length;
    listeners.forEach(f => f());
  }
  const letter = () => { const v = ($('#g-let').value || '').toLowerCase().replace(/[^a-z]/g, ''); return v ? LA.LET.indexOf(v[v.length - 1]) : -1; };
  function write(k, c) { st.notes.push([k, c]); st.ask = k; if (st.notes.length > 200) st.notes.shift(); paint(); }
  $('#g-keys').addEventListener('click', e => { const b = e.target.closest('.la-emo'); if (b) { st.key = +b.dataset.k; paint(); $('#g-let').focus(); } });
  $('#g-ask').addEventListener('click', e => { const b = e.target.closest('.la-emo'); if (b) { st.ask = +b.dataset.k; paint(); } });
  $('#g-notes').addEventListener('click', e => { const b = e.target.closest('button.la-note'); if (b) { st.ask = +b.dataset.k; paint(); } });
  $('#g-rules').addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) { st.view = b.dataset.r; paint(); } });
  $('#g-let').addEventListener('input', () => { const c = letter(); $('#g-let').value = c >= 0 ? LA.LET[c] : ''; });
  $('#g-let').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#g-write').click(); } });
  $('#g-write').onclick = () => { const c = letter(); if (c < 0) { $('#g-let').focus(); return; } write(st.key, c); };
  $('#g-rand').onclick = () => { const [k, c] = LA.randomNote(g); write(k, c); };
  $('#g-8').onclick = () => { for (let t = 0; t < 8; t++) st.notes.push(LA.randomNote(g)); if (st.notes.length > 200) st.notes.splice(0, st.notes.length - 200); st.ask = st.notes[st.notes.length - 1][0]; paint(); };
  $('#g-dot').onclick = () => { if (st.notes.length && st.notes[st.notes.length - 1][0] >= 0) { st.notes.push([-1, -1]); paint(); } };
  $('#g-undo').onclick = () => { st.notes.pop(); paint(); };
  $('#g-reset').onclick = () => { Object.assign(st, { notes: LA.START.slice(), alpha: 0.9, view: 'plain', ask: 3, key: 3 }); $('#g-let').value = 'w'; paint(); };
  $('#g-alpha').addEventListener('input', e => { st.alpha = +e.target.value; paint(); });
  PYHOOKS.game = {
    inject: () => {
      const rc = recalls(), js = {}, py = { plain: 'plain', gate: 'gate', delta: 'delta', gdelta: 'gate + delta' }; // the drawer's rule names
      R.forEach(r => { js[py[r.id]] = `${rc[r.id].ok} of ${rc[r.id].n}`; });
      return { keys: LA.KEYS, emoji: LA.EMO, letters: LA.LET, notes: st.notes, alpha: st.alpha, js_recall: js };
    },
    apply: ex => {
      if (ex.alpha != null) st.alpha = clamp(+ex.alpha, 0.5, 1);
      if (Array.isArray(ex.notes)) st.notes = ex.notes.map(([k, c]) => [clamp(Math.round(k), -1, 7), k < 0 ? -1 : clamp(Math.round(c), 0, 25)]);
      paint(); return `gate α = ${st.alpha.toFixed(2)}, ${st.notes.length} notes`;
    },
  };
  LAUI.resize.push(draw);
  paint();
  return { st };
})();

// ---------- Demo 3: one write, up close ----------
(() => {
  if (!$('#one')) return;
  let extra = [], key = 3;
  const base = () => [...LA.START, ...extra];
  $('#o-keys').innerHTML = LA.EMO.map((e, k) => `<button class="chip la-emo" data-k="${k}" aria-label="write to ${e} (${LA.TYPES[k]})">${e}</button>`).join('');
  const letter = () => { const v = ($('#o-let').value || '').toLowerCase().replace(/[^a-z]/g, ''); return v ? LA.LET.indexOf(v[v.length - 1]) : -1; };
  function state() {
    const c = Math.max(0, letter()), notes = base(), k = LA.KEYS[key], out = {};
    for (const r of [LA.RULES[0], LA.RULES[2]]) {
      const S = LA.mem(); for (const [kk, cc] of notes) LA.write(S, r, 1, kk, cc);
      const before = LA.read(S, k), v = new Float64Array(LA.NV); v[c] = 1;
      const w = r.delta ? v.map((x, j) => x - before[j]) : v;
      LA.write(S, r, 1, key, c);
      out[r.id] = { before, v, w, after: LA.read(S, k) };
    }
    return { c, notes, out };
  }
  function draw(cv, o, c) {
    const W = Math.max(200, cv.parentElement.clientWidth), rowH = 46, lab = 62, H = 4 * rowH + 4, ctx = setup(cv, W, H);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    const rows = [['says now', o.before], ['the note', o.v], ['written', o.w], ['says after', o.after]];
    rows.forEach(([n, y], r) => {
      ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = r === 2 ? RED : MUTED; ctx.textAlign = 'left';
      ctx.fillText(n, 2, r * rowH + 20);
      LAUI.bars(ctx, lab, r * rowH + 2, W - lab - 2, rowH - 2, y, { want: c, pick: r === 3 || r === 0 ? LA.pick(y) : -2, label: r === 3, line: r === 0 || r === 3, scale: 2 });
    });
  }
  const upTex = mathUpdater('one', () => {
    const { c, out } = state(), d = out.delta, t = LAUI.tops(d.before, 2), e = LAUI.tops(d.w.map(Math.abs), 3).map(([j]) => j);
    tex($('#o-tex'), `\\hat v = k_{${LAUI.emoTex(key)}}\\, S = [\\,${t.map(([j, v]) => `\\text{${LA.LET[j]}}: ${num(v)}`).join(',\\; ')},\\, \\dots\\,], \\qquad v - \\hat v = [\\,${e.map(j => `\\text{${LA.LET[j]}}: ${num(d.w[j])}`).join(',\\; ')},\\, \\dots\\,], \\qquad S \\leftarrow S + k^{\\top}(v - \\hat v)`);
    tex($('#o-tex2'), `k\\,S_{\\text{after}} = k\\,S + (k \\cdot k)(v - \\hat v) = \\hat v + 1 \\cdot (v - \\hat v) = v = \\text{one-hot}(\\text{${LA.LET[c]}})`);
  });
  function paint() {
    const { c, out } = state();
    $$('#o-keys .la-emo').forEach(b => b.classList.toggle('on', +b.dataset.k === key));
    draw($('#o-cv0'), out.plain, c); draw($('#o-cv1'), out.delta, c);
    const p = LA.pick(out.plain.after), q = LA.pick(out.delta.after), wmax = Math.max(...out.delta.w.map(Math.abs));
    const tie = y => LAUI.tops(y, 6).filter(([, v]) => v > 0.99 * LAUI.tops(y, 1)[0][1]).map(([j]) => LA.LET[j]).join(', ');
    $('#o-verdict').innerHTML = `${LA.EMO[key]} → <b>${LA.LET[c]}</b>. Plain sum after: ${p >= 0 ? `<b>${LA.LET[p]}</b>` : `${tie(out.plain.after)} tie, no answer`} · delta rule after: ${q >= 0 ? `<b>${LA.LET[q]}</b> (${fmt(out.delta.after[q])})` : 'no answer'} · largest number the delta rule writes: ${fmt(wmax)}${wmax < 1e-9 ? ' (nothing surprising)' : ''}`;
    upTex();
  }
  $('#o-keys').addEventListener('click', e => { const b = e.target.closest('.la-emo'); if (b) { key = +b.dataset.k; paint(); } });
  $('#o-let').addEventListener('input', () => { const c = letter(); $('#o-let').value = c >= 0 ? LA.LET[c] : ''; paint(); });
  $('#o-let').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#o-write').click(); } });
  $('#o-write').onclick = () => { const c = letter(); if (c < 0) return; extra.push([key, c]); paint(); };
  $('#o-reset').onclick = () => { extra = []; key = 3; $('#o-let').value = 'w'; paint(); };
  PYHOOKS.one = {
    inject: () => ({ keys: LA.KEYS, emoji: LA.EMO, letters: LA.LET, notes: base(), e: key, c: Math.max(0, letter()) }),
    apply: ex => { if (ex.e != null) key = clamp(Math.round(ex.e), 0, 7); if (ex.c != null) $('#o-let').value = LA.LET[clamp(Math.round(ex.c), 0, 25)]; paint(); return `next note: ${LA.EMO[key]} → ${$('#o-let').value}`; },
  };
  LAUI.resize.push(paint);
  paint();
})();

// ---------- Demo 4: one gate per head, or one per row ----------
(() => {
  if (!$('#gates')) return;
  const cv = $('#q-cv');
  const H0 = Math.log(0.5) / Math.log(0.9); // α = 0.9: half-life ≈ 6.58 tokens
  const KDA0 = Array.from({ length: 8 }, (_, r) => 2 ** r); // half-lives 1, 2, 4 … 128 tokens
  let mode = 'gdn', hl = Array(8).fill(H0), row = 0, drag = false;
  const alpha = h => Math.pow(0.5, 1 / h);
  const L2MAX = 9; // the bars run from a half-life of 1/2 token to 512 tokens (log scale)
  let geo = null;
  function draw() {
    const W = Math.max(280, cv.parentElement.clientWidth), rowH = 26, top = 18, lab = 22, barW = Math.min(240, Math.floor(W * 0.42)), gap = 14;
    const sx = lab + barW + gap, sw = W - sx - 4, H = top + 8 * rowH + 4, ctx = setup(cv, W, H);
    geo = { lab, barW, top, rowH };
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.textAlign = 'left';
    ctx.fillText('half-life (drag)', lab, 12); ctx.fillText('left after 0 … 64 tokens', sx, 12);
    for (let r = 0; r < 8; r++) {
      const y = top + r * rowH, a = alpha(hl[r]), x = lab + barW * clamp((Math.log2(hl[r]) + 1) / L2MAX, 0, 1);
      ctx.fillStyle = r === row ? FG : MUTED; ctx.textAlign = 'right'; ctx.fillText(r + 1, lab - 6, y + rowH / 2 + 4);
      ctx.fillStyle = 'rgba(34,39,42,0.07)'; ctx.fillRect(lab, y + 6, barW, rowH - 12);
      ctx.fillStyle = r === row ? RED : 'rgba(204,42,65,0.55)'; ctx.fillRect(lab, y + 6, x - lab, rowH - 12);
      ctx.textAlign = 'left';
      // the label goes right of the bar's end, else inside it; on a narrow bar the α part is dropped so the half-life always shows
      const h = hl[r] < 10 ? hl[r].toFixed(1) : String(Math.round(hl[r]));
      for (const txt of [`${h} · α ${a.toFixed(3)}`, h]) {
        const tw = ctx.measureText(txt).width, right = x + 6 + tw < lab + barW, left = x - tw - 6 >= lab;
        if (right || left || txt === h) { ctx.fillStyle = right ? FG : '#fff'; ctx.fillText(txt, right ? x + 6 : Math.max(lab + 2, x - tw - 6), y + rowH / 2 + 4); break; }
      }
      const cw = sw / 65;
      for (let n = 0; n <= 64; n++) { ctx.fillStyle = LAUI.RA(0.04 + 0.86 * Math.pow(a, n)); ctx.fillRect(sx + n * cw, y + 4, Math.max(1, cw - 0.3), rowH - 8); }
    }
    ctx.strokeStyle = FG; ctx.lineWidth = 1; ctx.strokeRect(sx + 0.5, top + 3.5, sw - 1, 8 * rowH - 6);
  }
  function stats() {
    $$('#q-mode .chip').forEach(b => b.classList.toggle('on', b.dataset.m === mode));
    const a = hl.map(alpha);
    $('#q-stats').innerHTML = mode === 'gdn'
      ? `one gate for the whole head: α = <b class="red">${a[0].toFixed(3)}</b>, half-life ${hl[0].toFixed(1)} tokens; after 64 tokens ${(100 * Math.pow(a[0], 64)).toFixed(1)}% of a note is left`
      : `8 gates, half-lives from <b class="red">${Math.min(...hl).toFixed(1)}</b> to <b class="red">${Math.round(Math.max(...hl))}</b> tokens; after 64 tokens, the rows keep between ${(100 * Math.min(...a.map(x => Math.pow(x, 64)))).toFixed(1)}% and ${(100 * Math.max(...a.map(x => Math.pow(x, 64)))).toFixed(1)}%`;
  }
  const upTex = mathUpdater('gates', () => {
    const a = hl.map(alpha);
    tex($('#q-tex'), mode === 'gdn'
      ? `\\text{Gated DeltaNet:}\\;\\; S_t = (I - \\beta_t k_t^{\\top} k_t)\\, \\alpha_t S_{t-1} + \\beta_t k_t^{\\top} v_t, \\qquad \\alpha_t = ${num(a[0], 3)}`
      : `\\text{KDA:}\\;\\; S_t = (I - \\beta_t k_t^{\\top} k_t)\\, \\mathrm{Diag}(\\alpha_t)\\, S_{t-1} + \\beta_t k_t^{\\top} v_t, \\qquad \\alpha_t = ${LAUI.vtex(a, 3)}`);
    tex($('#q-tex2'), `\\text{row } ${row + 1}: \\quad \\alpha^{n} = \\tfrac12 \\;\\Rightarrow\\; n = \\frac{\\log 0.5}{\\log \\alpha} = \\frac{\\log 0.5}{\\log ${num(a[row], 3)}} = ${num(hl[row], 1)} \\text{ tokens}`);
  });
  function paint() { draw(); stats(); upTex(); }
  function setRow(r, h) { h = clamp(h, 0.5, 2 ** (L2MAX - 1)); if (mode === 'gdn') hl = hl.map(() => h); else hl[r] = h; }
  const at = e => { const [x, y] = evtPos(cv, e); return [clamp(Math.floor((y - geo.top) / geo.rowH), 0, 7), Math.pow(2, clamp((x - geo.lab) / geo.barW, 0, 1) * L2MAX - 1)]; };
  cv.addEventListener('pointerdown', e => { const [r, h] = at(e); row = r; setRow(r, h); drag = true; cv.setPointerCapture(e.pointerId); paint(); });
  cv.addEventListener('pointermove', e => { if (!drag) return; const [, h] = at(e); setRow(row, h); paint(); });
  const end = () => { drag = false; }; cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  cv.addEventListener('keydown', e => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); row = clamp(row + (e.key === 'ArrowDown' ? 1 : -1), 0, 7); paint(); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setRow(row, hl[row] * (e.key === 'ArrowRight' ? 1.25 : 0.8)); paint(); }
  });
  $('#q-mode').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; mode = b.dataset.m; hl = mode === 'gdn' ? Array(8).fill(H0) : KDA0.slice(); paint(); });
  $('#q-reset').onclick = () => { hl = mode === 'gdn' ? Array(8).fill(H0) : KDA0.slice(); row = 0; paint(); };
  PYHOOKS.gates = {
    inject: () => ({ alphas: hl.map(alpha), mode }),
    apply: ex => {
      if (ex.mode === 'gdn' || ex.mode === 'kda') mode = ex.mode;
      if (Array.isArray(ex.alphas) && ex.alphas.length === 8) hl = ex.alphas.map(a => clamp(Math.log(0.5) / Math.log(clamp(+a, 0.01, 0.9999)), 0.5, 256));
      if (mode === 'gdn') hl = hl.map(() => hl[0]);
      paint(); return mode === 'gdn' ? 'one gate' : '8 gates';
    },
  };
  LAUI.resize.push(draw);
  paint();
})();

// ---------- Demo 5: recall as the notes pile up (measured in the page, a few streams per frame) ----------
(() => {
  if (!$('#fill')) return;
  const cv = $('#f-cv'), T = 48, RUNS = 200;
  const ids = ['plain', 'gate', 'delta', 'gdelta', 'cache'];
  const STY = {
    plain: { c: MUTED, w: 2, d: [5, 4], n: 'plain sum' }, gate: { c: TEAL, w: 2, d: [5, 4], n: 'gate' }, delta: { c: TEAL, w: 2.5, d: [], n: 'delta rule' },
    gdelta: { c: RED, w: 2.5, d: [], n: 'gate + delta' }, cache: { c: FG, w: 1.5, d: [1.5, 3], n: 'the whole list (attention)' },
  };
  $('#f-legend').innerHTML = ids.map(r => `<span><svg width="26" height="10" aria-hidden="true"><line x1="1" y1="5" x2="25" y2="5" stroke="${STY[r].c}" stroke-width="${STY[r].w}" stroke-dasharray="${STY[r].d.join(' ')}"/></svg> ${STY[r].n}</span>`).join('');
  let nk = 8, alpha = 0.9, gen = 0;
  const sums = {}, done = {}; // per job key: sums of recall, and how many streams are measured
  const keyOf = (r) => (r === 'gate' || r === 'gdelta') ? `${r}|${nk}|${alpha}` : `${r}|${nk}`;
  function step() {
    const my = gen, todo = ids.filter(r => (done[keyOf(r)] || 0) < RUNS);
    if (!todo.length) return;
    const t0 = performance.now();
    while (performance.now() - t0 < 12) {
      const left = todo.filter(r => (done[keyOf(r)] || 0) < RUNS);
      if (!left.length) break;
      const from = Math.min(...left.map(r => done[keyOf(r)] || 0));
      const rs = left.filter(r => (done[keyOf(r)] || 0) === from);
      const C = LA.curves(rs, alpha, nk, T, 1, from);
      for (const r of rs) { const k = keyOf(r); if (!sums[k]) sums[k] = new Float64Array(T); for (let t = 0; t < T; t++) sums[k][t] += C[r][t]; done[k] = from + 1; }
    }
    paint();
    if (my === gen) setTimeout(step, 0);
  }
  const avg = r => { const k = keyOf(r), n = done[k] || 0; return n ? Array.from(sums[k], v => v / n) : null; };
  function draw() {
    const W = Math.max(280, cv.parentElement.clientWidth), H = 260, P = { l: 40, r: 12, t: 10, b: 28 }, ctx = setup(cv, W, H);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    const xs = t => P.l + (t - 1) / (T - 1) * (W - P.l - P.r), ys = v => H - P.b - v * (H - P.t - P.b);
    ctx.font = '11px JetBrains Mono, monospace'; ctx.strokeStyle = 'rgba(34,39,42,0.12)'; ctx.lineWidth = 1; ctx.fillStyle = MUTED;
    for (const v of [0, 0.25, 0.5, 0.75, 1]) { ctx.beginPath(); ctx.moveTo(P.l, Math.round(ys(v)) + 0.5); ctx.lineTo(W - P.r, Math.round(ys(v)) + 0.5); ctx.stroke(); ctx.textAlign = 'right'; ctx.fillText(Math.round(v * 100) + '%', P.l - 5, ys(v) + 4); }
    ctx.textAlign = 'center'; for (const t of [1, 8, 16, 24, 32, 40, 48]) ctx.fillText(t, xs(t), H - P.b + 14);
    ctx.fillText('notes written', (P.l + W - P.r) / 2, H - 2);
    for (const r of ['plain', 'gate', 'gdelta', 'delta', 'cache']) {
      const a = avg(r); if (!a) continue; const s = STY[r];
      ctx.strokeStyle = s.c; ctx.lineWidth = s.w; ctx.setLineDash(s.d); ctx.beginPath();
      a.forEach((v, t) => (t ? ctx.lineTo(xs(t + 1), ys(v)) : ctx.moveTo(xs(1), ys(v)))); ctx.stroke(); ctx.setLineDash([]);
    }
  }
  function paint() {
    draw(); upTex();
    $$('#f-nk .chip').forEach(b => b.classList.toggle('on', +b.dataset.k === nk));
    const n = Math.min(...ids.map(r => done[keyOf(r)] || 0));
    $('#f-stats').innerHTML = `after 48 notes, ${nk} keys${n < RUNS ? ` <span class="small">(measuring: ${n} of ${RUNS} streams)</span>` : ` <span class="small">(${RUNS} streams)</span>`}: ` +
      ids.map(r => { const a = avg(r); return `${STY[r].n} <b${r === 'gdelta' ? ' class="red"' : ''}>${a ? (100 * a[T - 1]).toFixed(1) + '%' : '…'}</b>`; }).join(' · ');
  }
  function restart() { gen++; paint(); setTimeout(step, 0); }
  $('#f-nk').addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) { nk = +b.dataset.k; restart(); } });
  let at; $('#f-alpha').addEventListener('input', e => { alpha = +e.target.value; $('#fill .sl output').textContent = alpha.toFixed(2); clearTimeout(at); at = setTimeout(restart, 150); });
  const upTex = mathUpdater('fill', () => {
    tex($('#f-tex'), `\\text{recall}_t = \\frac{1}{|\\mathcal K_t|} \\sum_{e \\in \\mathcal K_t} \\big[\\, \\arg\\max_{c}\\, (k_e S_t)_c = c_e \\,\\big] \\qquad (${nk} \\text{ keys, averaged over } ${RUNS} \\text{ streams})`);
  });
  PYHOOKS.fill = {
    inject: () => {
      const js = {}; const map = { plain: 'plain', gate: 'gate', delta: 'delta', gdelta: 'gate + delta' };
      for (const r of Object.keys(map)) { const a = avg(r); js[map[r]] = a ? a[T - 1] : NaN; }
      return { keys: nk > LA.NK ? LA.KEYS_BIG : LA.KEYS, streams: Array.from({ length: RUNS }, (_, s) => LA.stream(s, nk, T)), alpha, js_final: js };
    },
  };
  LAUI.resize.push(draw);
  paint();
  // start measuring once the page has settled
  const go = () => setTimeout(step, 300);
  if (document.readyState === 'complete') go(); else window.addEventListener('load', go);
})();

// ---------- Demo 6: the cache meter, hybrid ----------
(() => {
  if (!$('#meter')) return;
  let mi = 0, l2 = 18; // log2 of the token count: 262,144
  const M = () => LA.MODELS[mi];
  $('#m-models').innerHTML = LA.MODELS.map((m, i) => `<button class="chip" data-i="${i}">${m.label}</button>`).join('');
  const tokens = () => Math.round(Math.pow(2, l2));
  function paint() {
    const m = M(), n = tokens(), kept = Math.min(n, m.ctx), over = n > m.ctx;
    $$('#m-models .chip').forEach(b => b.classList.toggle('on', +b.dataset.i === mi));
    $('#m-tok').value = l2; $('#meter .sl output').textContent = nfmt(n);
    const max = LA.allFull(m) * Math.pow(2, 20); // the scale: the all-full cache at a million tokens
    const bar = (cls, v, lab) => { const w = Math.max(0.3, 100 * v / max); return `<div class="la-bar ${cls}${w > 55 ? ' big' : ''}" style="width:${w}%"><span>${lab}</span></div>`; };
    const all = LA.allFull(m) * kept, hyb = LA.perTok(m) * kept, fx = LA.fixed(m);
    $('#m-bars').innerHTML = (m.full < m.layers ? bar('w', all, `if all ${m.layers} layers kept a cache: ${LAUI.bin(all)}`) : '') +
      bar('c', hyb, `${m.full < m.layers ? `the hybrid's cache (${m.full} of ${m.layers} layers)` : `cache, all ${m.layers} layers`}: ${LAUI.bin(hyb)}`) +
      (fx ? bar('s', fx, `fixed memory of the linear layers: ${LAUI.bin(fx)}`) : '');
    $('#m-detail').innerHTML = `${m.label}: ${m.note}. ${LAUI.bin(LA.perTok(m))} per token${m.full < m.layers ? `, against ${LAUI.bin(LA.allFull(m))} with a cache in every layer: <b class="red">${Math.round(100 * (1 - LA.perTok(m) / LA.allFull(m)))}% less</b>` : ''}.` +
      (over ? ` <b>Its longest context is ${nfmt(m.ctx)} tokens</b>, so the bars stop there.` : '');
    upTex();
  }
  const upTex = mathUpdater('meter', () => {
    const m = M(), n = Math.min(tokens(), m.ctx);
    tex($('#m-tex'), `\\text{cache} = \\underbrace{${m.full}}_{\\text{full layers}} \\times \\underbrace{${m.kv}}_{\\text{numbers per token}} \\times 2 \\text{ bytes} \\times ${nfmt(n).replace(/,/g, '{,}')} = ${LAUI.bin(LA.perTok(m) * n).replace(' ', '\\text{ ')}}`);
    tex($('#m-tex2'), m.state ? `\\text{fixed} = (\\underbrace{${m.layers - m.full} \\times ${m.state / (m.layers - m.full) / 16384} \\times 128 \\times 128}_{\\text{one grid per head}} + \\underbrace{${nfmt(m.conv).replace(/,/g, '{,}')}}_{\\text{convolutions}}) \\times 2 \\text{ bytes} = ${LAUI.bin(LA.fixed(m)).replace(' ', '\\text{ ')}}` : `\\text{no linear layers: no fixed memory}`);
  });
  $('#m-models').addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) { mi = +b.dataset.i; paint(); } });
  $('#m-tok').addEventListener('input', e => { l2 = +e.target.value; paint(); });
  $$('#meter [data-t]').forEach(b => { b.onclick = () => { l2 = Math.log2(+b.dataset.t); paint(); }; });
  $('#m-reset').onclick = () => { mi = 0; l2 = 18; paint(); };
  // the table: every model at its longest context
  $('#m-table').innerHTML = `<table class="la-t"><tr><th>model</th><th>layers with a cache</th><th>cache per token</th><th>if every layer had one</th><th>longest context</th><th>cache there</th><th>fixed memory</th></tr>` +
    LA.MODELS.map(m => `<tr><td>${m.label}</td><td>${m.full} of ${m.layers}</td><td>${LAUI.bin(LA.perTok(m))}</td><td>${LAUI.bin(LA.allFull(m))}</td><td>${nfmt(m.ctx)}</td><td><b>${LAUI.bin(LA.perTok(m) * m.ctx)}</b></td><td>${m.state ? LAUI.bin(LA.fixed(m)) : 'none'}</td></tr>`).join('') + '</table>';
  PYHOOKS.meter = {
    inject: () => ({ models: LA.MODELS.map(m => ({ label: m.label, layers: m.layers, full: m.full, kv: m.kv, state: m.state, conv: m.conv, ctx: m.ctx })), tokens: tokens() }),
    apply: ex => { if (ex.tokens) { l2 = clamp(Math.log2(+ex.tokens), 10, 20); paint(); return nfmt(tokens()) + ' tokens'; } },
  };
  paint();
})();

LAUI.mathAll();
