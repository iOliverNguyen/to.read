// Learning to reason from ✓ and ✗: the model and the math, no DOM. Every demo in demos.js uses it,
// and it also loads in Node (module.exports at the end), so the claims in the text can be checked by a script.

const RL = (() => {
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
  const r3 = v => Math.round(v * 1000) / 1000;

  function softmax(z) {
    const m = Math.max(...z), e = z.map(v => Math.exp(v - m)), s = e.reduce((a, b) => a + b, 0);
    return e.map(v => v / s);
  }
  // draw one index from probabilities q
  function pick(q, r) {
    let x = r(), i = 0;
    for (; i < q.length - 1; i++) { x -= q[i]; if (x < 0) return i; }
    return i;
  }

  // ---------- the running example: one Countdown puzzle, six answers the model tends to give ----------
  // The checker: use 2, 3, 4 and 6 once each, and make 24. Nothing else is graded.
  const PUZZLE = {
    nums: [2, 3, 4, 6], target: 24,
    answers: [
      { expr: '6 × 4 × (3 − 2)', val: 24, all: true },
      { expr: '(6 + 2) × 3', val: 24, all: false },
      { expr: '6 × 4 + 3 − 2', val: 25, all: true },
      { expr: '2 × 3 × 4 + 6', val: 30, all: true },
      { expr: '(6 − 2) × (4 + 3)', val: 28, all: true },
      { expr: '(4 − 2) × (6 + 3)', val: 18, all: true },
    ],
    q0: [0.22, 0.34, 0.16, 0.12, 0.10, 0.06],
  };
  PUZZLE.answers.forEach(a => { a.ok = a.all && a.val === PUZZLE.target; });
  PUZZLE.z0 = PUZZLE.q0.map(v => r3(Math.log(v)));
  // why a wrong answer fails, in a few words
  PUZZLE.answers.forEach(a => { a.why = a.ok ? 'uses all four, makes 24' : !a.all ? (a.val === 24 ? 'makes 24, but skips a number' : 'skips a number') : `makes ${a.val}, not 24`; });

  // ---------- grading on a curve: the advantage ----------
  // R: rewards (0 or 1) of one group. method: 'grpo' divides by the spread, 'dr' doesn't, 'dapo' is GRPO
  // (unanimous groups are dropped and replaced, which the field handles when it averages a batch).
  function advantages(R, method = 'grpo') {
    const G = R.length, mean = R.reduce((a, b) => a + b, 0) / G;
    const sd = Math.sqrt(R.reduce((a, r) => a + (r - mean) ** 2, 0) / G);
    const A = R.map(r => (method === 'dr' ? r - mean : sd > 0 ? (r - mean) / sd : 0));
    return { A, mean, sd };
  }

  // one GRPO step on a single problem's own logits z (Demo 3): sample G, grade, push
  // Δz = η · (1/G) Σ_i A_i (e_{a_i} − q)
  function stepOne(z, r, { G = 8, lr = 0.3, method = 'grpo', ok = PUZZLE.answers.map(a => a.ok) } = {}) {
    const q = softmax(z), picks = Array.from({ length: G }, () => pick(q, r));
    const R = picks.map(i => (ok[i] ? 1 : 0)), { A, mean, sd } = advantages(R, method);
    const grad = z.map((_, k) => picks.reduce((s, a, i) => s + A[i] * ((a === k ? 1 : 0) - q[k]), 0) / G);
    return { q, picks, R, A, mean, sd, grad, z: z.map((v, k) => v + lr * grad[k]) };
  }

  // ---------- the field: 200 problems, two knobs shared by all of them ----------
  // Problem p's answer a has a fixed score S[p][a] (how natural it is for the starting model) and a flag
  // F[p][a] = 1 if it uses every number. The model's logits are  z = β·S + w·F :
  //   β (confidence) sharpens or flattens every problem at once, w (a habit) favours answers that use
  //   every number. Answer 0 is always the right one. Real models share billions of weights; this one, two.
  const K = 6;
  function makeField(seed = 7, P = 200) {
    const r = rng(seed), S = [], F = [];
    for (let p = 0; p < P; p++) {
      const s = Array.from({ length: K }, () => gauss(r));
      s[1] += r() * 1.0;                                  // a tempting wrong answer
      const never = r() < 0.12;
      s[0] = never ? -14 : -0.3 + r() * 4.1;              // the right answer's score: easy to hard, plus a pile it never finds
      const f = Array.from({ length: K }, () => (r() > 0.4 ? 1 : 0)); f[0] = 1;
      S.push(s.map(r3)); F.push(f);
    }
    return { S, F, P };
  }
  function qOf(f, p, b, w) { return softmax(f.S[p].map((s, a) => b * s + w * f.F[p][a])); }
  function qAll(f, b, w) { return f.S.map((_, p) => qOf(f, p, b, w)); }

  const NEVER = 1e-4; // "never sampled": the right answer comes up less than once in 10,000 tries
  // pass@k: chance that at least one of k samples is right; layers split the error 1 − q_right
  function stats(Q, k = 32) {
    let p1 = 0, pk = 0, top = 0, out = 0, nev = 0, eTop = 0, eOut = 0, eNev = 0, mid = 0;
    for (const q of Q) {
      const c = q[0], e = 1 - c;
      p1 += c; pk += 1 - Math.pow(1 - c, k);
      if (c > 0.1 && c < 0.9) mid++;
      if (c < NEVER) { nev++; eNev += e; } else if (q.indexOf(Math.max(...q)) === 0) { top++; eTop += e; } else { out++; eOut += e; }
    }
    const n = Q.length;
    return { p1: p1 / n, pk: pk / n, top, out, nev, mid, eTop: eTop / n, eOut: eOut / n, eNev: eNev / n };
  }
  const cat = q => (q[0] < NEVER ? 'never' : q.indexOf(Math.max(...q)) === 0 ? 'top' : 'out');

  // how much a problem can teach, by method, if its right-answer chance is c and the group has G samples:
  // the expected size (root mean square) of its advantages.
  function binom(n, k) { let v = 1; for (let i = 1; i <= k; i++) v = v * (n - k + i) / i; return v; }
  function signal(c, method = 'grpo', G = 8) {
    let s = 0;
    for (let k = 0; k <= G; k++) {
      const pr = binom(G, k) * c ** k * (1 - c) ** (G - k), m = k / G, sd = Math.sqrt(m * (1 - m));
      s += pr * (method === 'dr' ? sd : sd > 0 ? 1 : 0);
    }
    return s;
  }

  // one training step on the field: a batch of B problems, G samples each
  function stepField(st, f, r, { method = 'grpo', G = 8, B = 32, lr = 0.15 } = {}) {
    const P = f.P, idx = [];
    const pool = Array.from({ length: P }, (_, i) => i);
    for (let i = 0; i < B; i++) { const j = i + Math.floor(r() * (P - i)); [pool[i], pool[j]] = [pool[j], pool[i]]; idx.push(pool[i]); }
    let gb = 0, gw = 0, live = 0;
    for (const p of idx) {
      const q = qOf(f, p, st.b, st.w), picks = Array.from({ length: G }, () => pick(q, r));
      const R = picks.map(a => (a === 0 ? 1 : 0)), { A, sd } = advantages(R, method);
      if (sd > 0) live++;
      const Es = q.reduce((s, v, a) => s + v * f.S[p][a], 0), Ef = q.reduce((s, v, a) => s + v * f.F[p][a], 0);
      let sb = 0, sw = 0;
      picks.forEach((a, i) => { sb += A[i] * (f.S[p][a] - Es); sw += A[i] * (f.F[p][a] - Ef); });
      gb += sb / G; gw += sw / G;
    }
    // GRPO and Dr. GRPO average over the whole batch, silent groups included. DAPO throws the silent groups
    // away and refills the batch with informative ones, which is the same as averaging over the live groups.
    const n = method === 'dapo' ? Math.max(live, 1) : B;
    st.b += lr * gb / n; st.w += lr * gw / n; st.t++;
    st.live = live; st.B = B;
    return st;
  }

  const api = { rng, gauss, r3, softmax, pick, PUZZLE, advantages, stepOne, K, makeField, qOf, qAll, NEVER, stats, cat, signal, binom, stepField };
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})();
