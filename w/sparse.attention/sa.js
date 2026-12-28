// Reading only what matters: every demo on the page.
// Uses the globals from /lib/ia/figure.js ($, setup, tex, mathUpdater, PYHOOKS, ...), SA.TOY (toy.js), SA.forward
// (frogk.js) and TG (the tiny GPT's own files, loaded from ../tiny.gpt/ unchanged).

// Python run before Demo 4's drawer: decode the tiny GPT's 16-bit safetensors (handed over as base64) into W
const FROG_PRELUDE = `
import base64 as _b64, json as _json, numpy as _np
_raw = _b64.b64decode(b64)
_n = int.from_bytes(_raw[:8], "little")
W = {}
for _name, _e in _json.loads(_raw[8:8 + _n].decode("utf-8")).items():
    if _name == "__metadata__": continue
    _a, _b = _e["data_offsets"]
    W[_name] = _np.frombuffer(_raw[8 + _n + _a:8 + _n + _b], dtype="<f2").astype(_np.float32).reshape(_e["shape"])
del b64
`;

const SAP = (() => {
  const T = SA.TOY;
  const sqrtA = (v, mx) => Math.sqrt(Math.max(0, v) / (mx || 1)); // square-root shading, so small weights still show
  // max over the tokens that land in each pixel column, so a 1,024-token strip stays honest at any width
  function bins(vals, cols) {
    const out = new Float64Array(cols).fill(-Infinity), n = vals.length;
    for (let j = 0; j < n; j++) { const c = Math.min(cols - 1, Math.floor(j * cols / n)); if (vals[j] > out[c]) out[c] = vals[j]; }
    return out;
  }
  // one lane of the strip: a bar per pixel column, as tall as the largest value in it (square root of value / mx)
  function lane(ctx, x0, y0, w, h, vals, rgb, mx, bg) {
    const cols = Math.max(1, Math.floor(w)), b = bins(vals, cols), cw = w / cols;
    ctx.fillStyle = bg || '#fff'; ctx.fillRect(x0, y0, w, h);
    ctx.fillStyle = `rgba(${rgb},0.8)`;
    for (let c = 0; c < cols; c++) {
      const a = sqrtA(b[c], mx);
      if (a <= 0.01) continue;
      const bh = Math.max(1, a * h);
      ctx.fillRect(x0 + c * cw, y0 + h - bh, Math.max(1, cw), bh);
    }
  }
  // ticks under the strip: one per column that holds a kept key
  function ticks(ctx, x0, y0, w, h, set, color) {
    const cols = Math.max(1, Math.floor(w)), cw = w / cols, on = new Uint8Array(cols);
    for (const j of set) on[Math.min(cols - 1, Math.floor(j * cols / T.N))] = 1;
    ctx.fillStyle = color;
    for (let c = 0; c < cols; c++) if (on[c]) ctx.fillRect(x0 + c * cw, y0, Math.max(1.4, cw), h);
  }
  const xOf = (j, x0, w) => x0 + (j + 0.5) * w / T.N;
  function needleMark(ctx, x0, y0, w, label) {
    const x = xOf(T.NEEDLE_AT, x0, w);
    ctx.fillStyle = FG; ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x - 4, y0 - 6); ctx.lineTo(x + 4, y0 - 6); ctx.closePath(); ctx.fill();
    if (label) { ctx.font = '11px JetBrains Mono, monospace'; ctx.textAlign = 'left'; ctx.fillText(label, x + 7, y0 - 1); }
  }
  const pctS = v => (v * 100).toFixed(v < 0.1 ? 1 : 0) + '%';
  const tokName = j => T.NB.toks[j] === '.' ? '. (end)' : T.NB.toks[j];
  // the numbers Python needs, rounded exactly as the page uses them
  const pyToy = qk => ({ q: T.QUERIES[qk].q, K: T.K, V: T.V, tokens: T.NB.toks, needle: T.NEEDLE_AT });
  return { T, lane, ticks, needleMark, pctS, tokName, sqrtA, xOf, pyToy };
})();

// ---------- the overview picture's caption numbers are static; Demo 1: how much of a row survives top-k ----------
(() => {
  const root = $('#topk');
  if (!root) return;
  const T = SAP.T, cv = $('#tk-cv'), sv = $('#tk-strip');
  const K0 = 32, Q0 = 'needle';
  let qk = Q0, k = K0, R = null, order = null, cum = null, drag = false, hover = -1;
  function compute() {
    R = T.head(T.QUERIES[qk].q);
    order = T.topk(R.s, T.N);
    cum = []; let c = 0; for (const j of order) { c += R.a[j]; cum.push(c); }
  }
  const LOGN = Math.log2(T.N);
  let geo = null;
  function curve() {
    const W = Math.max(260, cv.parentElement.clientWidth), H = 190, P = { l: 44, r: 12, t: 12, b: 28 };
    const ctx = setup(cv, W, H);
    const xs = kk => P.l + Math.log2(kk) / LOGN * (W - P.l - P.r), ys = v => H - P.b - v * (H - P.t - P.b);
    geo = { xs, P, W };
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    ctx.font = '11px JetBrains Mono, monospace'; ctx.strokeStyle = 'rgba(34,39,42,0.12)'; ctx.lineWidth = 1; ctx.fillStyle = MUTED;
    for (const v of [0, 0.5, 1]) { ctx.beginPath(); ctx.moveTo(P.l, ys(v) + 0.5); ctx.lineTo(W - P.r, ys(v) + 0.5); ctx.stroke(); ctx.textAlign = 'right'; ctx.fillText((v * 100) + '%', P.l - 5, ys(v) + 4); }
    ctx.textAlign = 'center';
    for (const v of [1, 4, 16, 64, 256, 1024]) { ctx.textAlign = v === T.N ? 'right' : 'center'; ctx.fillText(nfmt(v), xs(v) + (v === T.N ? 4 : 0), H - 10); } // the last label ends at the edge instead of running past it
    // the other two questions, faint, for comparison
    for (const other of Object.keys(T.QUERIES)) {
      if (other === qk) continue;
      const r = T.head(T.QUERIES[other].q), o = T.topk(r.s, T.N); let c = 0;
      ctx.strokeStyle = 'rgba(34,39,42,0.18)'; ctx.lineWidth = 1.2; ctx.beginPath();
      o.forEach((j, i) => { c += r.a[j]; const X = xs(i + 1), Y = ys(c); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.stroke();
    }
    ctx.strokeStyle = RED; ctx.lineWidth = 2.2; ctx.beginPath();
    cum.forEach((v, i) => { const X = xs(i + 1), Y = ys(v); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.stroke();
    // the k handle
    const X = xs(k), Y = ys(cum[k - 1]);
    ctx.strokeStyle = FG; ctx.setLineDash([4, 3]); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(X + 0.5, P.t); ctx.lineTo(X + 0.5, H - P.b); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(204,42,65,0.08)'; ctx.fillRect(P.l, Y, X - P.l, H - P.b - Y);
    ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(X, Y, 6.5, 0, 7); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(X, Y, 3, 0, 7); ctx.stroke();
    ctx.fillStyle = MUTED; ctx.textAlign = 'left'; ctx.fillText('keys kept, k (largest weights first)', P.l + 4, P.t + 10);
  }
  function strip() {
    const W = Math.max(260, sv.parentElement.clientWidth), H = 66, x0 = 2, w = W - 4;
    const ctx = setup(sv, W, H);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    const mx = Math.max(...R.a);
    SAP.lane(ctx, x0, 14, w, 26, R.a, '204,42,65', mx, '#fbfaf9');
    SAP.ticks(ctx, x0, 44, w, 8, order.slice(0, k), FG);
    if (qk === 'needle') SAP.needleMark(ctx, x0, 12, w, 'tai toad');
    if (hover >= 0) { const x = SAP.xOf(hover, x0, w); ctx.strokeStyle = FG; ctx.lineWidth = 1; ctx.strokeRect(x - 2, 13, 4, 28); }
    ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.textAlign = 'left'; ctx.fillText('position 0', x0, H - 2); ctx.textAlign = 'right'; ctx.fillText('1,023: the newest token', x0 + w, H - 2);
  }
  function stats() {
    const m = cum[k - 1], found = order.slice(0, k).includes(T.NEEDLE_AT);
    $('#tk-out').innerHTML = `keep <b>${nfmt(k)}</b> of ${nfmt(T.N)} keys (${SAP.pctS(k / T.N)}) · they hold <b class="red">${SAP.pctS(m)}</b> of the attention` +
      (qk === 'needle' ? ` · the needle: ${found ? '<b class="teal">kept ✓</b>' : '<b class="red">dropped ✗</b>'}` : '') +
      `<br><span class="small">the kept weights are scaled up by ${(1 / m).toFixed(2)}× to add up to 100% again</span>`;
    $('#tk-hover').innerHTML = hover >= 0 ? `position ${hover}: <b>${esc(SAP.tokName(hover))}</b> · weight ${(R.a[hover] * 100).toFixed(2)}% · rank ${order.indexOf(hover) + 1} of ${nfmt(T.N)} ${order.indexOf(hover) < k ? '(kept)' : '(dropped)'}` : 'Hover or tap the strip to read one key.';
  }
  function paint() { curve(); strip(); stats(); upTex(); }
  const setK = v => { v = clamp(Math.round(v), 1, T.N); if (v !== k) { k = v; paint(); } };
  const kAt = e => { const [x] = evtPos(cv, e); return Math.pow(2, clamp((x - geo.P.l) / (geo.W - geo.P.l - geo.P.r), 0, 1) * LOGN); };
  cv.addEventListener('pointerdown', e => { drag = true; cv.setPointerCapture(e.pointerId); setK(kAt(e)); });
  cv.addEventListener('pointermove', e => { if (drag) setK(kAt(e)); });
  cv.addEventListener('pointerup', () => { drag = false; }); cv.addEventListener('pointercancel', () => { drag = false; });
  cv.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (d) { e.preventDefault(); setK(e.shiftKey ? k * Math.pow(2, d) : k + d); } });
  const stripPick = e => { const [x] = evtPos(sv, e); hover = clamp(Math.floor((x - 2) / (sv._w - 4) * T.N), 0, T.N - 1); strip(); stats(); };
  sv.addEventListener('pointermove', stripPick); sv.addEventListener('pointerdown', stripPick);
  sv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { hover = -1; strip(); stats(); } });
  $$('#tk-q .chip').forEach(b => b.onclick = () => { qk = b.dataset.q; $$('#tk-q .chip').forEach(x => x.classList.toggle('on', x === b)); compute(); paint(); });
  $('#tk-reset').onclick = () => { qk = Q0; k = K0; hover = -1; $$('#tk-q .chip').forEach(x => x.classList.toggle('on', x.dataset.q === Q0)); compute(); paint(); };
  const upTex = mathUpdater('topk', () => {
    const m = cum[k - 1];
    tex($('#tk-tex'), `S_i = \\text{the } k \\text{ positions } j \\le i \\text{ with the largest } s_{ij} \\qquad a'_{ij} = \\frac{e^{s_{ij}}}{\\sum_{j' \\in S_i} e^{s_{ij'}}} \\;\\;(j \\in S_i) \\qquad y'_i = \\sum_{j \\in S_i} a'_{ij}\\, v_j`);
    tex($('#tk-tex2'), `\\text{kept} = \\sum_{j \\in S_i} a_{ij} = ${m.toFixed(4)} \\qquad a'_{ij} = \\frac{a_{ij}}{${m.toFixed(4)}} \\qquad k = ${k},\\; T = ${T.N}`);
  });
  PYHOOKS.topk = {
    inject: () => ({ ...SAP.pyToy(qk), k }),
    apply: ex => { if (ex && ex.k) { setK(+ex.k); return `k set to ${k}`; } },
  };
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { curve(); strip(); }, 100); });
  compute(); paint();
})();

// ---------- Demo 2 (signature): the needle, the indexer's guess, and the cost meter ----------
(() => {
  const root = $('#needle');
  if (!root) return;
  const T = SAP.T, cv = $('#nd-cv'), ksl = $('#nd-k');
  const D0 = { heads: 4, bits: 4, k: 64 };
  let { heads, bits, k } = D0, zoom = T.NEEDLE_AT, I = null, picks = null, best = null;
  const R = T.head(T.QUERIES.needle.q), mxA = Math.max(...R.a);
  const BITS = { 0: 'exact', 8: '8-bit', 4: '4-bit', 2: '2-bit' };
  const zn = () => (root.clientWidth < 560 ? 20 : 40); // tokens in the zoom row
  function compute() {
    I = T.indexer(T.QUERIES.needle.q, heads, bits);
    picks = T.topk(I, k); best = T.topk(R.s, k);
  }
  function draw() {
    const W = Math.max(260, cv.parentElement.clientWidth), H = 132, x0 = 2, w = W - 4;
    const ctx = setup(cv, W, H);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.textAlign = 'left';
    ctx.fillText('the real head: true attention', x0, 11);
    SAP.lane(ctx, x0, 16, w, 24, R.a, '204,42,65', mxA, '#fbfaf9');
    ctx.fillStyle = MUTED; ctx.fillText(`the indexer's guess: ${heads} head${heads > 1 ? 's' : ''}, ${BITS[bits]} numbers`, x0, 56);
    // the guess, drawn from its median up (only the order of the scores matters to the head)
    const srt = Float64Array.from(I).sort(), med = srt[T.N >> 1], top = srt[T.N - 1] - med || 1;
    SAP.lane(ctx, x0, 61, w, 24, Array.from(I, v => Math.pow(Math.max(0, (v - med) / top), 2)), '34,39,42', 1, '#fbfaf9'); // lane takes a square root: bars are linear above the median
    ctx.fillStyle = MUTED; ctx.fillText(`read by the head: the top ${k} guesses`, x0, 101);
    SAP.ticks(ctx, x0, 106, w, 12, picks, RED);
    // the zoom window
    const zl = clamp(zoom - (zn() >> 1), 0, T.N - zn()), zx = SAP.xOf(zl, x0, w) - w / T.N / 2, zw = zn() * w / T.N;
    ctx.strokeStyle = FG; ctx.lineWidth = 1; ctx.setLineDash([3, 2]); ctx.strokeRect(zx, 15, Math.max(3, zw), 104); ctx.setLineDash([]);
    ctx.fillStyle = MUTED; ctx.textAlign = 'right'; ctx.fillText('position 1,023: the newest token', x0 + w, H - 1);
  }
  function zoomRow() {
    const zl = clamp(zoom - (zn() >> 1), 0, T.N - zn()), set = new Set(picks), mxI = Math.max(...I);
    let h = '';
    for (let j = zl; j < zl + zn(); j++) {
      const t = T.NB.toks[j], a = SAP.sqrtA(R.a[j], mxA), ib = Math.max(0, I[j]) / mxI;
      h += `<span class="nd-t${set.has(j) ? ' kept' : ''}${j === T.NEEDLE_AT ? ' needle' : ''}" title="position ${j}: ${esc(SAP.tokName(j))} · weight ${(R.a[j] * 100).toFixed(2)}% · index score ${I[j].toFixed(2)}${set.has(j) ? ' · read' : ''}">` +
        `<span class="ch" style="background:rgba(204,42,65,${(0.04 + 0.86 * a).toFixed(3)})">${esc(t)}</span><span class="ib"><span style="height:${(100 * ib).toFixed(0)}%"></span></span></span>`;
    }
    $('#nd-zoom').innerHTML = h; $('#nd-zoom').style.gridTemplateColumns = `repeat(${zn()}, minmax(0, 1fr))`;
    $('#nd-zlab').textContent = `zoom: positions ${zl} to ${zl + zn() - 1}${zl <= T.NEEDLE_AT && T.NEEDLE_AT < zl + zn() ? ', around the needle' : ''}`;
  }
  function stats() {
    const got = T.massOf(R.a, picks), top = T.massOf(R.a, best), sp = new Set(picks);
    const overlap = best.filter(j => sp.has(j)).length, found = sp.has(T.NEEDLE_AT);
    ksl.value = Math.log2(k); ksl.nextElementSibling.textContent = nfmt(k);
    $('#nd-out').innerHTML = `the needle (🐸 tai toad, position ${T.NEEDLE_AT}): ${found ? '<b class="teal">found ✓</b>' : '<b class="red">missed ✗</b>'} · attention kept <b class="red">${SAP.pctS(got)}</b> (the best possible ${k} keys: ${SAP.pctS(top)}) · ${overlap} of the true top ${k} picked`;
  }
  // ---- the cost meter: one layer shaped like DeepSeek-V3.2 (config.json), multiply-adds per new token
  const V32 = { heads: 128, qk: 512 + 64, v: 512, ih: 64, id: 128, k: 2048, ctx: 131072 };
  const perKey = V32.heads * (V32.qk + V32.v), idxKey = V32.ih * V32.id;
  let Tc = 131072;
  const msl = $('#nd-ctx');
  function meter() {
    const dense = Tc * perKey, idx = Tc * idxKey, att = Math.min(Tc, V32.k) * perKey, sparse = idx + att;
    const S = Math.max(dense, sparse) * 1.04;
    msl.value = Math.log2(Tc); msl.nextElementSibling.textContent = fmtCount(Tc);
    $('#nd-dense').style.width = (100 * dense / S) + '%';
    $('#nd-idx').style.width = (100 * idx / S) + '%';
    $('#nd-att').style.width = (100 * att / S) + '%';
    $('#nd-dlab').textContent = `dense: ${fmtCount(dense)}`;
    $('#nd-slab').textContent = `sparse: ${fmtCount(sparse)}`;
    $('#nd-dense').classList.toggle('small', dense / S < 0.4);
    const past = Tc > V32.ctx;
    $('#nd-cost').innerHTML = `<b>${nfmt(Tc)}</b> tokens of context${past ? ' <span class="small">(past V3.2\'s 128K: what if it kept going?)</span>' : ''}<br>` +
      (Tc <= V32.k ? `Shorter than k = 2,048: the head reads every key anyway, and the indexer is pure extra work (${pctS2(sparse / dense)} of dense).`
        : sparse >= dense ? `Just past 2,048, the indexer still costs more than the keys it saves: sparse is ${pctS2(sparse / dense)} of dense.`
        : `sparse is <b class="red">${(dense / sparse).toFixed(1)}× less</b> arithmetic than dense · the indexer is <b>${Math.round(100 * idx / sparse)}%</b> of what's left`);
    upTex();
  }
  const pctS2 = v => Math.round(v * 100) + '%';
  msl.addEventListener('input', () => { Tc = Math.round(Math.pow(2, +msl.value)); meter(); });
  function paint() { draw(); zoomRow(); stats(); upTex(); }
  function recompute() { compute(); paint(); }
  $$('#nd-heads .chip').forEach(b => b.onclick = () => { heads = +b.dataset.h; $$('#nd-heads .chip').forEach(x => x.classList.toggle('on', x === b)); recompute(); });
  $$('#nd-bits .chip').forEach(b => b.onclick = () => { bits = +b.dataset.b; $$('#nd-bits .chip').forEach(x => x.classList.toggle('on', x === b)); recompute(); });
  ksl.addEventListener('input', () => { k = Math.round(Math.pow(2, +ksl.value)); picks = T.topk(I, k); best = T.topk(R.s, k); paint(); });
  const zoomAt = e => { const [x] = evtPos(cv, e); zoom = clamp(Math.floor((x - 2) / (cv._w - 4) * T.N), 0, T.N - 1); draw(); zoomRow(); };
  let zd = false;
  cv.addEventListener('pointerdown', e => { zd = true; cv.setPointerCapture(e.pointerId); zoomAt(e); });
  cv.addEventListener('pointermove', e => { if (zd) zoomAt(e); });
  cv.addEventListener('pointerup', () => { zd = false; }); cv.addEventListener('pointercancel', () => { zd = false; });
  cv.addEventListener('keydown', e => { const d = { ArrowRight: 8, ArrowLeft: -8 }[e.key]; if (d) { e.preventDefault(); zoom = clamp(zoom + d * (e.shiftKey ? 8 : 1), 0, T.N - 1); draw(); zoomRow(); } });
  const setChips = () => {
    $$('#nd-heads .chip').forEach(x => x.classList.toggle('on', +x.dataset.h === heads));
    $$('#nd-bits .chip').forEach(x => x.classList.toggle('on', +x.dataset.b === bits));
  };
  $('#nd-reset').onclick = () => { ({ heads, bits, k } = D0); zoom = T.NEEDLE_AT; Tc = 131072; setChips(); compute(); paint(); meter(); };
  const upTex = mathUpdater('needle', () => {
    tex($('#nd-tex'), `I_{ij} = \\sum_{h=1}^{${heads}} w_{ih}\\, \\mathrm{ReLU}\\big(q^{I}_{ih} \\cdot k^{I}_{jh}\\big) \\qquad S_i = \\text{the } ${k} \\text{ positions with the largest } I_{ij}`);
    const dense = Tc * perKey, idx = Tc * idxKey, att = Math.min(Tc, V32.k) * perKey;
    tex($('#nd-tex2'), `\\underbrace{T \\cdot 128 \\cdot (576 + 512)}_{\\text{dense}} = ${fmtCount(dense).replace(/([A-Z])$/, '\\text{ $1}')} \\qquad \\underbrace{T \\cdot 64 \\cdot 128}_{\\text{indexer}} + \\underbrace{\\min(T, 2048) \\cdot 128 \\cdot (576 + 512)}_{\\text{attention on } S_i} = ${fmtCount(idx + att).replace(/([A-Z])$/, '\\text{ $1}')}`);
  });
  PYHOOKS.needle = {
    inject: () => ({ ...SAP.pyToy('needle'), P: T.PROJ, heads, bits, k, js_kept: T.massOf(R.a, picks) }),
    apply: ex => {
      if (!ex) return;
      const msg = [];
      if (ex.heads && [1, 2, 4, 8].includes(+ex.heads)) { heads = +ex.heads; msg.push(`heads ${heads}`); }
      if (ex.bits != null && [0, 2, 4, 8].includes(+ex.bits)) { bits = +ex.bits; msg.push(`numbers ${BITS[bits]}`); }
      if (ex.k) { k = clamp(Math.round(+ex.k), 1, T.N); msg.push(`k ${k}`); }
      setChips(); recompute();
      return msg.length ? msg.join(', ') + ' sent to the demo' : 'heads must be 1, 2, 4 or 8';
    },
  };
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { draw(); zoomRow(); }, 100); });
  compute(); paint(); meter();
})();

// ---------- Demo 3: blocks instead of tokens (MoBA's mean key; HISA's two stages) ----------
(() => {
  const root = $('#blocks');
  if (!root) return;
  const T = SAP.T, cv = $('#bl-cv');
  const D0 = { B: 64, budget: 128, mode: 'moba' };
  let { B, budget, mode } = D0, P = null;
  const q = T.QUERIES.needle.q, R = T.head(q), mxA = Math.max(...R.a);
  function compute() {
    if (mode === 'moba') {
      const { bs, blocks, nb } = T.blockPick(q, R.s, B, budget);
      const set = blocks.flatMap(b => Array.from({ length: Math.min(B, T.N - b * B) }, (_, i) => b * B + i));
      P = { bs, blocks, nb, set };
    } else { // HISA: keep 4× the budget in whole blocks, then the top `budget` tokens inside them
      const { bs, blocks, nb } = T.blockPick(q, R.s, B, Math.max(budget * 4, B));
      const cand = blocks.flatMap(b => Array.from({ length: Math.min(B, T.N - b * B) }, (_, i) => b * B + i));
      const set = cand.sort((x, y) => R.s[y] - R.s[x]).slice(0, budget);
      P = { bs, blocks, nb, set, cand };
    }
  }
  function draw() {
    const W = Math.max(260, cv.parentElement.clientWidth), H = 118, x0 = 2, w = W - 4;
    const ctx = setup(cv, W, H);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    ctx.font = '11px JetBrains Mono, monospace'; ctx.textAlign = 'left';
    ctx.fillStyle = MUTED; ctx.fillText(`block scores: q · (mean key of ${B} tokens)`, x0, 11);
    // block score bars (shifted so the lowest is 0)
    const lo = Math.min(...P.bs), hi = Math.max(...P.bs), bw = w / P.nb, chosen = new Set(P.blocks);
    for (let b = 0; b < P.nb; b++) {
      const v = (P.bs[b] - lo) / (hi - lo || 1), bh = 4 + 26 * v;
      ctx.fillStyle = chosen.has(b) ? (mode === 'moba' ? RED : 'rgba(204,42,65,0.45)') : 'rgba(34,39,42,0.28)';
      ctx.fillRect(x0 + b * bw + (bw > 4 ? 0.5 : 0), 46 - bh, Math.max(1, bw - (bw > 4 ? 1 : 0)), bh);
    }
    ctx.fillStyle = MUTED; ctx.fillText('true attention, and what the head reads', x0, 62);
    SAP.lane(ctx, x0, 67, w, 24, R.a, '204,42,65', mxA, '#fbfaf9');
    for (const b of P.blocks) { ctx.strokeStyle = 'rgba(34,39,42,0.6)'; ctx.lineWidth = 1; ctx.strokeRect(x0 + b * bw + 0.5, 66.5, bw - 1, 26); }
    SAP.ticks(ctx, x0, 96, w, 10, P.set, RED);
    SAP.needleMark(ctx, x0, 66, w, '');
    ctx.fillStyle = MUTED; ctx.textAlign = 'right'; ctx.fillText('the newest token →', x0 + w, H - 1);
  }
  function stats() {
    const m = T.massOf(R.a, P.set), tok = T.massOf(R.a, T.topk(R.s, budget)), found = P.set.includes(T.NEEDLE_AT);
    const nb = P.blocks.length, nbAll = P.nb;
    $('#bl-out').innerHTML = (mode === 'moba'
      ? `reads <b>${nb}</b> of ${nbAll} blocks (${nfmt(P.set.length)} keys, its own block included)`
      : `keeps <b>${nb}</b> of ${nbAll} blocks (${nfmt(P.cand.length)} candidates), then reads the top <b>${nfmt(P.set.length)}</b> keys inside them`) +
      ` · the needle: ${found ? '<b class="teal">read ✓</b>' : '<b class="red">missed ✗</b>'} · attention kept <b class="red">${SAP.pctS(m)}</b>` +
      `<br><span class="small">best ${nfmt(budget)} single keys: ${SAP.pctS(tok)} · needle block's score: rank ${[...P.bs].map((v, b) => [v, b]).sort((a, c) => c[0] - a[0]).findIndex(([, b]) => b === Math.floor(T.NEEDLE_AT / B)) + 1} of ${nbAll}</span>`;
  }
  function paint() { compute(); draw(); stats(); upTex(); }
  const chips = (sel, key, set) => $$(sel + ' .chip').forEach(b => b.onclick = () => { set(b.dataset[key]); $$(sel + ' .chip').forEach(x => x.classList.toggle('on', x === b)); paint(); });
  chips('#bl-b', 'b', v => { B = +v; });
  chips('#bl-n', 'n', v => { budget = +v; });
  chips('#bl-mode', 'm', v => { mode = v; });
  const sync = () => {
    $$('#bl-b .chip').forEach(x => x.classList.toggle('on', +x.dataset.b === B));
    $$('#bl-n .chip').forEach(x => x.classList.toggle('on', +x.dataset.n === budget));
    $$('#bl-mode .chip').forEach(x => x.classList.toggle('on', x.dataset.m === mode));
  };
  $('#bl-reset').onclick = () => { ({ B, budget, mode } = D0); sync(); paint(); };
  const upTex = mathUpdater('blocks', () => {
    const nbk = Math.floor(T.NEEDLE_AT / B);
    tex($('#bl-tex'), `\\bar k_b = \\frac{1}{${B}} \\sum_{j \\in b} k_j \\qquad \\frac{q_i \\cdot \\bar k_b}{\\sqrt{d_k}} = \\frac{1}{${B}} \\sum_{j \\in b} s_{ij}`);
    tex($('#bl-tex2'), `\\text{needle: } s_{i,${T.NEEDLE_AT}} = ${R.s[T.NEEDLE_AT].toFixed(2)} \\qquad \\text{its block } (${nbk * B} \\ldots ${nbk * B + B - 1}): \\; ${P.bs[nbk].toFixed(2)} \\qquad \\text{best block: } ${Math.max(...P.bs).toFixed(2)}`);
  });
  PYHOOKS.blocks = {
    inject: () => ({ ...SAP.pyToy('needle'), B, budget }),
    apply: ex => { if (ex && ex.B && [16, 32, 64, 128].includes(+ex.B)) { B = +ex.B; sync(); paint(); return `block size set to ${B}`; } return 'B must be 16, 32, 64 or 128'; },
  };
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(draw, 100); });
  paint();
})();

// ---------- Demo 4: top-k on the real frog-namer, validation loss measured here ----------
(() => {
  const root = $('#frogs');
  if (!root || !window.TG || !TG.PRETRAINED_B64) return;
  const M = TG.loadModel(TG.st.fromB64(TG.PRETRAINED_B64)), P = M.params, cfg = M.cfg, vocab = M.vocab;
  const rows = TG.DATA.val.map(([t, n]) => TG.encodeRow(vocab, t, n, cfg.T));
  const D0 = { k: 4, pick: 'exact' };
  let { k, pick } = D0, name = 'slender bush frog';
  const PICKS = { exact: 'top-k (real scores)', rough: 'top-k (2-bit guess)', recent: 'last k (a window)' };
  const KS = [2, 4, 8];
  const res = {}; // key → {loss, mass:[l1, l2], cut}
  const key = (kk, p) => kk ? `${kk}:${p}` : 'full';
  const opts = (kk, p) => (kk ? { k: kk, pick: p, bits: 2 } : {});
  // measure one setting over the 999 validation names, in 40 ms slices so the page stays responsive.
  // One setting at a time: the one on screen goes first, then the rest in the order they were asked for.
  const waiting = new Map(); // id → {kk, p, done: [resolve…]}
  let busy = false, cur = null; // cur: the setting being measured now, so a second ask joins it instead of queueing it again
  function measure(kk, p) {
    const id = key(kk, p);
    if (res[id]) return Promise.resolve(res[id]);
    if (cur && cur.id === id) return new Promise(r => cur.done.push(r));
    return new Promise(r => {
      if (!waiting.has(id)) waiting.set(id, { kk, p, done: [] });
      waiting.get(id).done.push(r);
      work();
    });
  }
  function work() {
    if (busy || !waiting.size) return;
    const id = waiting.has('full') ? 'full' : waiting.has(key(k, pick)) ? key(k, pick) : waiting.keys().next().value;
    const { kk, p, done } = waiting.get(id);
    waiting.delete(id); busy = true; cur = { id, done };
    const st = {}; let s = 0, n = 0, i = 0;
    const step = () => {
      const t0 = performance.now();
      for (; i < rows.length && performance.now() - t0 < 40; i++) { const a = SA.rowSurprise(P, cfg, rows[i], { ...opts(kk, p), stats: st }); for (const v of a) s += v; n += a.length; }
      $('#fr-status').textContent = `measuring ${kk ? `k = ${kk}, ${PICKS[p]}` : 'full attention'} · ${i} of ${rows.length} names`;
      if (i < rows.length) return setTimeout(step, 0);
      res[id] = { loss: s / n, n, mass: [0, 1].map(l => (st[l] ? st[l].mass / Math.max(1, st[l].cut) : 1)), cut: st[0] ? st[0].cut / st[0].rows : 0 };
      $('#fr-status').textContent = `measured on ${rows.length} validation names (${nfmt(n)} letters and ends)`;
      busy = false; cur = null;
      paint(); done.forEach(f => f(res[id]));
      work();
    };
    setTimeout(step, 0);
  }
  let started = false, filled = false;
  function show() {
    paint();
    measure(0); measure(k, pick);
    if (!filled) { filled = true; KS.forEach(kk => measure(kk, 'exact')); } // the red line, once
  }
  // chart: validation loss against k, one line per way of picking
  const cv = $('#fr-cv');
  function chart() {
    const W = Math.max(260, cv.parentElement.clientWidth), H = 200, Pd = { l: 46, r: 14, t: 14, b: 30 };
    const ctx = setup(cv, W, H);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    const xsK = [2, 4, 8, 26], xs = i => Pd.l + i / 3 * (W - Pd.l - Pd.r), ymin = 1.3, ymax = 3.4, ys = v => Pd.t + (ymax - Math.min(ymax, v)) / (ymax - ymin) * (H - Pd.t - Pd.b);
    ctx.font = '11px JetBrains Mono, monospace'; ctx.strokeStyle = 'rgba(34,39,42,0.12)'; ctx.fillStyle = MUTED; ctx.lineWidth = 1;
    for (const v of [1.5, 2, 2.5, 3]) { ctx.beginPath(); ctx.moveTo(Pd.l, ys(v) + 0.5); ctx.lineTo(W - Pd.r, ys(v) + 0.5); ctx.stroke(); ctx.textAlign = 'right'; ctx.fillText(v.toFixed(1), Pd.l - 5, ys(v) + 4); }
    ctx.textAlign = 'center'; xsK.forEach((v, i) => ctx.fillText(i === 3 ? 'all' : 'k = ' + v, xs(i), H - 10));
    if (res.full) { ctx.strokeStyle = FG; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(Pd.l, ys(res.full.loss)); ctx.lineTo(W - Pd.r, ys(res.full.loss)); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = FG; ctx.textAlign = 'left'; ctx.fillText(`full attention ${res.full.loss.toFixed(3)}`, Pd.l + 4, ys(res.full.loss) - 5); }
    const style = { exact: [RED, []], rough: [TEAL, [5, 3]], recent: [MUTED, [2, 3]] };
    for (const p of Object.keys(PICKS)) {
      const pts = KS.map((kk, i) => [i, res[key(kk, p)]]).filter(([, r]) => r);
      if (res.full) pts.push([3, res.full]);
      const [c, dash] = style[p];
      ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.setLineDash(dash); ctx.beginPath();
      pts.forEach(([i, r], n) => (n ? ctx.lineTo(xs(i), ys(r.loss)) : ctx.moveTo(xs(i), ys(r.loss)))); if (pts.length > 1) ctx.stroke(); ctx.setLineDash([]);
      for (const [i, r] of pts) { if (i === 3) continue; const on = KS[i] === k && p === pick; ctx.fillStyle = c; ctx.beginPath(); ctx.arc(xs(i), ys(r.loss), on ? 6 : 3.5, 0, 7); ctx.fill(); if (on) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(xs(i), ys(r.loss), 2.5, 0, 7); ctx.stroke(); } }
    }
  }
  function table() {
    const r = res[key(k, pick)], f = res.full;
    const rowsH = [];
    for (const p of Object.keys(PICKS)) for (const kk of KS) {
      const x = res[key(kk, p)]; if (!x) continue;
      rowsH.push(`<tr class="${kk === k && p === pick ? 'on' : ''}"><td>${PICKS[p]}</td><td>${kk}</td><td>${x.loss.toFixed(3)}</td><td>${f ? (x.loss - f.loss >= 0 ? '+' : '−') + Math.abs(x.loss - f.loss).toFixed(3) : ''}</td><td>${pctN(x.mass[0])} · ${pctN(x.mass[1])}</td><td>${pctN(x.cut)}</td></tr>`);
    }
    $('#fr-table').innerHTML = `<table class="sa-t"><tr><th>which keys</th><th>k</th><th>validation loss</th><th>change</th><th>attention kept, layer 1 · 2</th><th>rows cut</th></tr>` +
      (f ? `<tr><td>all of them (full attention)</td><td>all</td><td>${f.loss.toFixed(3)}</td><td></td><td>100%</td><td>0%</td></tr>` : '') + rowsH.join('') + '</table>';
    $('#fr-out').innerHTML = !f ? 'measuring full attention first…' : !r ? 'measuring…'
      : `k = ${k}, ${PICKS[pick]}: loss <b class="red">${r.loss.toFixed(3)}</b> vs ${f.loss.toFixed(3)} with every key (${r.loss - f.loss >= 0 ? '+' : '−'}${Math.abs(r.loss - f.loss).toFixed(3)})`;
  }
  const pctN = v => (v * 100).toFixed(1) + '%';
  // one name, letter by letter: the chance of the right next letter, full attention vs this setting
  function letters() {
    let row;
    try { row = TG.encodeRow(vocab, 3, name.trim().toLowerCase(), cfg.T); }
    catch (e) { $('#fr-name').innerHTML = `<span class="small red">${esc(/encodes to/.test(e.message) ? 'That name is too long: the frog-namer holds 25 letters at most.' : 'Only the letters a to z, spaces, hyphens and apostrophes, please.')}</span>`; return; }
    if (!name.trim()) { $('#fr-name').innerHTML = '<span class="small">Type a name.</span>'; return; }
    const a = SA.rowSurprise(P, cfg, row, {}), b = SA.rowSurprise(P, cfg, row, opts(k, pick));
    const ch = ['🐸', ...name.trim().toLowerCase()].map(c => (c === ' ' ? '␣' : c)), nx = [...name.trim().toLowerCase(), '.'].map(c => (c === ' ' ? '␣' : c));
    const cell = (s, i) => { const p = Math.exp(-s); return `<td style="background:rgba(204,42,65,${(0.05 + 0.5 * p).toFixed(3)})" title="after ${esc(ch[i])}, the chance of ${esc(nx[i])}: ${(p * 100).toFixed(1)}%">${Math.round(p * 100)}</td>`; };
    const sa = a.reduce((x, y) => x + y, 0) / a.length, sb = b.reduce((x, y) => x + y, 0) / b.length;
    $('#fr-name').innerHTML = `<div class="sa-scroll"><table class="sa-letters"><tr><th>next letter</th>${nx.map(c => `<th>${esc(c)}</th>`).join('')}<th>loss</th></tr>` +
      `<tr><th>every key</th>${a.map(cell).join('')}<td class="l">${sa.toFixed(2)}</td></tr><tr><th>k = ${k}</th>${b.map(cell).join('')}<td class="l">${sb.toFixed(2)}</td></tr></table></div>`;
  }
  function paint() { chart(); table(); letters(); upTex(); }
  $$('#fr-k .chip').forEach(b => b.onclick = () => { k = +b.dataset.k; $$('#fr-k .chip').forEach(x => x.classList.toggle('on', x === b)); show(); });
  $$('#fr-pick .chip').forEach(b => b.onclick = () => { pick = b.dataset.p; $$('#fr-pick .chip').forEach(x => x.classList.toggle('on', x === b)); show(); });
  $('#fr-all').onclick = async () => {
    const btn = $('#fr-all'); btn.disabled = true;
    await Promise.all(Object.keys(PICKS).flatMap(p => KS.map(kk => measure(kk, p))));
    btn.disabled = false;
  };
  const inp = $('#fr-in');
  inp.value = name;
  inp.addEventListener('input', () => { name = inp.value; letters(); });
  $('#fr-reset').onclick = () => { ({ k, pick } = D0); name = 'slender bush frog'; inp.value = name; $$('#fr-k .chip').forEach(x => x.classList.toggle('on', +x.dataset.k === k)); $$('#fr-pick .chip').forEach(x => x.classList.toggle('on', x.dataset.p === pick)); show(); };
  const upTex = mathUpdater('frogs', () => {
    const r = res[key(k, pick)], f = res.full;
    tex($('#fr-tex'), `s_{ij} = \\frac{q_i \\cdot k_j}{\\sqrt{16}} \\qquad S_i = \\text{the } ${k} \\text{ largest } s_{ij} \\;(j \\le i) \\qquad a'_{ij} = \\frac{e^{s_{ij}}}{\\sum_{j' \\in S_i} e^{s_{ij'}}} \\qquad y_i = \\sum_{j \\in S_i} a'_{ij}\\, v_j`);
    tex($('#fr-tex2'), `\\text{loss} = \\frac{1}{n} \\sum_{i=1}^{n} -\\log p_i${f ? ` \\qquad n = ${nfmt(f.n).replace(/,/g, '{,}')}: \\;\\; ${f.loss.toFixed(4)} \\text{ (every key)}` : ''}${r ? ` \\;\\to\\; ${r.loss.toFixed(4)} \\;(k = ${k})` : ''}`);
  });
  PYHOOKS.frogs = {
    // the drawer always runs top-k by the real scores, so compare it with the page's measurement of that, whatever is picked
    inject: () => ({ b64: TG.PRETRAINED_B64, vocab: vocab.itos, cfg: { d: cfg.d, H: cfg.H, L: cfg.L }, val: TG.DATA.val, k, js_val_loss: res[key(k, 'exact')] ? res[key(k, 'exact')].loss : null, js_full_loss: res.full ? res.full.loss : null }),
    prelude: FROG_PRELUDE,
    apply: ex => { if (ex && ex.k && KS.includes(+ex.k)) { k = +ex.k; $$('#fr-k .chip').forEach(x => x.classList.toggle('on', +x.dataset.k === k)); show(); return `k set to ${k}`; } return 'k must be 2, 4 or 8'; },
  };
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(chart, 100); });
  paint();
  // start measuring once the demo is near the screen (each setting is about 2 seconds of arithmetic, in slices)
  const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting) && !started) { started = true; io.disconnect(); show(); } }, { rootMargin: '400px' });
  io.observe(root);
})();

// ---------- typeset the static inline math (\( … \)) in the prose, drawers and cheat sheet ----------
(() => {
  const go = () => window.renderMathInElement && window.renderMathInElement(document.body, {
    delimiters: [{ left: '\\(', right: '\\)', display: false }],
    ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'], throwOnError: false,
  });
  if (window.renderMathInElement) go(); else window.addEventListener('load', go);
})();
