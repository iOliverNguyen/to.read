// Lean: proofs a computer can check. Every demo on the page.
// Uses the globals from /lib/ia/figure.js ($, $$, esc, fmt, num, tex, mathUpdater, PYHOOKS, NS, reduceMotion) and LN from core.js.

const LV = (() => {
  // a goal as Lean's goal view shows it: hypotheses, then ⊢ target
  function goalHtml(g, main) {
    const nats = g.hyps.filter(h => h.nat).map(h => h.name);
    const hs = [];
    if (nats.length) hs.push(`<div class="lv-hyp"><b>${nats.join(' ')}</b> : ℕ</div>`);
    for (const h of g.hyps) if (h.eq) hs.push(`<div class="lv-hyp"><b>${esc(h.name)}</b> : ${esc(LN.showEq(h.eq))}</div>`);
    return `<div class="lv-goal${main ? ' main' : ''}">${hs.join('')}<div class="lv-target">⊢ ${esc(LN.showEq(g.t))}</div></div>`;
  }
  const PROOF_ZERO_ADD = [['induction', { x: 'n' }], ['rfl'], ['rw', { rule: 'add_succ' }], ['rw', { rule: 'ih' }]];
  function build(th, steps) {
    const P = LN.newProof(th.stmt);
    for (const [n, a] of steps) LN.apply(P, n, a || {});
    return P;
  }
  return { goalHtml, PROOF_ZERO_ADD, build };
})();

// the latest finished proof of 0 + n = n from Demo 1, for Demo 2
const SHARED = { zeroAdd: null, subs: [] };

// ---------- Demo 1: the proof game ----------
(() => {
  const root = $('#play');
  if (!root) return;
  const levels = LN.LEVELS;
  const solved = new Set();
  try { JSON.parse(localStorage.getItem('lean:solved') || '[]').forEach(i => solved.add(i)); } catch (e) { /* private window */ }
  let lv = 0, P = null, hist = [], rev = false, msg = { text: '', kind: '' };

  // lemmas you may use in a level: the two definition lines, plus every earlier level's theorem
  const lemmasFor = i => ['add_zero', 'add_succ', ...levels.slice(0, i).map(t => t.unlock).filter(Boolean)];

  function start(i) {
    lv = i; P = LN.newProof(levels[i].stmt); hist = []; rev = false;
    msg = { text: i === 0 ? 'Try <b>rfl</b>.' : '', kind: '' };
    paint();
  }
  function act(name, arg) {
    const before = LN.cloneProof(P);
    const res = LN.apply(P, name, arg);
    if (res.error) { P = before; msg = { text: res.error, kind: 'err' }; paint(); return; }
    hist.push(before);
    if (!P.open.length) finish();
    else msg = { text: res.info ? res.info + '.' : '', kind: '' };
    paint();
  }
  function finish() {
    const th = levels[lv], term = LN.term(P), k = LN.kernel(th.stmt, term, lemmasFor(lv));
    const ax = k.axioms.length ? k.axioms.join(', ') : 'none';
    if (k.ok && !k.axioms.length) {
      solved.add(lv);
      try { localStorage.setItem('lean:solved', JSON.stringify([...solved])); } catch (e) { /* ignore */ }
    }
    // only a real proof becomes Demo 2's "honest proof", never one that used sorry
    if (lv === 2 && k.ok && !k.axioms.length) { SHARED.zeroAdd = P; SHARED.subs.forEach(f => f()); }
    const next = lv + 1 < levels.length ? ` <button class="lv-next" id="play-next">next level →</button>` : ' That was the last level. 🎉';
    msg = k.axioms.length
      ? { text: `No goals left, but the proof <b>uses sorry</b>. Kernel: ✓ checked in ${k.steps} steps · <span class="mono">#print axioms</span>: <b>${ax}</b>. It isn't a proof yet.`, kind: 'warn' }
      : { text: `<b>Goals accomplished 🎉</b> Kernel: ✓ re-checked the proof term in ${k.steps} steps · axioms: ${ax}.${next}`, kind: 'ok' };
  }

  function paint() {
    const th = levels[lv];
    // levels
    $('#play-levels').innerHTML = levels.map((t, i) => `<button class="chip${i === lv ? ' on' : ''}" role="tab" aria-selected="${i === lv}" data-i="${i}">${solved.has(i) ? '✓ ' : ''}${i + 1} · ${esc(LN.showEq(t.stmt.t))}</button>`).join('');
    // script
    const lines = LN.script(P);
    const head = esc(LN.signature(th));
    $('#play-script').innerHTML = head + '\n' + lines.map(l => {
      const cls = l.open ? (l.id === P.open[0] ? 'lv-hole main' : 'lv-hole') : l.sorry ? 'lv-sorry' : '';
      const pad = l.text.match(/^ */)[0];
      return cls ? `${pad}<span class="${cls}">${esc(l.text.slice(pad.length))}</span>` : esc(l.text);
    }).join('\n');
    // goals
    const n = P.open.length;
    $('#play-goals-head').textContent = n ? `${n} goal${n > 1 ? 's' : ''}` : 'no goals';
    $('#play-goals').innerHTML = n ? P.open.map((id, i) => LV.goalHtml(P.nodes[id].goal, i === 0)).join('')
      : '<div class="lv-done">No goals. 🎉</div>';
    // tactic buttons that depend on the goal
    const g = n ? P.nodes[P.open[0]].goal : null;
    const nats = g ? g.hyps.filter(h => h.nat).map(h => h.name) : [];
    $('#t-ind').innerHTML = nats.map(x => `<button data-x="${x}" title="split into a case for 0 and a case for succ">induction ${x}</button>`).join('');
    const rules = [...(g ? g.hyps.filter(h => h.eq).map(h => ({ name: h.name, eq: LN.showEq(h.eq) })) : []),
      ...lemmasFor(lv).map(name => ({ name, eq: LN.LEMMAS[name].eq }))];
    $('#t-rules').innerHTML = rules.map(r => `<button class="chip" data-rule="${r.name}" title="${esc(r.name + ' : ' + r.eq)}">${esc(r.name)}</button>`).join('');
    $('#t-rev').classList.toggle('on', rev);
    $('#t-rev').setAttribute('aria-pressed', rev);
    $$('#play .lv-tactics button').forEach(b => { if (!['t-undo', 't-restart', 't-rev'].includes(b.id)) b.disabled = !n; });
    $('#t-undo').disabled = !hist.length;
    const m = $('#play-msg');
    m.className = 'readout lv-msg ' + msg.kind;
    m.innerHTML = msg.text || (n ? `Main goal: <span class="mono">${esc(LN.showEq(g.t))}</span>. Rules available to <b>rw</b>: hover one to see what it says.` : '');
    const nx = $('#play-next');
    if (nx) nx.onclick = () => start(lv + 1);
    upTerm(); upTex();
  }

  $('#play-levels').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) start(+b.dataset.i); });
  $('#t-rfl').onclick = () => act('rfl');
  $('#t-sorry').onclick = () => act('sorry');
  $('#t-ind').addEventListener('click', e => { const b = e.target.closest('[data-x]'); if (b) act('induction', { x: b.dataset.x }); });
  $('#t-rules').addEventListener('click', e => {
    const b = e.target.closest('[data-rule]');
    if (!b) return;
    act('rw', { rule: b.dataset.rule, rev });
    rev = false; paint();
  });
  $('#t-rev').onclick = () => { rev = !rev; paint(); };
  $('#t-undo').onclick = () => { if (hist.length) { P = hist.pop(); msg = { text: 'undone', kind: '' }; paint(); } };
  $('#t-restart').onclick = () => start(lv);

  const termPanel = $('#play-term-panel');
  const upTerm = () => { if (termPanel.open) $('#play-term').innerHTML = LN.showTerm(LN.term(P)); };
  termPanel.addEventListener('toggle', upTerm);
  const upTex = mathUpdater('play', () => {
    tex($('#play-tex'), `\\frac{P(0) \\qquad \\forall d,\\ P(d) \\to P(\\operatorname{succ} d)}{\\forall n,\\ P(n)}`);
    // P is the statement induction splits: the goal at the induction step above the main goal (or any
    // induction, once the proof is done). With no induction yet, the main goal and its last number.
    const parent = {};
    for (const nd of Object.values(P.nodes)) for (const k of nd.kids) parent[k] = nd.id;
    let ind = null;
    for (let id = P.open.length ? parent[P.open[0]] : undefined; id !== undefined && !ind; id = parent[id])
      if (P.nodes[id].tac.name === 'induction') ind = P.nodes[id];
    if (!ind && !P.open.length) ind = Object.values(P.nodes).find(nd => nd.tac && nd.tac.name === 'induction');
    const g = ind ? ind.goal : P.open.length ? P.nodes[P.open[0]].goal : P.nodes[P.root].goal;
    const x = ind ? ind.tac.arg.x : g.hyps.filter(h => h.nat).map(h => h.name).slice(-1)[0];
    const s = LN.showEq(g.t).replace(/succ/g, '\\operatorname{succ}');
    tex($('#play-tex2'), x ? `P(${x}) \\;:=\\; ${s}` : `\\text{no variable here: } ${s} \\text{ has nothing to induct on}`);
  });
  // the Python drawer gets the current goal's two sides as nested tuples
  const tup = t => t.k === 'z' ? ['0'] : t.k === 's' ? ['succ', tup(t.a)] : t.k === '+' ? ['+', tup(t.a), tup(t.b)] : ['var', t.n];
  PYHOOKS.play = {
    inject: () => {
      const g = P.open.length ? P.nodes[P.open[0]].goal : P.nodes[P.root].goal;
      return { lhs: tup(g.t.l), rhs: tup(g.t.r) };
    },
    prelude: 'def _tup(x):\n    return tuple(_tup(v) if isinstance(v, list) else v for v in x)\nlhs = _tup(lhs); rhs = _tup(rhs)',
  };
  start(0);
})();

// ---------- Demo 2: try to fool the kernel ----------
(() => {
  const root = $('#fool');
  if (!root) return;
  const th = LN.LEVELS[2];
  const sig = LN.signature(th);
  function honest() {
    const P = SHARED.zeroAdd || LV.build(th, LV.PROOF_ZERO_ADD);
    return { P, term: LN.term(P), mine: !!SHARED.zeroAdd };
  }
  const ATTEMPTS = [
    {
      key: 'honest', label: 'an honest proof',
      code: () => { const h = honest(); return sig + '\n' + LN.script(h.P).map(l => l.text).join('\n') + (h.mine ? '\n-- (yours, from Demo 1)' : ''); },
      tactics: 'no goals', term: () => honest().term,
    },
    {
      key: 'buggy', label: 'a buggy tactic',
      code: () => sig + '\n  auto!   -- a tactic with a bug: it "proves" anything with rfl',
      tactics: 'no goals 🎉 (it says)', term: () => ({ k: 'rfl' }),
    },
    {
      key: 'tamper', label: 'a tampered term',
      code: () => 'theorem zero_add (n : ℕ) :\n    0 + n = n :=\n  Nat.rec\n    rfl\n    (fun d ih =>\n      ((add_succ 0 d).symm ▸\n        (ih ▸ rfl)))   -- ← was ih.symm\n    n',
      tactics: '(no tactics: a hand-written term)',
      term: () => { const t = LN.term(LV.build(th, LV.PROOF_ZERO_ADD)); flip(t); return t; },
    },
    {
      key: 'sorry', label: 'sorry',
      code: () => sig + '\n  sorry',
      tactics: "warning: declaration uses 'sorry'", term: () => ({ k: 'sorry' }),
    },
    {
      key: 'axiom', label: 'a new axiom',
      code: () => 'axiom cheat (n : ℕ) : 0 + n = n\n\n' + sig + '\n  exact cheat n',
      tactics: 'no goals', term: () => ({ k: 'axiom', name: 'cheat' }),
    },
  ];
  // flip the direction of the innermost rewrite with a hypothesis, the kind of one-character edit a term can't survive
  function flip(t) {
    if (!t || typeof t !== 'object') return false;
    if (t.k === 'rw' && !LN.LEMMAS[t.rule]) { t.rev = !t.rev; return true; }
    for (const k of ['body', 'zero', 'succ']) if (flip(t[k])) return true;
    return false;
  }
  let cur = 'honest';
  $('#fool-pick').insertAdjacentHTML('beforeend', ATTEMPTS.map(a => `<button class="chip" data-k="${a.key}">${a.label}</button>`).join(''));
  $('#fool-pick').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) { cur = b.dataset.k; paint(); } });
  function paint() {
    const a = ATTEMPTS.find(x => x.key === cur);
    $$('#fool-pick [data-k]').forEach(b => b.classList.toggle('on', b.dataset.k === cur));
    $('#fool-code').textContent = a.code();
    // when zero_add is being proved, only the two lines of the definition of + exist
    const k = LN.kernel(th.stmt, a.term(), ['add_zero', 'add_succ']);
    const ax = k.axioms.length ? k.axioms.join(', ') : `'${th.name}' does not depend on any axioms`;
    const verdict = !k.ok ? `<div class="lv-v no"><b>✗ kernel rejects it</b><br>${esc(k.error)}</div>`
      : k.axioms.length ? `<div class="lv-v warn"><b>✓ kernel accepts it…</b><br>but it depends on <b>${esc(k.axioms.join(', '))}</b>: nothing was proved.</div>`
      : `<div class="lv-v ok"><b>✓ kernel accepts it</b><br>checked in ${k.steps} steps.</div>`;
    $('#fool-out').innerHTML = `<div class="lv-row"><span class="small">tactics say</span> ${esc(a.tactics)}</div>${verdict}
      <div class="lv-row"><span class="small">#print axioms</span> <span class="mono">${esc(k.ok ? ax : '(not reached)')}</span></div>`;
    upTrace(k);
  }
  const panel = $('details[data-mat="fool"]');
  let lastK = null;
  const upTrace = k => {
    lastK = k || lastK;
    if (!panel.open || !lastK) return;
    $('#fool-trace').innerHTML = lastK.trace.map((s, i) => {
      const bad = !lastK.ok && i === lastK.trace.length - 1;
      return `<li class="${bad ? 'bad' : ''}"><span class="mono">${esc(s.term)}</span> must prove <span class="mono">${esc(s.goal)}</span>${bad ? ' <b class="teal">✗</b>' : ''}</li>`;
    }).join('');
  };
  panel.addEventListener('toggle', () => upTrace());
  SHARED.subs.push(() => { if (cur === 'honest' || cur === 'tamper') paint(); });
  paint();
})();

// ---------- Demo 3: a model searches, Lean checks ----------
(() => {
  const root = $('#search');
  if (!root) return;
  const THMS = [
    { th: LN.LEVELS[2], lemmas: ['add_zero', 'add_succ'] },
    { th: LN.LEVELS[4], lemmas: ['add_zero', 'add_succ', 'zero_add', 'succ_add'] },
    { th: LN.theorem('add_assoc', ['a', 'b', 'c'], 'a + b + c = a + (b + c)'), lemmas: ['add_zero', 'add_succ', 'zero_add', 'succ_add', 'add_comm'] },
  ];
  let ti = 1, mode = 'tree', skill = 0.8, seed = 1;
  let R = null, shown = 0, timer = null, sel = -1;
  let W = null, wShown = 0;   // whole-proof attempts
  const BUDGET = 240, MAXTRIES = 200;

  $('#s-thms').innerHTML = THMS.map((t, i) => `<button class="chip${i === ti ? ' on' : ''}" data-i="${i}">${esc(LN.showEq(t.th.stmt.t))}</button>`).join('');
  $('#s-thms').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) { ti = +b.dataset.i; reset(); } });
  $$('#search [data-mode]').forEach(b => b.onclick = () => { mode = b.dataset.mode; reset(); });
  $('#s-skill').oninput = e => { skill = +e.target.value; $('#s-skill-v').textContent = skill.toFixed(2); reset(); };
  $('#s-seed').onclick = () => { seed++; reset(); };
  $('#s-reset').onclick = () => reset();
  $('#s-step').onclick = () => { stop(); advance(); };
  $('#s-run').onclick = () => { if (timer) stop(); else run(); };

  function compute() {
    const T = THMS[ti];
    R = LN.search(T.th, { lemmas: T.lemmas, skill, seed, budget: BUDGET });
    W = [];
    for (let k = 0; k < MAXTRIES; k++) {
      const s = LN.sampleProof(T.th, { lemmas: T.lemmas, skill, seed: seed * 1000 + k });
      W.push(s);
      if (s.ok) break;
    }
  }
  function reset() {
    stop(); compute(); shown = 0; wShown = 0; sel = -1;
    $$('#s-thms [data-i]').forEach(b => b.classList.toggle('on', +b.dataset.i === ti));
    $$('#search [data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
    $('#s-tree').hidden = mode !== 'tree';
    $('#s-whole').hidden = mode !== 'whole';
    stats = null;
    // start with something to look at: the first state already expanded, or the first whole proof tried
    if (mode === 'tree') { const e0 = R.events[0].expand; while (shown < R.events.length && R.events[shown].expand === e0) shown++; }
    else wShown = 1;
    paint();
  }
  function done() { return mode === 'tree' ? shown >= R.events.length : wShown >= W.length; }
  // one step: tree search expands one state (up to 4 Lean calls); whole proofs make one attempt
  function advance() {
    if (done()) return false;
    if (mode === 'tree') {
      const e0 = R.events[shown].expand;
      while (shown < R.events.length && R.events[shown].expand === e0) shown++;
    } else wShown++;
    paint();
    return !done();
  }
  function run() {
    $('#s-run').textContent = '⏸ pause';
    const tick = () => { if (!advance()) { stop(); return; } timer = setTimeout(tick, reduceMotion() ? 0 : mode === 'tree' ? 160 : 90); };
    if (reduceMotion()) { while (advance()); stop(); return; }
    tick();
  }
  function stop() { clearTimeout(timer); timer = null; $('#s-run').textContent = '⏩ run'; }

  // ----- the tree -----
  function layout(nodes, visible) {
    const kids = {};
    nodes.forEach(n => { if (n.parent >= 0 && visible.has(n.id)) (kids[n.parent] = kids[n.parent] || []).push(n.id); });
    const pos = {};
    let leaf = 0, maxD = 0;
    (function place(id, d) {
      maxD = Math.max(maxD, d);
      const ks = kids[id] || [];
      if (!ks.length) { pos[id] = { x: leaf++, y: d }; return; }
      ks.forEach(k => place(k, d + 1));
      pos[id] = { x: (pos[ks[0]].x + pos[ks[ks.length - 1]].x) / 2, y: d };
    })(0, 0);
    return { pos, leaves: Math.max(1, leaf), maxD };
  }
  function pathTo(id) { const s = new Set(); while (id >= 0) { s.add(id); id = R.nodes[id].parent; } return s; }

  function paintTree() {
    const svg = $('#s-tree');
    const visible = new Set([0, ...R.events.slice(0, shown).map(e => e.node)]);
    const { pos, leaves, maxD } = layout(R.nodes, visible);
    const w = Math.max(320, svg.clientWidth || 640), rowH = 30, h = Math.max(4, maxD + 1) * rowH + 24;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.style.height = h + 'px';
    const sx = x => 14 + (leaves === 1 ? (w - 28) / 2 : x * (w - 28) / (leaves - 1));
    const sy = y => 14 + y * rowH;
    const foundShown = R.found >= 0 && visible.has(R.found);
    const path = foundShown ? pathTo(R.found) : sel >= 0 ? pathTo(sel) : new Set();
    let edges = '', dots = '';
    for (const id of visible) {
      const n = R.nodes[id], p = pos[id];
      if (n.parent >= 0) {
        const q = pos[n.parent], on = path.has(id);
        edges += `<path d="M${sx(q.x).toFixed(1)},${sy(q.y)} L${sx(p.x).toFixed(1)},${sy(p.y)}" class="${on ? (foundShown ? 'e-found' : 'e-sel') : n.status === 'fail' ? 'e-fail' : 'e'}"/>`;
      }
      const x = sx(p.x).toFixed(1), y = sy(p.y);
      const cls = n.status === 'done' ? 'n-done' : n.status === 'fail' ? 'n-fail' : n.status === 'dup' ? 'n-dup' : n.status === 'expanded' || id === 0 ? (path.has(id) && foundShown ? 'n-path' : 'n-exp') : 'n-open';
      const shape = n.status === 'fail'
        ? `<path d="M${x - 3.5},${y - 3.5} l7,7 M${x - 3.5},${y + 3.5} l7,-7" class="${cls}"/>`
        : `<circle cx="${x}" cy="${y}" r="${n.status === 'done' ? 7 : id === sel ? 6 : 4.5}" class="${cls}${id === sel ? ' sel' : ''}"/>`;
      dots += `<g data-id="${id}">${shape}<circle cx="${x}" cy="${y}" r="10" class="hit"/></g>`;
    }
    svg.innerHTML = `<g>${edges}</g><g>${dots}</g>`;
  }
  // hover or tap a dot: show the tactic that led there and the state it reached
  function card(id) {
    if (id < 0) {
      $('#s-card').innerHTML = mode === 'tree' ? '<span class="muted">Hover or tap a dot to see its goal.</span>' : '';
      return;
    }
    const n = R.nodes[id];
    const tacs = [];
    for (let i = id; i > 0; i = R.nodes[i].parent) tacs.unshift(LN.tacText(R.nodes[i].tac.name, R.nodes[i].tac.arg).replace(' with', ''));
    const path = tacs.length ? tacs.map(esc).join(' <span class="muted">›</span> ') : '<span class="muted">(start)</span>';
    let body;
    if (n.status === 'fail') body = `<span class="teal"><b>✗ Lean:</b></span> ${n.error}`;
    else if (n.status === 'done') body = '<b class="red">✓ no goals: proof found</b>';
    else {
      const gs = n.P.open.map(o => n.P.nodes[o].goal);
      body = `${n.status === 'dup' ? '<span class="muted">(already seen this state, skipped)</span> ' : ''}${gs.length} goal${gs.length > 1 ? 's' : ''}: <span class="mono">⊢ ${esc(LN.showEq(gs[0].t))}</span>${gs.length > 1 ? ' …' : ''}`;
    }
    $('#s-card').innerHTML = `<div class="mono lv-path">${path}</div><div>${body}${n.p ? ` <span class="muted">· model gave this step ${(n.p * 100).toFixed(0)}%</span>` : ''}</div>`;
  }
  const tree = $('#s-tree');
  const pickDot = e => { const g = e.target.closest('[data-id]'); return g ? +g.dataset.id : -1; };
  tree.addEventListener('mouseover', e => { const id = pickDot(e); if (id >= 0) card(id); });
  tree.addEventListener('click', e => { const id = pickDot(e); sel = id === sel ? -1 : id; paintTree(); card(sel); });
  tree.addEventListener('mouseleave', () => card(sel));

  // ----- whole proofs -----
  function paintWhole() {
    const rows = W.slice(Math.max(0, wShown - 12), wShown).map((s, i, arr) => {
      const k = wShown - arr.length + i + 1;
      const chips = s.steps.map(st => `<span class="lv-tac ${st.error ? 'no' : ''}">${esc(LN.tacText(st.tac.name, st.tac.arg).replace(' with', ''))}</span>`).join('');
      const v = s.ok ? '<b class="red">✓</b>' : '<b class="teal">✗</b>';
      return `<div class="lv-try ${s.ok ? 'ok' : ''}"><span class="n">#${k}</span>${v}<span class="lv-tacs">${chips}${!s.ok && s.failAt === s.steps.length ? '<span class="lv-tac out">… ran out of steps</span>' : ''}</span></div>`;
    });
    $('#s-whole').innerHTML = rows.length ? (wShown > 12 ? `<div class="small muted">… ${wShown - 12} earlier tries</div>` : '') + rows.join('')
      : '<div class="small muted">Press ▶ step: the model writes a whole proof, then Lean checks it.</div>';
  }

  // over 20 seeds, how many Lean calls each style needs at this skill (for the readout and the Python drawer)
  let stats = null;
  function getStats() {
    if (stats) return stats;
    const T = THMS[ti], tree = [];
    let ok = 0;
    for (let s = 1; s <= 20; s++) { const r = LN.search(T.th, { lemmas: T.lemmas, skill, seed: 100 + s, budget: BUDGET }); tree.push(r.found >= 0 ? r.calls : BUDGET); }
    for (let s = 0; s < 400; s++) if (LN.sampleProof(T.th, { lemmas: T.lemmas, skill, seed: 50000 + s }).ok) ok++;
    const med = a => { const b = [...a].sort((x, y) => x - y); return (b[9] + b[10]) / 2; };
    stats = { tree, treeMed: med(tree), treeFail: tree.filter(c => c >= BUDGET).length, p: ok / 400 };
    return stats;
  }

  function paint() {
    if (mode === 'tree') {
      paintTree();
      const calls = shown ? R.events[shown - 1].calls : 0;
      const found = R.found >= 0 && shown >= R.events.length;
      const fails = R.events.slice(0, shown).filter(e => R.nodes[e.node].status === 'fail').length;
      let t = `Lean calls: <b>${calls}</b> · rejected: <b class="teal">${fails}</b>`;
      if (found) {
        const tacs = [];
        for (let i = R.found; i > 0; i = R.nodes[i].parent) tacs.unshift(LN.tacText(R.nodes[i].tac.name, R.nodes[i].tac.arg).replace(' with', ''));
        t += ` · <b class="red">proof found</b>: <span class="mono">${tacs.map(esc).join(' › ')}</span>`;
      } else if (done()) t += ` · <b>budget of ${BUDGET} calls used up, no proof</b>`;
      $('#s-read').innerHTML = t;
      if (sel < 0) card(-1);
    } else {
      paintWhole();
      const last = W[wShown - 1];
      let t = `Lean calls: <b>${wShown}</b> (one per whole proof)`;
      if (last && last.ok) t += ` · <b class="red">proof found on try ${wShown}</b>`;
      else if (done()) t += ` · <b>${MAXTRIES} tries, no proof</b>`;
      $('#s-read').innerHTML = t;
      $('#s-card').innerHTML = '';
    }
    if (done()) {
      const S = getStats();
      const exp = S.p > 0 ? `about ${Math.round(1 / S.p)}` : `more than ${400}`;
      $('#s-read').innerHTML += `<br><span class="muted">Over 20 seeds at this skill: tree search needs a median of <b>${S.treeMed}</b> calls${S.treeFail ? ` (${S.treeFail} ran out)` : ''}; whole proofs work ${(S.p * 100).toFixed(1)}% of the time, so ${exp} tries.</span>`;
    }
    upTex();
  }

  const upTex = mathUpdater('search', () => {
    let path = [];
    if (mode === 'tree' && R) {
      let id = sel >= 0 ? sel : R.found >= 0 && shown >= R.events.length ? R.found : -1;
      for (; id > 0; id = R.nodes[id].parent) path.unshift(R.nodes[id]);
    }
    if (path.length) {
      const terms = path.map(n => `\\log ${num(n.p)}`).join(' + ');
      tex($('#s-tex'), `\\text{score}(s) = \\sum_{\\text{steps}} \\log p(\\text{tactic}) = ${terms} = ${num(path[path.length - 1].logp)}`);
    } else tex($('#s-tex'), `\\text{score}(s) = \\sum_{\\text{steps to } s} \\log p(\\text{tactic} \\mid \\text{goal})`);
    const S = getStats(), p = S.p;
    tex($('#s-tex2'), `p = ${num(p, 3)}, \\quad \\text{pass@}k = 1 - (1 - p)^k, \\quad \\mathbb{E}[\\text{tries}] = \\frac{1}{p} ${p > 0 ? '= ' + num(1 / p, 1) : '= \\infty'}`);
  });
  PYHOOKS.search = {
    inject: () => { const S = getStats(); return { theorem: THMS[ti].th.name, skill, p_whole: S.p, tree_calls: S.tree }; },
  };

  let resizeT = null;
  window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if (mode === 'tree') paintTree(); }, 120); });
  reset();
})();

// ---------- typeset the static inline math (\( … \)) in the prose and drawers ----------
(() => {
  const go = () => window.renderMathInElement && window.renderMathInElement(document.body, {
    delimiters: [{ left: '\\(', right: '\\)', display: false }],
    ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'], throwOnError: false,
  });
  if (window.renderMathInElement) go(); else window.addEventListener('load', go);
})();
