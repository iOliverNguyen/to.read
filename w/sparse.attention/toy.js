// toy.js: the long strip used by Demos 1 to 3. One attention head (16 numbers per query and key) over a notebook of
// 1,024 tokens, plus a cheap indexer. Pure functions, no DOM (Node can load it to check the numbers).
// Needs ../tiny.gpt/data.js (TG.DATA) for the names.
(function (SA) {
  const DK = 16, N = 1024, NEEDLE_NEAR = 300;
  const PAR = { needle: 2.4, frog: 2.4, emoji: 1.5, recent: 3.2, leak: 1, kn: 0.35, qs: 2.6 }; // chosen so the needle query is sharp but has a tail
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const r3 = v => Math.round(v * 1000) / 1000; // 3 decimals, so Python gets exactly the same numbers
  const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

  // ---- the notebook: names from the tiny GPT's training set, each as [emoji, letters…, "."]; "tai toad" is planted
  function notebook() {
    const D = (globalThis.TG && TG.DATA) || { types: [{ emoji: '🐸' }], train: [[0, 'tai toad']] };
    const r = rng(7), toks = [], kinds = []; // kind: 0 letter, 1 emoji, 2 frog emoji, 3 end, 4 the needle
    const push = (type, name, needle) => {
      const e = D.types[type].emoji;
      toks.push(e); kinds.push(needle ? 4 : e === '🐸' ? 2 : 1);
      for (const c of name) { toks.push(c === ' ' ? '␣' : c); kinds.push(0); }
      toks.push('.'); kinds.push(3);
    };
    let needle = -1;
    while (toks.length < N) {
      if (needle < 0 && toks.length >= NEEDLE_NEAR) { needle = toks.length; push(3, 'tai toad', true); continue; }
      const [type, name] = D.train[Math.floor(r() * D.train.length)];
      push(type, name, false);
    }
    return { toks: toks.slice(0, N), kinds: kinds.slice(0, N), needle };
  }
  const NB = notebook(), NEEDLE_AT = NB.needle;

  // ---- keys: noise plus a few directions (u0 the needle, u1 frogs, u2 any emoji, u3 recent); values: noise
  const r = rng(42);
  const KN = [0.12, PAR.kn, PAR.kn, PAR.kn];
  const U = [0, 1, 2, 3].map(i => Array.from({ length: DK }, (_, j) => (j === i ? 1 : 0)));
  const K = [], V = [];
  for (let j = 0; j < N; j++) {
    const kind = NB.kinds[j], age = N - 1 - j;
    const k = Array.from({ length: DK }, (_, e) => (e < 4 ? KN[e] : 0.8) * gauss(r));
    k[0] += kind === 4 ? PAR.needle : 0;
    k[1] += kind === 2 || kind === 4 ? PAR.frog : 0;
    k[2] += kind >= 1 && kind !== 3 ? PAR.emoji : 0;
    k[3] += PAR.recent * Math.exp(-age / 24);
    K.push(k.map(r3));
    V.push(Array.from({ length: DK }, () => r3(gauss(r))));
  }
  // three questions the last token can ask: sharp (the needle), local (recent letters), vague (spread out)
  const QUERIES = {
    needle: { label: 'find tai toad', q: [3.4, 1.6, 0.9, 1.1] },
    recent: { label: 'recent letters', q: [0.3, 0.3, 0.2, 3.6] },
    vague: { label: 'spread out', q: [0.5, 0.45, 0.4, 0.5] },
  };
  for (const key in QUERIES) { const qq = QUERIES[key]; qq.q = Array.from({ length: DK }, (_, e) => r3(e < 4 ? qq.q[e] * (key === 'vague' ? 2 : PAR.qs) : 0.15 * gauss(rng(e + 99)))); }

  // the head: scores, weights, output
  function head(q, n) {
    n = n || N;
    const s = new Float64Array(n); let m = -Infinity;
    for (let j = 0; j < n; j++) { s[j] = dot(q, K[j]) / Math.sqrt(DK); if (s[j] > m) m = s[j]; }
    const a = new Float64Array(n); let z = 0;
    for (let j = 0; j < n; j++) { a[j] = Math.exp(s[j] - m); z += a[j]; }
    for (let j = 0; j < n; j++) a[j] /= z;
    return { s, a };
  }
  const topk = (score, k) => Array.from(score.keys()).sort((x, y) => score[y] - score[x] || y - x).slice(0, k);
  // output of attention restricted to a set of keys (weights renormalized), and its error against the full output
  function mix(a, set) {
    const y = new Float64Array(DK); let z = 0;
    for (const j of set) z += a[j];
    for (const j of set) { const w = a[j] / z; for (let e = 0; e < DK; e++) y[e] += w * V[j][e]; }
    return y;
  }
  function full(a) { return mix(a, Array.from(a.keys())); }
  const relErr = (y, yf) => { let d = 0, n = 0; for (let e = 0; e < DK; e++) { d += (y[e] - yf[e]) ** 2; n += yf[e] ** 2; } return Math.sqrt(d / n); };
  const massOf = (a, set) => set.reduce((t, j) => t + a[j], 0);

  // ---- the indexer: H heads, each sees q and k through its own random 4-number window, rounded to `bits`
  const DI = 4, HMAX = 8;
  // hand-made stand-in for a trained indexer: each head mixes the 4 directions that matter, plus some leakage from the rest
  const LEAK = PAR.leak;
  const PROJ = Array.from({ length: HMAX }, (_, h) => { const g = rng(500 + h); return Array.from({ length: DI }, () => Array.from({ length: DK }, (_, e) => r3(gauss(g) * (e < 4 ? 0.5 : LEAK / 2)))); });
  const proj = (P, v) => P.map(row => dot(row, v));
  function rough(v, bits) {
    if (!bits) return v.slice();
    let m = 0; for (const x of v) m = Math.max(m, Math.abs(x));
    const L = (1 << (bits - 1)) - 1 || 1;
    return v.map(x => (m ? Math.round(x / m * L) / L * m : 0));
  }
  // index score of every key: sum over heads of w_h · ReLU(q_h · k_h), with w_h = 1 / H
  function indexer(q, H, bits) {
    const sc = new Float64Array(N);
    for (let h = 0; h < H; h++) {
      const qh = rough(proj(PROJ[h], q), bits);
      for (let j = 0; j < N; j++) sc[j] += Math.max(0, dot(qh, rough(proj(PROJ[h], K[j]), bits))) / H;
    }
    return sc;
  }
  // ---- blocks: summary key = the mean of the block's keys (MoBA); the query's own block is always read
  function blockPick(q, s, B, budget) {
    const nb = Math.ceil(N / B), own = nb - 1, bs = new Float64Array(nb);
    for (let b = 0; b < nb; b++) { const mk = new Array(DK).fill(0), lo = b * B, hi = Math.min(N, lo + B); for (let j = lo; j < hi; j++) for (let e = 0; e < DK; e++) mk[e] += K[j][e] / (hi - lo); bs[b] = dot(q, mk) / Math.sqrt(DK); }
    const n = Math.max(1, Math.floor(budget / B));
    const others = Array.from(bs.keys()).filter(b => b !== own).sort((x, y) => bs[y] - bs[x]).slice(0, n - 1);
    return { bs, blocks: [own, ...others], nb };
  }
  SA.TOY = { DK, N, NEEDLE_AT, NB, K, V, QUERIES, PROJ, DI, HMAX, head, topk, mix, full, relErr, massOf, indexer, rough, blockPick, dot };
})(globalThis.SA = globalThis.SA || {});
