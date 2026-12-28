// Lean: proofs a computer can check. The toy prover, no DOM. Every demo in demos.js uses it, and it also
// loads in Node (module.exports at the end), so the claims in the text can be checked by a script.
//
// Three layers, like Lean itself:
//   1. terms: natural numbers built from 0, succ and +, and equations between them;
//   2. tactics (rfl, rw, induction, sorry): they work on goals and, as a side effect, write a proof term;
//   3. the kernel: a separate, much smaller checker that reads only the statement and the proof term.
// Tactics may be buggy; the kernel is the only part we have to trust.

const LN = (() => {
  // ---------- terms ----------
  // {k:'z'} zero · {k:'s', a} succ a · {k:'+', a, b} a + b · {k:'v', n} a variable · {k:'?', n} a lemma's pattern variable
  const Z = { k: 'z' };
  const S = a => ({ k: 's', a });
  const ADD = (a, b) => ({ k: '+', a, b });
  const V = n => ({ k: 'v', n });

  function eqT(x, y) {
    if (x.k !== y.k) return false;
    if (x.k === 'z') return true;
    if (x.k === 's') return eqT(x.a, y.a);
    if (x.k === '+') return eqT(x.a, y.a) && eqT(x.b, y.b);
    return x.n === y.n;
  }
  const size = t => t.k === 's' ? 1 + size(t.a) : t.k === '+' ? 1 + size(t.a) + size(t.b) : 1;
  const hasVar = (t, n) => t.k === 'v' ? t.n === n : t.k === 's' ? hasVar(t.a, n) : t.k === '+' ? hasVar(t.a, n) || hasVar(t.b, n) : false;
  const subst = (t, n, u) => t.k === 'v' ? (t.n === n ? u : t) : t.k === 's' ? S(subst(t.a, n, u)) : t.k === '+' ? ADD(subst(t.a, n, u), subst(t.b, n, u)) : t;
  const eqHas = (e, n) => hasVar(e.l, n) || hasVar(e.r, n);
  const eqSubst = (e, n, u) => ({ l: subst(e.l, n, u), r: subst(e.r, n, u) });

  // ---------- parsing: "succ a + b = succ (a + b)", numerals become succ chains ----------
  function parseTerm(src, patternVars = []) {
    const toks = src.match(/\d+|[A-Za-z_][A-Za-z_0-9']*|[()+]/g) || [];
    let i = 0;
    const peek = () => toks[i], next = () => toks[i++];
    function atom() {
      const t = next();
      if (t === '(') { const e = expr(); if (next() !== ')') throw new Error('expected )'); return e; }
      if (/^\d+$/.test(t)) { let e = Z; for (let j = 0; j < +t; j++) e = S(e); return e; }
      if (t === 'succ') return S(atom());
      if (/^[A-Za-z_]/.test(t)) return patternVars.includes(t) ? { k: '?', n: t } : V(t);
      throw new Error('unexpected ' + t);
    }
    function expr() { let e = atom(); while (peek() === '+') { next(); e = ADD(e, atom()); } return e; }
    const e = expr();
    if (i < toks.length) throw new Error('trailing ' + toks[i]);
    return e;
  }
  function parseEq(src, patternVars = []) {
    const [l, r] = src.split('=');
    return { l: parseTerm(l, patternVars), r: parseTerm(r, patternVars) };
  }

  // ---------- printing, the way Lean's goal view shows it ----------
  function numeral(t) { let n = 0; while (t.k === 's') { n++; t = t.a; } return t.k === 'z' ? n : -1; }
  function show(t, ctx = 'top') {
    const n = numeral(t);
    if (n >= 0) return String(n);
    if (t.k === 'v' || t.k === '?') return t.n;
    if (t.k === 's') { const s = 'succ ' + show(t.a, 'arg'); return ctx === 'arg' ? `(${s})` : s; }
    // + is left-associative: a + b + c is (a + b) + c, so only a right-hand sum needs brackets
    const s = show(t.a, 'left') + ' + ' + show(t.b, 'right');
    return ctx === 'right' || ctx === 'arg' ? `(${s})` : s;
  }
  const showEq = e => show(e.l) + ' = ' + show(e.r);

  // ---------- evaluation: what "definitionally equal" means here ----------
  // Nat.add is defined by recursion on its second argument:  a + 0 = a,  a + succ b = succ (a + b).
  // So + computes only when its right side starts with 0 or succ. 0 + n is stuck: n is a variable.
  function whnfNorm(t) {
    if (t.k === 's') return S(whnfNorm(t.a));
    if (t.k !== '+') return t;
    const a = whnfNorm(t.a), b = whnfNorm(t.b);
    if (b.k === 'z') return a;
    if (b.k === 's') return S(whnfNorm(ADD(a, b.a)));
    return ADD(a, b);
  }
  const defeq = (x, y) => eqT(whnfNorm(x), whnfNorm(y));

  // ---------- lemmas: name, pattern variables, statement ----------
  const LEMMAS = {
    add_zero: { vars: ['a'], eq: 'a + 0 = a', def: true, doc: 'the definition of +, first line' },
    add_succ: { vars: ['a', 'b'], eq: 'a + succ b = succ (a + b)', def: true, doc: 'the definition of +, second line' },
    zero_add: { vars: ['n'], eq: '0 + n = n' },
    succ_add: { vars: ['a', 'b'], eq: 'succ a + b = succ (a + b)' },
    add_comm: { vars: ['a', 'b'], eq: 'a + b = b + a' },
    add_assoc: { vars: ['a', 'b', 'c'], eq: 'a + b + c = a + (b + c)' },
  };
  for (const [name, L] of Object.entries(LEMMAS)) { L.name = name; L.pat = parseEq(L.eq, L.vars); }

  // match a pattern against a term, extending the substitution σ (pattern var -> term)
  function match(p, t, σ) {
    if (p.k === '?') {
      if (σ[p.n]) return eqT(σ[p.n], t) ? σ : null;
      return { ...σ, [p.n]: t };
    }
    if (p.k !== t.k) return null;
    if (p.k === 'z') return σ;
    if (p.k === 'v') return p.n === t.n ? σ : null;
    if (p.k === 's') return match(p.a, t.a, σ);
    const σ1 = match(p.a, t.a, σ);
    return σ1 && match(p.b, t.b, σ1);
  }
  const inst = (p, σ) => p.k === '?' ? σ[p.n] : p.k === 's' ? S(inst(p.a, σ)) : p.k === '+' ? ADD(inst(p.a, σ), inst(p.b, σ)) : p;
  // every subterm, outermost first, reading left to right
  function* subterms(t) { yield t; if (t.k === 's') yield* subterms(t.a); if (t.k === '+') { yield* subterms(t.a); yield* subterms(t.b); } }
  // replace every occurrence of `from` by `to`
  const replaceAll = (t, from, to) => eqT(t, from) ? to : t.k === 's' ? S(replaceAll(t.a, from, to)) : t.k === '+' ? ADD(replaceAll(t.a, from, to), replaceAll(t.b, from, to)) : t;

  // a rule is a lemma or an equation hypothesis; returns {lhs, rhs} patterns and its pattern vars
  function ruleOf(goal, name, rev) {
    let pat, vars;
    if (LEMMAS[name]) { pat = LEMMAS[name].pat; vars = LEMMAS[name].vars; }
    else {
      const h = goal.hyps.find(h => h.name === name && h.eq);
      if (!h) return null;
      pat = h.eq; vars = [];
    }
    return { lhs: rev ? pat.r : pat.l, rhs: rev ? pat.l : pat.r, vars };
  }

  // ---------- goals and tactics ----------
  // goal: { hyps: [{name, nat:true} | {name, eq}], t: {l, r} }
  // A tactic takes a goal and returns { goals: [new goals], term: (child terms) => proof term } or { error }.
  function fresh(goal, base) {
    const taken = new Set(goal.hyps.map(h => h.name));
    for (const b of base) if (!taken.has(b)) return b;
    for (let i = 2; ; i++) if (!taken.has(base[0] + i)) return base[0] + i;
  }

  const TACTICS = {
    rfl(goal) {
      if (defeq(goal.t.l, goal.t.r)) return { goals: [], term: () => ({ k: 'rfl' }) };
      return { error: `rfl failed: the left side <code>${show(goal.t.l)}</code> does not compute to the right side <code>${show(goal.t.r)}</code>. They aren't equal just by running the definition of +.` };
    },
    rw(goal, { rule, rev = false }) {
      const R = ruleOf(goal, rule, rev);
      if (!R) return { error: `unknown rule <code>${rule}</code>` };
      // find the first subterm the rule's left side matches, fix its variables, then rewrite every copy of it
      let σ = null;
      for (const side of [goal.t.l, goal.t.r]) {
        for (const u of subterms(side)) { σ = match(R.lhs, u, {}); if (σ) break; }
        if (σ) break;
      }
      const pretty = (rev ? '← ' : '') + rule;
      if (!σ) return { error: `rw [${pretty}] failed: did not find <code>${show(R.lhs)}</code> anywhere in the goal.` };
      const from = inst(R.lhs, σ), to = inst(R.rhs, σ);
      const t = { l: replaceAll(goal.t.l, from, to), r: replaceAll(goal.t.r, from, to) };
      const args = R.vars.map(v => σ[v]);
      const step = { rule, rev, args };
      // like Lean, rw closes the goal by itself when both sides end up the same
      if (eqT(t.l, t.r)) return { goals: [], term: () => ({ k: 'rw', ...step, body: { k: 'rfl' } }), info: 'closed by rfl after rewriting' };
      return { goals: [{ hyps: goal.hyps, t }], term: ([b]) => ({ k: 'rw', ...step, body: b }) };
    },
    induction(goal, { x }) {
      const h = goal.hyps.find(h => h.name === x && h.nat);
      if (!h) return { error: `induction ${x} failed: there is no number <code>${x}</code> here.` };
      if (goal.hyps.some(h => h.eq && eqHas(h.eq, x))) return { error: `induction ${x}: a hypothesis mentions <code>${x}</code>. Real Lean would carry it along; this toy doesn't, so pick another variable.` };
      const d = fresh(goal, x === 'n' ? ['d', 'k', 'm'] : ['d', 'k', 'm', 'e']);
      const ih = fresh(goal, ['ih', 'ih₂', 'ih₃']);
      const rest = goal.hyps.filter(h => h.name !== x);
      const zero = { hyps: rest, t: eqSubst(goal.t, x, Z) };
      const succ = { hyps: [...rest, { name: d, nat: true }, { name: ih, eq: eqSubst(goal.t, x, V(d)) }], t: eqSubst(goal.t, x, S(V(d))) };
      return { goals: [zero, succ], names: { d, ih }, term: ([z, s]) => ({ k: 'rec', x, d, ih, zero: z, succ: s }) };
    },
    sorry() { return { goals: [], term: () => ({ k: 'sorry' }), info: 'sorry: goal skipped, not proved' }; },
  };

  // ---------- a proof in progress: a tree of goals, each closed by one tactic ----------
  // node: { id, goal, tac: null | {name, arg, names}, kids: [node ids], term builder }
  function newProof(stmt) {
    const nodes = {};
    let next = 0;
    const add = goal => { const id = next++; nodes[id] = { id, goal, tac: null, kids: [] }; return id; };
    const root = add(stmt);
    return { nodes, root, open: [root], add, log: [] };
  }
  function cloneProof(P) {
    const nodes = {};
    for (const [k, n] of Object.entries(P.nodes)) nodes[k] = { ...n, kids: [...n.kids] };
    let next = Object.keys(nodes).length;
    const add = goal => { const id = next++; nodes[id] = { id, goal, tac: null, kids: [] }; return id; };
    return { nodes, root: P.root, open: [...P.open], add, log: [...P.log] };
  }
  // run a tactic on the first open goal (Lean's "main goal"); returns {ok, error, info}
  function apply(P, name, arg = {}) {
    if (!P.open.length) return { error: 'no goals left' };
    const id = P.open[0], node = P.nodes[id];
    const res = TACTICS[name](node.goal, arg);
    if (res.error) return { error: res.error };
    const kids = res.goals.map(g => P.add(g));
    node.tac = { name, arg, names: res.names, term: res.term };
    node.kids = kids;
    P.open = [...kids, ...P.open.slice(1)];
    P.log.push({ name, arg });
    return { ok: true, info: res.info, closed: kids.length === 0 };
  }
  const tacText = (name, arg = {}) =>
    name === 'rw' ? `rw [${arg.rev ? '← ' : ''}${arg.rule}]` : name === 'induction' ? `induction ${arg.x} with` : name;

  // the proof script, as Lean would show it
  function script(P) {
    const lines = [];
    function walk(id, ind) {
      const n = P.nodes[id], pad = '  '.repeat(ind);
      if (!n.tac) { lines.push({ text: pad + '_', open: true, id }); return; }
      if (n.tac.name === 'induction') {
        lines.push({ text: pad + tacText('induction', n.tac.arg), id });
        lines.push({ text: pad + '| zero =>', id: n.kids[0] });
        walk(n.kids[0], ind + 2);
        lines.push({ text: pad + `| succ ${n.tac.names.d} ${n.tac.names.ih} =>`, id: n.kids[1] });
        walk(n.kids[1], ind + 2);
        return;
      }
      lines.push({ text: pad + tacText(n.tac.name, n.tac.arg), id, sorry: n.tac.name === 'sorry' });
      for (const k of n.kids) walk(k, ind);
    }
    walk(P.root, 1);
    return lines;
  }

  // the proof term the tactics wrote: a tree with holes (?_) where goals are still open
  function term(P, id = P.root) {
    const n = P.nodes[id];
    if (!n.tac) return { k: 'hole', id };
    return n.tac.term(n.kids.map(k => term(P, k)));
  }
  // print a term in (lightly simplified) Lean notation; holes in <mark>
  function showTerm(t, ind = 0, html = true) {
    const pad = '  '.repeat(ind);
    const H = s => html ? s.replace(/&/g, '&amp;').replace(/</g, '&lt;') : s;
    switch (t.k) {
      case 'hole': return html ? '<mark>?_</mark>' : '?_';
      case 'rfl': return 'rfl';
      case 'sorry': return html ? '<b class="red">sorry</b>' : 'sorry';
      case 'axiom': return t.name;
      case 'rw': {
        const args = t.args.map(a => ' ' + (/\s/.test(show(a)) ? `(${show(a)})` : show(a))).join('');
        const h = `${t.rule}${H(args)}`;
        return `(${t.rev ? h + ' ▸' : (args ? '(' + h + ')' : h) + '.symm ▸'} ${showTerm(t.body, ind, html)})`;
      }
      case 'rec':
        return `Nat.rec\n${pad}  ${showTerm(t.zero, ind + 1, html)}\n${pad}  (fun ${t.d} ${t.ih} =>\n${pad}    ${showTerm(t.succ, ind + 2, html)})\n${pad}  ${t.x}`;
    }
    return '?';
  }

  // ---------- the kernel: checks a finished term against the statement, and nothing else ----------
  // It doesn't know about tactics. It walks the term, computes what each piece must prove, and checks the leaves.
  // ctx: names in scope -> 'nat' or an equation. env: the lemmas already proved (default: all of them), so a
  // proof can't lean on a lemma that is itself proved from this one. Returns { ok, steps, axioms, error }.
  function kernel(stmt, t, env = Object.keys(LEMMAS)) {
    const out = { ok: true, steps: 0, axioms: new Set(), error: '', trace: [] };
    const fail = msg => { if (out.ok) { out.ok = false; out.error = msg; } return false; };
    const label = t => t.k === 'rw' ? (t.rev ? `${t.rule}${t.args.length ? ' …' : ''} ▸` : `(${t.rule}${t.args.length ? ' …' : ''}).symm ▸`) : t.k === 'rec' ? 'Nat.rec on ' + t.x : t.k === 'axiom' ? t.name : t.k === 'hole' ? '?_' : t.k;
    function check(t, ctx, target) {
      out.steps++;
      out.trace.push({ term: label(t), goal: showEq(target) });
      switch (t.k) {
        case 'rfl': // Eq.refl: both sides must compute to the same thing
          return defeq(target.l, target.r) || fail(`rfl does not prove ${showEq(target)}`);
        case 'sorry': out.axioms.add('sorryAx'); return true;
        case 'axiom': out.axioms.add(t.name); return true;
        case 'rw': { // h ▸ body: body proves the target with h's left side replaced by its right side
          let eq;
          if (LEMMAS[t.rule]) {
            if (!env.includes(t.rule)) return fail(`unknown constant ${t.rule}: it isn't proved yet`);
            const L = LEMMAS[t.rule], σ = {};
            if (t.args.length !== L.vars.length) return fail('wrong number of arguments for ' + t.rule);
            L.vars.forEach((v, i) => { σ[v] = t.args[i]; });
            eq = { l: inst(L.pat.l, σ), r: inst(L.pat.r, σ) };
          } else {
            eq = ctx[t.rule];
            if (!eq || eq === 'nat') return fail(`${t.rule} is not a hypothesis in scope`);
          }
          const [from, to] = t.rev ? [eq.r, eq.l] : [eq.l, eq.r];
          const next = { l: replaceAll(target.l, from, to), r: replaceAll(target.r, from, to) };
          return check(t.body, ctx, next);
        }
        case 'rec': { // Nat.rec: prove it for 0, and for succ d assuming it for d
          if (ctx[t.x] !== 'nat') return fail(`${t.x} is not a number in scope`);
          const ctx0 = { ...ctx }; delete ctx0[t.x];
          const ctx1 = { ...ctx0, [t.d]: 'nat', [t.ih]: eqSubst(target, t.x, V(t.d)) };
          return check(t.zero, ctx0, eqSubst(target, t.x, Z)) && check(t.succ, ctx1, eqSubst(target, t.x, S(V(t.d))));
        }
        case 'hole': return fail('the proof has a hole: a goal is still open');
      }
      return fail('unknown term');
    }
    const ctx = {};
    for (const h of stmt.hyps) ctx[h.name] = h.nat ? 'nat' : h.eq;
    check(t, ctx, stmt.t);
    out.axioms = [...out.axioms];
    return out;
  }

  // ---------- theorems for the playground ----------
  function theorem(name, vars, eq, extra = {}) {
    return { name, vars, src: eq, stmt: { hyps: vars.map(v => ({ name: v, nat: true })), t: parseEq(eq) }, ...extra };
  }
  const LEVELS = [
    theorem('two_add_two', [], '2 + 2 = 4', { unlock: null }),
    theorem('add_zero', ['n'], 'n + 0 = n', { unlock: null }),
    theorem('zero_add', ['n'], '0 + n = n', { unlock: 'zero_add' }),
    theorem('succ_add', ['a', 'b'], 'succ a + b = succ (a + b)', { unlock: 'succ_add' }),
    theorem('add_comm', ['a', 'b'], 'a + b = b + a', { unlock: 'add_comm' }),
  ];
  const signature = th => `theorem ${th.name}${th.vars.length ? ' (' + th.vars.join(' ') + ' : ℕ)' : ''} :\n    ${showEq(th.stmt.t)} := by`;

  // every tactic worth trying on a goal, given the lemmas in reach
  function candidates(goal, lemmas) {
    const out = [{ name: 'rfl', arg: {} }];
    for (const h of goal.hyps) if (h.eq) out.push({ name: 'rw', arg: { rule: h.name } }, { name: 'rw', arg: { rule: h.name, rev: true } });
    for (const L of lemmas) out.push({ name: 'rw', arg: { rule: L } }, { name: 'rw', arg: { rule: L, rev: true } });
    for (const h of goal.hyps) if (h.nat) out.push({ name: 'induction', arg: { x: h.name } });
    return out;
  }
  const goalKey = goals => goals.map(g => g.hyps.filter(h => h.eq).map(h => showEq(h.eq)).join(',') + '⊢' + showEq(g.t)).join(' ; ');

  // ---------- the "model": a stand-in for an LLM's tactic suggestions ----------
  // A hand-written scorer (what a trained model tends to prefer), blended with noise by `skill`.
  // skill 1: sharp, sensible preferences. skill 0: uniform guessing. The checker never sees these scores.
  // It looks at the goal the way a model reads it (which patterns appear, how lopsided the two sides are),
  // but it never runs the definitions or the tactics, so it can't know for sure whether a step will work.
  const appears = (pat, goal) => [goal.t.l, goal.t.r].some(side => [...subterms(side)].some(u => match(pat, u, {})));
  function prior(goal, c, depth) {
    const hasIH = goal.hyps.some(h => h.eq);
    if (c.name === 'rfl') {
      const d = Math.abs(size(goal.t.l) - size(goal.t.r));
      return d === 0 ? 1.6 : d <= 2 ? 0.6 : -0.6;
    }
    if (c.name === 'induction') return hasIH ? -2 : depth === 0 ? 2.2 : 0.2;
    const { rule, rev } = c.arg;
    const R = ruleOf(goal, rule, rev);
    let s = rev ? -1.0 : 0.3;
    s += appears(R.lhs, goal) ? 1.0 : -1.2;
    if (!LEMMAS[rule]) s += 1.2;          // "use the induction hypothesis" is the first thing anyone learns
    if (rule === 'add_comm') s -= 1.0;    // rewriting with commutativity is a classic way to go in circles
    return s;
  }
  let SHARP = 3.2;
  function policy(goal, cands, depth, skill, r) {
    const z = cands.map(c => skill * SHARP * prior(goal, c, depth) + 0.35 * gauss(r));
    const m = Math.max(...z), e = z.map(v => Math.exp(v - m)), s = e.reduce((a, b) => a + b, 0);
    return e.map(v => v / s);
  }

  // ---------- best-first proof search: the model proposes, the checker disposes ----------
  // Returns a log of steps for the demo to replay: each expansion tries the top `width` tactics on one state.
  function search(th, { lemmas, skill = 0.8, width = 4, budget = 160, seed = 1 } = {}) {
    const r = rng(seed);
    const P0 = newProof(th.stmt);
    const nodes = [{ id: 0, parent: -1, P: P0, logp: 0, depth: 0, status: 'open', tac: null }];
    const frontier = [0], seen = new Set([goalKey([P0.nodes[P0.root].goal])]);
    let calls = 0, found = -1;
    const events = [];
    while (frontier.length && calls < budget && found < 0) {
      frontier.sort((a, b) => nodes[b].logp - nodes[a].logp);
      const cur = nodes[frontier.shift()];
      cur.status = 'expanded';
      const goal = cur.P.nodes[cur.P.open[0]].goal;
      const cands = candidates(goal, lemmas);
      const q = policy(goal, cands, cur.depth, skill, r);
      const order = q.map((_, i) => i).sort((a, b) => q[b] - q[a]).slice(0, width);
      for (const i of order) {
        if (calls >= budget) break;
        calls++;
        const P = cloneProof(cur.P);
        const res = apply(P, cands[i].name, cands[i].arg);
        const n = { id: nodes.length, parent: cur.id, P, logp: cur.logp + Math.log(q[i]), p: q[i], depth: cur.depth + 1, tac: cands[i], status: 'open' };
        if (res.error) { n.status = 'fail'; n.error = res.error; }
        else if (!P.open.length) { n.status = 'done'; }
        else {
          const key = goalKey(P.open.map(o => P.nodes[o].goal));
          if (seen.has(key)) n.status = 'dup';
          else { seen.add(key); frontier.push(n.id); }
        }
        nodes.push(n);
        events.push({ expand: cur.id, node: n.id, calls });
        if (n.status === 'done') { found = n.id; break; }
      }
    }
    return { nodes, found, calls, events };
  }

  // whole-proof sampling: the model writes a complete proof in one go, then Lean checks it once
  function sampleProof(th, { lemmas, skill = 0.8, seed = 1, maxLen = 10 } = {}) {
    const r = rng(seed);
    const P = newProof(th.stmt);
    const steps = [];
    let logp = 0;
    for (let k = 0; k < maxLen && P.open.length; k++) {
      const goal = P.nodes[P.open[0]].goal;
      const depth = steps.length;
      const cands = candidates(goal, lemmas);
      const q = policy(goal, cands, depth, skill, r);
      const i = pick(q, r);
      logp += Math.log(q[i]);
      const res = apply(P, cands[i].name, cands[i].arg);
      steps.push({ tac: cands[i], p: q[i], error: res.error });
      if (res.error) return { ok: false, steps, logp, P, failAt: k };
    }
    return { ok: !P.open.length, steps, logp, P, failAt: P.open.length ? steps.length : -1 };
  }

  // ---------- seeded randomness ----------
  function rng(seed) {
    return () => {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gauss(r) { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }
  function pick(q, r) { let x = r(), i = 0; for (; i < q.length - 1; i++) { x -= q[i]; if (x < 0) return i; } return i; }

  return {
    Z, S, ADD, V, eqT, size, parseTerm, parseEq, show, showEq, whnfNorm, defeq, LEMMAS, TACTICS,
    newProof, cloneProof, apply, script, term, showTerm, kernel, LEVELS, signature, theorem, candidates, goalKey,
    prior, policy, setSharp: v => { SHARP = v; }, search, sampleProof, rng, pick, tacText,
  };
})();
if (typeof module !== 'undefined') module.exports = LN;
