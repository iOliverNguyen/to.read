// Learning to reason from ✓ and ✗: every demo on the page.
// Uses the globals from /lib/ia/figure.js ($, setup, tex, mathUpdater, PYHOOKS, fmt, esc, ...) and RL from core.js.

// ---------- shared bits ----------
const RLUI = (() => {
  const P = RL.PUZZLE;
  // answer rows with probability bars: red = the checker says ✓, teal = ✗
  function bars(host, q, { ghost = null, hi = null } = {}) {
    if (!host._rows) {
      host.innerHTML = P.answers.map((a, i) => `<div class="rl-row${a.ok ? ' ok' : ''}" data-i="${i}">
        <span class="rl-expr">${esc(a.expr)}</span><span class="rl-tag">${a.ok ? '✓' : '✗'}</span>
        <span class="rl-track"><span class="rl-ghost"></span><span class="rl-fill"></span></span><span class="rl-pct"></span></div>`).join('');
      host._rows = [...host.querySelectorAll('.rl-row')];
    }
    host._rows.forEach((row, i) => {
      row.querySelector('.rl-fill').style.width = (q[i] * 100).toFixed(1) + '%';
      const g = row.querySelector('.rl-ghost');
      g.style.width = ghost ? (ghost[i] * 100).toFixed(1) + '%' : '0';
      row.querySelector('.rl-pct').textContent = (q[i] * 100).toFixed(q[i] < 0.095 ? 1 : 0) + '%';
      row.classList.toggle('hi', hi != null && hi.includes(i));
    });
  }
  // one sample as a chip: its answer and the checker's verdict
  const chip = (i, { ok = P.answers[i].ok, extra = '', cls = '' } = {}) =>
    `<span class="rl-chip ${ok ? 'ok' : 'no'} ${cls}"><span class="v">${ok ? '✓' : '✗'}</span><span class="e">${esc(P.answers[i].expr)}</span>${extra}</span>`;
  const signed = (v, d = 2) => (v > 0 ? '+' : '') + fmt(v, d);
  return { P, bars, chip, signed };
})();

// the group drawn in Demo 1 is graded in Demo 2
const GROUP = { picks: [1, 0, 2, 1, 0, 3, 1, 4], flips: new Set(), subs: [] };
GROUP.rewards = () => GROUP.picks.map((a, i) => (RL.PUZZLE.answers[a].ok !== GROUP.flips.has(i) ? 1 : 0));
GROUP.set = picks => { GROUP.picks = picks; GROUP.flips = new Set(); GROUP.subs.forEach(f => f()); };

// ---------- Demo 1: roll the dice eight times ----------
(() => {
  const P = RL.PUZZLE, q = RL.softmax(P.z0);
  let n = 0;
  const host = $('#roll-bars'), chips = $('#roll-chips');
  function paint() {
    RLUI.bars(host, q, { hi: [...new Set(GROUP.picks)] });
    chips.innerHTML = GROUP.picks.map(i => RLUI.chip(i)).join('');
    const k = GROUP.picks.filter(i => P.answers[i].ok).length;
    $('#roll-read').innerHTML = `<b class="${k ? 'red' : ''}">${k} of 8</b> right this time. The chance of at least one ✓ in 8 tries: <b>${(100 * (1 - (1 - q[0]) ** 8)).toFixed(0)}%</b>`;
    upTex();
  }
  $('#roll-go').onclick = () => {
    const r = RL.rng(1000 + ++n);
    for (let i = 0; i < 3; i++) r();
    GROUP.set(Array.from({ length: 8 }, () => RL.pick(q, r)));
    chips.classList.remove('pop'); void chips.offsetWidth; chips.classList.add('pop');
  };
  $('#roll-reset').onclick = () => { n = 0; GROUP.set([1, 0, 2, 1, 0, 3, 1, 4]); };
  const upTex = mathUpdater('roll', () => {
    const k = GROUP.picks.filter(i => P.answers[i].ok).length;
    tex($('#roll-tex'), `P(\\text{answer } a) = q_a, \\quad q = (${q.map(v => num(v)).join(',\\ ')})`);
    tex($('#roll-tex2'), `P(\\text{at least one right in } 8) = 1 - (1 - q_{\\checkmark})^8 = 1 - (1 - ${num(q[0])})^8 = ${num(1 - (1 - q[0]) ** 8)} \\qquad \\text{this group: } ${k} \\text{ of } 8`);
  });
  PYHOOKS.roll = { inject: () => ({ answers: P.answers.map(a => a.expr), ok: P.answers.map(a => a.ok), q: q.map(v => RL.r3(v)) }) };
  GROUP.subs.push(paint);
  paint();
})();

// ---------- Demo 2: grading on a curve ----------
(() => {
  const P = RL.PUZZLE, host = $('#adv-chips');
  function paint() {
    const R = GROUP.rewards(), { A, mean, sd } = RL.advantages(R);
    const mx = Math.max(1.5, ...A.map(Math.abs));
    host.innerHTML = GROUP.picks.map((a, i) => {
      const h = Math.abs(A[i]) / mx * 46, up = A[i] > 0;
      return `<button class="rl-adv ${R[i] ? 'ok' : 'no'}${GROUP.flips.has(i) ? ' flipped' : ''}" data-i="${i}" aria-label="sample ${i + 1}: ${R[i] ? 'right' : 'wrong'}, advantage ${fmt(A[i])}. Click to flip its grade.">
        <span class="rl-advbar"><span class="${up ? 'up' : 'down'}" style="height:${h.toFixed(1)}px"></span></span>
        <span class="a">${RLUI.signed(A[i])}</span>
        <span class="v">${R[i] ? '✓' : '✗'}</span><span class="e">${esc(P.answers[a].expr)}</span></button>`;
    }).join('');
    const k = R.reduce((s, r) => s + r, 0);
    $('#adv-read').innerHTML = sd > 0
      ? `average score <b>${fmt(mean)}</b> (${k} of 8 right) · spread <b>${fmt(sd)}</b> · each ✓ gets <b class="red">${RLUI.signed((1 - mean) / sd)}</b>, each ✗ gets <b class="teal">${RLUI.signed(-mean / sd)}</b>`
      : `all ${k ? 'right' : 'wrong'}: spread <b>0</b>, so every advantage is <b>0</b>. <b>This group teaches nothing.</b>`;
    upTex();
  }
  host.addEventListener('click', e => {
    const b = e.target.closest('.rl-adv'); if (!b) return;
    const i = +b.dataset.i;
    if (GROUP.flips.has(i)) GROUP.flips.delete(i); else GROUP.flips.add(i);
    paint();
    const again = host.querySelector(`[data-i="${i}"]`); if (again) again.focus();
  });
  $('#adv-reset').onclick = () => { GROUP.flips = new Set(); paint(); };
  $('#adv-all').onclick = () => { GROUP.flips = new Set(GROUP.picks.map((a, i) => (P.answers[a].ok ? -1 : i)).filter(i => i >= 0)); paint(); };
  const upTex = mathUpdater('adv', () => {
    const R = GROUP.rewards(), { mean, sd } = RL.advantages(R);
    tex($('#adv-tex'), `\\bar r = \\tfrac{1}{8}\\textstyle\\sum_i r_i = \\tfrac{${R.reduce((a, b) => a + b, 0)}}{8} = ${num(mean)} \\qquad \\sigma = \\sqrt{\\tfrac{1}{8}\\textstyle\\sum_i (r_i - \\bar r)^2} = ${num(sd)}`);
    tex($('#adv-tex2'), sd > 0
      ? `A_i = \\frac{r_i - \\bar r}{\\sigma}: \\quad A_{\\checkmark} = \\frac{1 - ${num(mean)}}{${num(sd)}} = ${num((1 - mean) / sd)}, \\quad A_{\\times} = \\frac{0 - ${num(mean)}}{${num(sd)}} = ${num(-mean / sd)}`
      : `\\sigma = 0 \\;\\Rightarrow\\; A_i = 0 \\text{ for every sample (GRPO defines it as 0 instead of dividing by 0)}`);
  });
  PYHOOKS.adv = { inject: () => ({ rewards: GROUP.rewards(), answers: GROUP.picks.map(a => P.answers[a].expr) }) };
  GROUP.subs.push(paint);
  paint();
})();

// ---------- Demo 3: nudge the dice ----------
(() => {
  const P = RL.PUZZLE;
  let z, hist, last, t, timer = null, seed;
  const cv = $('#nudge-cv');
  function reset() { z = P.z0.slice(); hist = [RL.softmax(z)]; last = null; t = 0; seed = RL.rng(42); stop(); paint(); }
  function step() { last = RL.stepOne(z, seed); z = last.z; t++; hist.push(RL.softmax(z)); }
  function stop() { if (timer) { clearInterval(timer); timer = null; } $('#nudge-run').textContent = '⏩ 20 steps'; }
  function paint() {
    const q = RL.softmax(z);
    RLUI.bars($('#nudge-bars'), q, { ghost: RL.softmax(P.z0) });
    $('#nudge-group').innerHTML = last
      ? `<div class="small">step ${t}: the group it just drew${last.sd > 0 ? '' : ' (all the same grade: nothing moved)'}</div>` + last.picks.map((a, i) => RLUI.chip(a, { extra: `<span class="a">${RLUI.signed(last.A[i], 1)}</span>`, cls: 'sm' })).join('')
      : '<div class="small">Press <b>▶ step</b>: draw 8, grade them, nudge.</div>';
    $('#nudge-read').innerHTML = `step <b>${t}</b> · chance of the right answer <b class="red">${(q[0] * 100).toFixed(0)}%</b> (started at ${(P.q0[0] * 100).toFixed(0)}%) · the tempting <span class="mono">${esc(P.answers[1].expr)}</span>: <b class="teal">${(q[1] * 100).toFixed(0)}%</b>`;
    chart(); upTex();
  }
  function chart() {
    const W = cv.clientWidth || 300, H = 120, ctx = setup(cv, W, H), l = 30, r = 8, tp = 8, b = 20;
    const n = Math.max(20, hist.length - 1), X = i => l + (W - l - r) * i / n, Y = v => tp + (H - tp - b) * (1 - v);
    ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.strokeStyle = '#d8d2cc'; ctx.lineWidth = 1;
    [0, 0.5, 1].forEach(v => { ctx.beginPath(); ctx.moveTo(l, Y(v)); ctx.lineTo(W - r, Y(v)); ctx.stroke(); ctx.fillText(v * 100 + '%', 0, Y(v) + 4); });
    ctx.fillText('steps', W - r - 36, H - 4);
    [[0, RED], [1, TEAL]].forEach(([k, c]) => {
      ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.beginPath();
      hist.forEach((q, i) => (i ? ctx.lineTo(X(i), Y(q[k])) : ctx.moveTo(X(i), Y(q[k])))); ctx.stroke();
    });
  }
  $('#nudge-step').onclick = () => { stop(); step(); paint(); };
  $('#nudge-run').onclick = () => {
    if (timer) { stop(); return; }
    let left = 20;
    if (reduceMotion()) { while (left--) step(); paint(); return; }
    $('#nudge-run').textContent = '⏸ pause';
    timer = setInterval(() => { step(); paint(); if (--left <= 0) stop(); }, 110);
  };
  $('#nudge-reset').onclick = reset;
  const upTex = mathUpdater('nudge', () => {
    if (!last) { tex($('#nudge-tex'), `\\Delta z_k = \\eta \\cdot \\tfrac{1}{8} \\textstyle\\sum_i A_i \\,(\\mathbb{1}[a_i = k] - q_k), \\quad \\eta = 0.3`); return; }
    const q = last.q, g = last.grad;
    tex($('#nudge-tex'), `\\Delta z = 0.3 \\cdot \\tfrac{1}{8} \\textstyle\\sum_i A_i\\,(e_{a_i} - q) = 0.3 \\cdot ${col(g.map(v => RL.r3(v)))} = ${col(g.map(v => RL.r3(0.3 * v)))}`);
    tex($('#nudge-tex2'), `q_{\\checkmark}: ${num(q[0])} \\to ${num(RL.softmax(z)[0])}`);
  });
  PYHOOKS.nudge = {
    inject: () => ({ z: z.map(v => RL.r3(v)), ok: P.answers.map(a => a.ok), answers: P.answers.map(a => a.expr), seed: 7 + t }),
    apply: ex => {
      if (!ex || !ex.z || ex.z.length !== P.answers.length) return 'export = {"z": [...6 numbers]} to send new logits back';
      z = Array.from(ex.z, Number); t++; hist.push(RL.softmax(z)); last = null; paint();
      return 'the bars now show your z';
    },
  };
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(chart, 100); });
  reset();
})();

// ---------- Demo 4: one number, three dials ----------
(() => {
  let method = 'grpo', k = 3;
  const cvA = $('#dial-bars'), cvB = $('#dial-curve'), G = 8;
  const size = (kk, m = method) => { const p = kk / G, sd = Math.sqrt(p * (1 - p)); return m === 'dr' ? sd : sd > 0 ? 1 : 0; };
  function drawBars() {
    const W = cvA.clientWidth || 300, H = 190, ctx = setup(cvA, W, H), l = 30, r = 6, tp = 12, b = 34;
    const bw = (W - l - r) / (G + 1), Y = v => tp + (H - tp - b) * (1 - v / 1.1);
    ctx.font = '11px JetBrains Mono, monospace'; ctx.lineWidth = 1;
    [0, 0.5, 1].forEach(v => { ctx.strokeStyle = '#d8d2cc'; ctx.beginPath(); ctx.moveTo(l, Y(v)); ctx.lineTo(W - r, Y(v)); ctx.stroke(); ctx.fillStyle = MUTED; ctx.fillText(v.toFixed(1), 2, Y(v) + 4); });
    for (let kk = 0; kk <= G; kk++) {
      const x = l + kk * bw + bw * 0.15, w = bw * 0.7, v = size(kk), sel = kk === k;
      if (method === 'dapo' && (kk === 0 || kk === G)) {
        ctx.setLineDash([3, 3]); ctx.strokeStyle = MUTED; ctx.strokeRect(x + 0.5, Y(1) + 0.5, w - 1, Y(0) - Y(1) - 1); ctx.setLineDash([]);
        ctx.fillStyle = MUTED; ctx.textAlign = 'center'; ctx.fillText('✗', x + w / 2, Y(0.5) + 4); ctx.textAlign = 'left';
      } else {
        ctx.fillStyle = sel ? RED : 'rgba(204,42,65,0.45)'; ctx.fillRect(x, Y(v), w, Y(0) - Y(v));
        if (v === 0) { ctx.fillStyle = MUTED; ctx.textAlign = 'center'; ctx.fillText('0', x + w / 2, Y(0) - 4); ctx.textAlign = 'left'; }
      }
      ctx.fillStyle = sel ? FG : MUTED; ctx.textAlign = 'center'; ctx.fillText(kk, x + w / 2, H - b + 15); ctx.textAlign = 'left';
    }
    ctx.fillStyle = MUTED; ctx.textAlign = 'center'; ctx.fillText('how many of the 8 were right', l + (W - l - r) / 2, H - 4); ctx.textAlign = 'left';
    cvA._bw = bw; cvA._l = l;
  }
  function drawCurve() {
    const W = cvB.clientWidth || 300, H = 190, ctx = setup(cvB, W, H), l = 30, r = 8, tp = 12, b = 34;
    const X = c => l + (W - l - r) * c, Y = v => tp + (H - tp - b) * (1 - v / 1.1);
    ctx.font = '11px JetBrains Mono, monospace'; ctx.lineWidth = 1;
    [0, 0.5, 1].forEach(v => { ctx.strokeStyle = '#d8d2cc'; ctx.beginPath(); ctx.moveTo(l, Y(v)); ctx.lineTo(W - r, Y(v)); ctx.stroke(); ctx.fillStyle = MUTED; ctx.fillText(v.toFixed(1), 2, Y(v) + 4); });
    ['grpo', 'dr'].forEach(m => {
      const on = m === method || (m === 'grpo' && method === 'dapo');
      ctx.strokeStyle = on ? RED : 'rgba(34,39,42,0.25)'; ctx.lineWidth = on ? 2.5 : 1.5; ctx.beginPath();
      for (let i = 0; i <= 100; i++) { const c = i / 100, v = RL.signal(c, m, G); i ? ctx.lineTo(X(c), Y(v)) : ctx.moveTo(X(c), Y(v)); }
      ctx.stroke();
    });
    ctx.fillStyle = MUTED;
    [0, 0.5, 1].forEach(c => { ctx.textAlign = c === 0 ? 'left' : c === 1 ? 'right' : 'center'; ctx.fillText(c * 100 + '%', X(c), H - b + 15); });
    ctx.textAlign = 'center'; ctx.fillText("the problem's chance of a right answer", l + (W - l - r) / 2, H - 4); ctx.textAlign = 'left';
  }
  function read() {
    const p = k / G, sd = Math.sqrt(p * (1 - p));
    let s;
    if (sd === 0) s = method === 'dapo' ? `${k} of 8 right: unanimous, so DAPO <b>throws this group away</b> and samples another problem in its place.` : `${k} of 8 right: unanimous. Spread 0, update size <b>0</b>. ${method === 'grpo' ? 'GRPO keeps it in the batch, where it takes a slot and teaches nothing.' : 'It teaches nothing.'}`;
    else {
      const aOk = method === 'dr' ? 1 - p : (1 - p) / sd, aNo = method === 'dr' ? -p : -p / sd;
      s = `${k} of 8 right: spread <b>${fmt(sd)}</b>. Each ✓ gets <b class="red">${RLUI.signed(aOk)}</b>, each ✗ <b class="teal">${RLUI.signed(aNo)}</b>; update size <b>${fmt(size(k))}</b>${method === 'dr' ? ' (equal to the spread)' : ' (the spread was divided out)'}.`;
    }
    $('#dial-read').innerHTML = s;
  }
  function paint() { drawBars(); drawCurve(); read(); upTex(); $$('#dial .chip').forEach(b => b.classList.toggle('on', b.dataset.m === method)); }
  $$('#dial .chip').forEach(b => { b.onclick = () => { method = b.dataset.m; paint(); }; });
  const pickK = e => { const [x] = evtPos(cvA, e); k = clamp(Math.floor((x - cvA._l) / cvA._bw), 0, G); paint(); };
  cvA.addEventListener('pointerdown', e => { pickK(e); cvA.setPointerCapture(e.pointerId); cvA._drag = true; });
  cvA.addEventListener('pointermove', e => { if (cvA._drag) pickK(e); });
  cvA.addEventListener('pointerup', () => { cvA._drag = false; });
  cvA.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); k = clamp(k + d, 0, G); paint(); } });
  const upTex = mathUpdater('dial', () => {
    const p = k / G, sd = Math.sqrt(p * (1 - p));
    tex($('#dial-tex'), `p = \\tfrac{${k}}{8} = ${num(p)}, \\quad \\sigma = \\sqrt{p(1-p)} = ${num(sd)}, \\quad \\sqrt{\\tfrac{1}{8}\\textstyle\\sum_i (r_i - p)^2} = \\sqrt{p(1-p)^2 + (1-p)p^2} = ${num(sd)}`);
    tex($('#dial-tex2'), `\\text{GRPO: } \\frac{r_i - p}{\\sigma} \\Rightarrow ${sd > 0 ? '1' : '0'} \\qquad \\text{Dr. GRPO: } r_i - p \\Rightarrow ${num(sd)} \\qquad \\text{DAPO: GRPO, and drop the group if } \\sigma = 0`);
  });
  PYHOOKS.dial = { inject: () => ({ G }) };
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(paint, 100); });
  paint();
})();

// ---------- Demo 5 (the field) and Demo 6 (what it can't teach): one shared training run ----------
const FIELD = (() => {
  const f = RL.makeField(), Q0 = RL.qAll(f, 1, 0), S0 = RL.stats(Q0), C0 = Q0.map(RL.cat);
  const st = { b: 1, w: 0, t: 0, live: 0, B: 32, method: 'grpo', hist: [] };
  let r = RL.rng(1);
  const subs = [];
  function record() { const s = RL.stats(RL.qAll(f, st.b, st.w)); st.hist.push([st.t, s.p1, s.pk]); return s; }
  function reset() { st.b = 1; st.w = 0; st.t = 0; st.live = 0; st.hist = []; r = RL.rng(1); record(); subs.forEach(fn => fn()); }
  function step(n = 1) { for (let i = 0; i < n; i++) { RL.stepField(st, f, r, { method: st.method }); record(); } }
  record();
  return { f, Q0, S0, C0, st, subs, reset, step, Q: () => RL.qAll(f, st.b, st.w), changed: () => subs.forEach(fn => fn()) };
})();

(() => {
  const { f, Q0, S0, st } = FIELD, P = f.P;
  const cv = $('#field-cv'), hc = $('#field-hist');
  let timer = null, hover = -1, pos = null, raf = 0;
  const NAMES = { grpo: 'GRPO', dr: 'Dr. GRPO', dapo: 'DAPO' };
  const STOP_AT = 300;
  // layout: a dot plot, one column per bin of "chance right", dots stacked upward (never-sampled at the bottom)
  function targets(Q, W, H) {
    const rad = W < 500 ? 3.2 : 4.2, gap = rad * 2 + 1, l = 14, rr = 14, base = H - 40, top = 10;
    const nb = Math.floor((W - l - rr) / gap), cols = Array.from({ length: nb }, () => []);
    const order = { never: 0, out: 1, top: 2 };
    Q.forEach((q, p) => cols[Math.min(nb - 1, Math.floor(q[0] * nb))].push(p));
    const tall = Math.max(...cols.map(c => c.length)), sq = Math.min(1, (base - top) / (tall * gap));
    const T = new Array(P);
    cols.forEach((c, j) => {
      c.sort((a, b) => order[RL.cat(Q[a])] - order[RL.cat(Q[b])] || Q[a][0] - Q[b][0]);
      c.forEach((p, i) => { T[p] = [l + (j + 0.5) * (W - l - rr) / nb, base - rad - i * gap * sq]; });
    });
    return { T, rad, l, rr, base };
  }
  function draw() {
    raf = 0;
    const W = cv.clientWidth || 600, H = 280, ctx = setup(cv, W, H), Q = FIELD.Q();
    const { T, rad, l, rr, base } = targets(Q, W, H);
    if (!pos || pos.length !== P || reduceMotion()) pos = T.map(t => t.slice());
    let moving = false;
    pos.forEach((p, i) => { const dx = T[i][0] - p[0], dy = T[i][1] - p[1]; if (Math.abs(dx) + Math.abs(dy) > 0.3) moving = true; p[0] += dx * 0.3; p[1] += dy * 0.3; });
    // axis
    ctx.strokeStyle = FG; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(l, base + 0.5); ctx.lineTo(W - rr, base + 0.5); ctx.stroke();
    ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED;
    [0, 0.25, 0.5, 0.75, 1].forEach(c => {
      const x = l + c * (W - l - rr); ctx.beginPath(); ctx.moveTo(x, base); ctx.lineTo(x, base + 4); ctx.stroke();
      ctx.textAlign = c === 0 ? 'left' : c === 1 ? 'right' : 'center'; ctx.fillText(c * 100 + '%', x, base + 16);
    });
    ctx.textAlign = 'center'; ctx.fillText(W < 500 ? 'chance right in one try' : 'chance of the right answer in one try, per problem', l + (W - l - rr) / 2, base + 33); ctx.textAlign = 'left';
    const smax = RL.signal(0.5, st.method === 'dr' ? 'dr' : 'grpo');
    Q.forEach((q, i) => {
      const c = RL.cat(q), [x, y] = pos[i];
      const a = c === 'never' ? 1 : 0.18 + 0.82 * RL.signal(q[0], st.method === 'dr' ? 'dr' : 'grpo') / smax;
      ctx.beginPath(); ctx.arc(x, y, rad, 0, 2 * Math.PI);
      if (c === 'never') { ctx.strokeStyle = MUTED; ctx.lineWidth = 1.2; ctx.stroke(); }
      else { ctx.fillStyle = c === 'top' ? `rgba(204,42,65,${a.toFixed(3)})` : `rgba(86,124,119,${a.toFixed(3)})`; ctx.fill(); }
      if (i === hover) { ctx.strokeStyle = FG; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, rad + 2.5, 0, 2 * Math.PI); ctx.stroke(); }
    });
    cv._pos = pos; cv._rad = rad;
    if (moving && !raf) raf = requestAnimationFrame(draw);
  }
  function chart() {
    const W = hc.clientWidth || 300, H = 130, ctx = setup(hc, W, H), l = 34, r = 92, tp = 10, b = 20;
    const n = Math.max(STOP_AT, st.t), X = t => l + (W - l - r) * t / n, Y = v => tp + (H - tp - b) * (1 - v);
    ctx.font = '11px JetBrains Mono, monospace'; ctx.lineWidth = 1;
    [0, 0.5, 1].forEach(v => { ctx.strokeStyle = '#d8d2cc'; ctx.beginPath(); ctx.moveTo(l, Y(v)); ctx.lineTo(W - r, Y(v)); ctx.stroke(); ctx.fillStyle = MUTED; ctx.fillText(v * 100 + '%', 0, Y(v) + 4); });
    ctx.fillText('training steps', l, H - 4);
    [[1, RED, 'pass@1'], [2, TEAL, 'pass@32']].forEach(([j, c, name]) => {
      ctx.setLineDash([3, 3]); ctx.strokeStyle = c; ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.moveTo(l, Y(st.hist[0][j])); ctx.lineTo(W - r, Y(st.hist[0][j])); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
      ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.beginPath();
      st.hist.forEach((h, i) => (i ? ctx.lineTo(X(h[0]), Y(h[j])) : ctx.moveTo(X(h[0]), Y(h[j])))); ctx.stroke(); ctx.lineWidth = 1;
      const v = st.hist[st.hist.length - 1][j]; ctx.fillStyle = c; ctx.fillText(`${name} ${(v * 100).toFixed(0)}%`, W - r + 4, Y(v) + (j === 1 ? 13 : -5));
    });
  }
  function stats() {
    const Q = FIELD.Q(), s = RL.stats(Q);
    const d = (v, v0) => `<span class="small">${v >= v0 ? '↑' : '↓'} from ${(v0 * 100).toFixed(0)}%</span>`;
    $('#field-read').innerHTML = `<div>step <b>${st.t}</b> · ${NAMES[st.method]}${st.t ? ` · groups that taught last step: <b>${st.live} of ${st.B}</b>` : ''}</div>
      <div>pass@1 <b class="red">${(s.p1 * 100).toFixed(1)}%</b> ${d(s.p1, S0.p1)} · pass@32 <b class="teal">${(s.pk * 100).toFixed(1)}%</b> ${d(s.pk, S0.pk)}</div>
      <div>problems in the middle (10% to 90%): <b>${s.mid}</b> <span class="small">from ${S0.mid}</span> · never sampled: <b>${s.nev}</b> <span class="small">from ${S0.nev}</span></div>
      <div class="small">the two knobs: confidence β = ${fmt(st.b)}, habit w = ${fmt(st.w)}</div>`;
    if (hover >= 0) {
      const q = Q[hover], c = RL.cat(q), q0 = Q0[hover];
      const lab = { top: 'its most likely answer is right', out: 'outvoted: a wrong answer is more likely than the right one', never: 'never sampled: the right answer comes up less than once in 10,000 tries' }[c];
      $('#field-hover').innerHTML = `<b>problem ${hover + 1}</b>: ${lab}.<div class="rl-mini">${q.map((v, a) => `<span class="${a === 0 ? 'ok' : ''}" title="${a === 0 ? 'the right answer' : 'wrong answer' + (f.F[hover][a] ? '' : ', skips a number')}"><i style="height:${Math.max(1, v * 40).toFixed(1)}px"></i><em>${a === 0 ? '✓' : f.F[hover][a] ? '✗' : '✗·'}</em></span>`).join('')}</div>
        <span class="small">right answer: ${(q0[0] * 100).toFixed(q0[0] < 0.001 ? 4 : 1)}% at the start, now ${(q[0] * 100).toFixed(q[0] < 0.001 ? 4 : 1)}%. ✗· marks a wrong answer that skips a number.</span>`;
    } else $('#field-hover').innerHTML = '<span class="small">Hover or tap a dot to see that problem\'s six answers.</span>';
  }
  function paint() { if (!raf) draw(); chart(); stats(); $$('#field .chip').forEach(b => b.classList.toggle('on', b.dataset.m === st.method)); upTex(); }
  FIELD.subs.push(paint);
  function stop(msg) { if (timer) { cancelAnimationFrame(timer); timer = null; } $('#field-run').textContent = '▶ train'; if (msg) $('#field-status').textContent = msg; }
  function run() {
    $('#field-run').textContent = '⏸ pause'; $('#field-status').textContent = '';
    const target = st.t < STOP_AT ? STOP_AT : st.t + 300;
    if (reduceMotion()) { FIELD.step(target - st.t); FIELD.changed(); stop(`paused at ${st.t} steps`); return; }
    let acc = 0, prev = performance.now();
    const tick = now => {
      acc += (now - prev) / 1000 * 30; prev = now;   // about 30 steps a second
      const n = Math.min(Math.floor(acc), target - st.t); acc -= n;
      if (n > 0) { FIELD.step(n); FIELD.changed(); }
      if (st.t >= target) { stop(`paused at ${st.t} steps. Press ▶ train to keep going.`); return; }
      timer = requestAnimationFrame(tick);
    };
    timer = requestAnimationFrame(tick);
  }
  $('#field-run').onclick = () => (timer ? stop() : run());
  $('#field-step').onclick = () => { stop(); FIELD.step(1); FIELD.changed(); };
  $('#field-reset').onclick = () => { stop(''); $('#field-status').textContent = ''; FIELD.reset(); };
  $$('#field .chip').forEach(b => { b.onclick = () => { stop(''); st.method = b.dataset.m; FIELD.reset(); }; });
  // hover / tap a dot
  const near = e => {
    const [x, y] = evtPos(cv, e); let best = -1, bd = 1e9;
    (cv._pos || []).forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = i; } });
    return bd < Math.max(9, (cv._rad || 4) * 2.2) ? best : -1;
  };
  cv.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; const h = near(e); if (h !== hover) { hover = h; if (!raf) draw(); stats(); } });
  cv.addEventListener('pointerdown', e => { hover = near(e); if (!raf) draw(); stats(); });
  cv.addEventListener('keydown', e => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault();
    const Q = FIELD.Q(), order = Q.map((q, i) => i).sort((a, b) => Q[a][0] - Q[b][0]);
    const at = order.indexOf(hover); hover = order[clamp(at < 0 ? 0 : at + d, 0, P - 1)]; if (!raf) draw(); stats();
  });
  const upTex = mathUpdater('field', () => {
    const p = hover >= 0 ? hover : FIELD.Q().map(q => q[0]).indexOf(FIELD.Q().map(q => q[0]).sort((a, b) => a - b)[Math.floor(P / 2)]);
    const s = f.S[p], F = f.F[p], q = RL.qOf(f, p, st.b, st.w);
    tex($('#field-tex'), `z_{p,a} = \\beta\\, s_{p,a} + w\\, f_{p,a}, \\qquad \\beta = ${num(st.b)},\\; w = ${num(st.w)}`);
    tex($('#field-tex2'), `\\text{problem } ${p + 1}: \\; s = (${s.map(v => num(v)).join(', ')}),\\; f = (${F.join(', ')}) \\;\\Rightarrow\\; q = (${q.map(v => num(v)).join(', ')})`);
    tex($('#field-tex3'), `\\Delta\\beta = \\eta \\cdot \\tfrac{1}{B}\\textstyle\\sum_{p}\\tfrac{1}{G}\\sum_i A_{p,i}\\,\\big(s_{p,a_i} - \\mathbb{E}_q[s_p]\\big), \\qquad \\Delta w = \\eta \\cdot \\tfrac{1}{B}\\textstyle\\sum_{p}\\tfrac{1}{G}\\sum_i A_{p,i}\\,\\big(f_{p,a_i} - \\mathbb{E}_q[f_p]\\big)`);
  });
  PYHOOKS.field = {
    inject: () => ({ S: f.S, F: f.F, beta: RL.r3(st.b), w: RL.r3(st.w) }),
    apply: ex => {
      if (!ex) return '';
      if (ex.beta != null) st.b = +ex.beta; if (ex.w != null) st.w = +ex.w;
      st.hist.push([st.t, ...(s => [s.p1, s.pk])(RL.stats(FIELD.Q()))]); FIELD.changed();
      return `field updated: β = ${fmt(st.b)}, w = ${fmt(st.w)}`;
    },
  };
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { pos = null; paint(); }, 100); });
  paint();
})();

// ---------- Demo 6: what it can't teach (reads the field's run) ----------
(() => {
  const { Q0, S0 } = FIELD, cv = $('#tax-cv');
  const KS = [1, 2, 4, 8, 16, 32, 64, 128, 256];
  const passk = (Q, k) => Q.reduce((s, q) => s + 1 - Math.pow(1 - q[0], k), 0) / Q.length;
  function layers(s, label) {
    const seg = (v, cls, name) => v > 0.004 ? `<span class="${cls}" style="width:${(v * 100).toFixed(2)}%" title="${name}: ${(v * 100).toFixed(1)}%">${v > 0.07 ? (v * 100).toFixed(1) + '%' : ''}</span>` : '';
    return `<div class="rl-layer"><span class="lbl">${label}</span><span class="rl-stack">${seg(s.p1, 'right', 'right on one try')}${seg(s.eTop, 'top', 'wrong, though its most likely answer is right')}${seg(s.eOut, 'out', 'wrong, the right answer is outvoted')}${seg(s.eNev, 'nev', 'wrong, the right answer is never sampled')}</span></div>`;
  }
  function draw() {
    const W = cv.clientWidth || 300, H = 200, ctx = setup(cv, W, H), l = 34, r = 10, tp = 10, b = 34, Q = FIELD.Q();
    const X = i => l + (W - l - r) * i / (KS.length - 1), Y = v => tp + (H - tp - b) * (1 - v);
    ctx.font = '11px JetBrains Mono, monospace'; ctx.lineWidth = 1;
    [0, 0.5, 1].forEach(v => { ctx.strokeStyle = '#d8d2cc'; ctx.beginPath(); ctx.moveTo(l, Y(v)); ctx.lineTo(W - r, Y(v)); ctx.stroke(); ctx.fillStyle = MUTED; ctx.fillText(v * 100 + '%', 0, Y(v) + 4); });
    KS.forEach((k, i) => { ctx.fillStyle = MUTED; ctx.textAlign = 'center'; ctx.fillText(k, X(i), H - b + 15); });
    ctx.fillText('k: how many tries (pass@k)', l + (W - l - r) / 2, H - 4); ctx.textAlign = 'left';
    const line = (QQ, c, dash) => { ctx.setLineDash(dash); ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.beginPath(); KS.forEach((k, i) => { const y = Y(passk(QQ, k)); i ? ctx.lineTo(X(i), y) : ctx.moveTo(X(i), y); }); ctx.stroke(); ctx.setLineDash([]); };
    line(Q0, MUTED, [4, 3]); line(Q, RED, []);
    // where the curves cross
    let cross = null;
    for (let i = 1; i < KS.length; i++) { if ((passk(Q, KS[i - 1]) - passk(Q0, KS[i - 1])) > 0 && (passk(Q, KS[i]) - passk(Q0, KS[i])) <= 0) { cross = KS[i]; break; } }
    cv._cross = cross;
  }
  function paint() {
    draw();
    const Q = FIELD.Q(), s = RL.stats(Q), st = FIELD.st;
    $('#tax-layers').innerHTML = layers(S0, 'start') + layers(s, `step ${st.t}`);
    $('#tax-read').innerHTML = st.t === 0
      ? 'The field hasn\'t trained yet. Press <b>train to 300 steps</b> here (or <b>▶ train</b> above).'
      : `pass@1 <b class="red">${(100 * passk(Q, 1)).toFixed(1)}%</b> (from ${(100 * passk(Q0, 1)).toFixed(1)}%), pass@256 <b>${(100 * passk(Q, 256)).toFixed(1)}%</b> (from ${(100 * passk(Q0, 256)).toFixed(1)}%)${cv._cross ? ` · the trained model falls behind the starting one from about <b>${cv._cross}</b> tries` : ''}`;
    upTex();
  }
  $('#tax-train').onclick = () => { if (FIELD.st.t < 300) { FIELD.step(300 - FIELD.st.t); FIELD.changed(); } };
  $('#tax-reset').onclick = () => FIELD.reset();
  FIELD.subs.push(paint);
  const upTex = mathUpdater('tax', () => {
    const Q = FIELD.Q(), n = Q.length;
    const sq = Q.reduce((s, q) => s + q.reduce((a, v) => a + v * v, 0), 0) / n;
    const brier = Q.reduce((s, q) => s + q.reduce((a, v, i) => a + (v - (i === 0 ? 1 : 0)) ** 2, 0), 0) / n;
    const p1 = passk(Q, 1);
    tex($('#tax-tex'), `\\text{pass@}k = \\tfrac{1}{N}\\textstyle\\sum_p \\big(1 - (1 - q_{p,\\checkmark})^k\\big)`);
    tex($('#tax-tex2'), `\\text{pass@1} = \\underbrace{\\tfrac12\\big(1 - \\overline{\\text{Brier}}\\big)}_{\\text{be right}} + \\underbrace{\\tfrac12\\,\\overline{\\textstyle\\sum_a q_a^2}}_{\\text{be sure}} = \\tfrac12(1 - ${num(brier, 3)}) + \\tfrac12 \\cdot ${num(sq, 3)} = ${num(p1, 3)}`);
  });
  PYHOOKS.tax = { inject: () => ({ S: FIELD.f.S, F: FIELD.f.F, beta: RL.r3(FIELD.st.b), w: RL.r3(FIELD.st.w) }) };
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(draw, 100); });
  paint();
})();

// ---------- typeset the static inline math (\( … \)) in the prose, drawers and cheat sheet ----------
(() => {
  const go = () => window.renderMathInElement && window.renderMathInElement(document.body, {
    delimiters: [{ left: '\\(', right: '\\)', display: false }],
    ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'], throwOnError: false,
  });
  if (window.renderMathInElement) go(); else window.addEventListener('load', go);
})();
