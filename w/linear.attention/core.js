// A memory that doesn't grow: the math every demo shares. No DOM here, so Node can test it too.
// Row convention, like the tiny GPT: k and v are rows, the memory S is d_k × d_v, a write adds kᵀv, a read is q S.
const LA = (() => {
  function rng(seed) {
    return () => {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gauss(r) { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }
  const r3 = v => Math.round(v * 1000) / 1000; // 3 decimals, so Python sees exactly the page's numbers
  const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
  const unit = v => { const n = Math.hypot(...v); return v.map(x => x / n); }; // keys go to Python as exact doubles

  // ---------- the recall game: 8 emoji keys, 26 letter values ----------
  const EMO = ['🐕', '🐦', '🐟', '🐸', '🐍', '🌳', '🌸', '🌾'];
  const TYPES = ['dogs', 'birds', 'fish', 'frogs', 'snakes', 'trees', 'wildflowers', 'grasses'];
  const LET = 'abcdefghijklmnopqrstuvwxyz';
  const DK = 8, NV = 26, NK = 8;
  // each emoji's key: 8 numbers of length 1 (real models normalize their keys too), nearly at right angles to each
  // other: 8 directions at exact right angles (Gram-Schmidt on random numbers), then nudged by a little noise
  const KEYS = (() => {
    const g = rng(8), Q = [];
    for (let r = 0; r < NK; r++) {
      let v = Array.from({ length: DK }, () => gauss(g));
      for (const q of Q) { const d = dot(v, q); v = v.map((x, i) => x - d * q[i]); }
      const n = Math.hypot(...v); Q.push(v.map(x => x / n));
    }
    return Q.map(q => unit(q.map(x => x + 0.15 * gauss(g))));
  })();
  // more keys than the memory has room for: the 8 emoji plus 26 more random keys (34 keys, still 8 numbers each)
  const KEYS_BIG = (() => { const g = rng(9); return [...KEYS, ...Array.from({ length: 26 }, () => unit(Array.from({ length: DK }, () => gauss(g))))]; })();
  const RULES = [
    { id: 'plain', name: 'plain sum', gate: false, delta: false },
    { id: 'gate', name: 'gate', gate: true, delta: false },
    { id: 'delta', name: 'delta rule', gate: false, delta: true },
    { id: 'gdelta', name: 'gate + delta', gate: true, delta: true },
  ];
  // the KV-cache baseline: keep every note, look back with a sharp softmax plus a small bonus for newer notes
  const SHARP = 200, NEWER = 2;

  let KT = KEYS; // the key table in use: KEYS for the game, KEYS_BIG for the overloaded curves
  function mem() { return new Float64Array(DK * NV); }
  function read(S, k) { // k S: one score per letter
    const y = new Float64Array(NV);
    for (let i = 0; i < DK; i++) { const ki = k[i]; if (!ki) continue; for (let j = 0; j < NV; j++) y[j] += ki * S[i * NV + j]; }
    return y;
  }
  // one note into the memory. Returns what the memory said for this key before the write (the delta rule's guess).
  function write(S, rule, alpha, key, val) {
    if (key < 0) { if (rule.gate) S.fill(0); return null; } // ".": the end of a name. A gated memory closes its gate (α = 0)
    const k = KT[key];
    if (rule.gate) for (let i = 0; i < S.length; i++) S[i] *= alpha;
    const before = read(S, k);
    for (let i = 0; i < DK; i++) for (let j = 0; j < NV; j++) S[i * NV + j] += k[i] * ((j === val ? 1 : 0) - (rule.delta ? before[j] : 0));
    return before;
  }
  function readCache(notes, key) { // softmax attention over the whole list of notes
    const k = KT[key], y = new Float64Array(NV);
    const s = notes.map(([kk], j) => (kk < 0 ? -Infinity : SHARP * dot(k, KT[kk]) + NEWER * j));
    const m = Math.max(...s); if (!isFinite(m)) return y;
    let z = 0; const e = s.map(v => { const x = Math.exp(v - m); z += x; return x; });
    notes.forEach(([, vv], j) => { if (vv >= 0) y[vv] += e[j] / z; });
    return y;
  }
  const argmax = y => { let a = 0; for (let j = 1; j < y.length; j++) if (y[j] > y[a]) a = j; return a; };
  // the memory's answer: the brightest letter, if it reaches 0.2 (a note is written at strength 1) and no other
  // letter ties with it (within 1%). Otherwise -1: no answer, which can't count as recall.
  const ANSWER = 0.2;
  const pick = y => { const a = argmax(y); if (!(y[a] >= ANSWER)) return -1; for (let j = 0; j < y.length; j++) if (j !== a && y[j] > 0.99 * y[a]) return -1; return a; };
  // every memory after a list of notes [[key, letter], ...]
  function play(notes, alpha) {
    const S = {}; for (const r of RULES) { S[r.id] = mem(); for (const [k, v] of notes) write(S[r.id], r, alpha, k, v); }
    return S;
  }
  // latest letter and age of every key written since the last "." (the current name)
  function latest(notes) {
    const L = new Map(); notes.forEach(([k, v], t) => { if (k < 0) L.clear(); else L.set(k, { val: v, age: notes.length - 1 - t }); });
    return L;
  }
  // keys from earlier names, not written again since the last ".": does the memory still answer with a letter?
  function stale(S, notes, rid) {
    const L = latest(notes), old = new Set(); notes.forEach(([k]) => { if (k >= 0 && !L.has(k)) old.add(k); });
    return [...old].map(key => [key, pick(answer(S, notes, rid, key))]);
  }
  function answer(S, notes, rid, key) { return rid === 'cache' ? readCache(notes, key) : read(S[rid], KT[key]); }
  function recall(S, notes, rid) {
    const L = latest(notes); let ok = 0;
    const per = [...L].map(([key, { val }]) => { const a = pick(answer(S, notes, rid, key)); ok += a === val; return [key, a, a === val]; });
    return { ok, n: L.size, per };
  }
  // measured, not staged: recall after every note (1..T) over random streams of notes. One stream per seed, so the
  // page can measure a few at a time (and Python can replay exactly the same streams). Returns sums, not averages.
  function stream(seed, nk = NK, T = 48) { const g = rng(1000 + seed); return Array.from({ length: T }, () => [Math.floor(g() * nk), Math.floor(g() * NV)]); }
  function curves(rids, alpha, nk = NK, T = 48, runs = 200, from = 0) {
    const out = {}; for (const r of rids) out[r] = new Float64Array(T);
    KT = nk > NK ? KEYS_BIG : KEYS;
    for (let s = from; s < from + runs; s++) {
      const all = stream(s, nk, T), notes = [];
      const S = {}; for (const r of rids) S[r] = mem();
      for (let t = 0; t < T; t++) {
        const [key, val] = all[t];
        notes.push([key, val]);
        for (const r of rids) if (r !== 'cache') write(S[r], RULES.find(x => x.id === r), alpha, key, val);
        for (const r of rids) { const { ok, n } = recall(S, notes, r); out[r][t] += ok / n; }
      }
    }
    KT = KEYS;
    return out;
  }
  const randomNote = g => [Math.floor(g() * NK), Math.floor(g() * NV)];
  // the default stream: some emoji get a new letter later (🐸 three times)
  const START = [[3, 't'], [4, 'a'], [1, 'r'], [2, 'k'], [5, 'o'], [3, 'g'], [6, 'l'], [0, 'b'], [4, 's'], [7, 'm'], [3, 'f'], [1, 'e']].map(([k, c]) => [k, LET.indexOf(c)]);

  // ---------- drop the softmax: the frog name "🐸 tai toad." as tokens ----------
  const NAME = ['🐸', 't', 'a', 'i', '␣', 't', 'o', 'a', 'd', '.'];
  const D = 8, DQ = 4; // 8 numbers per token, queries/keys/values of 4
  const mat = (seed, r, c, s) => { const g = rng(seed); return Array.from({ length: r }, () => Array.from({ length: c }, () => r3(gauss(g) * s))); };
  const WQ = mat(11, D, DQ, 0.5), WK = mat(22, D, DQ, 0.5), WV = mat(33, D, DQ, 0.6);
  function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  const embed = (tok, pos) => { const g = rng(hash(tok)); return Array.from({ length: D }, (_, i) => r3(gauss(g) + 0.5 * (i % 2 ? Math.cos : Math.sin)(pos / Math.pow(4, Math.floor(i / 2))))); };
  const vecmat = (x, W) => W[0].map((_, j) => { let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * W[i][j]; return s; });
  const phi = x => (x > 0 ? x + 1 : Math.exp(x)); // elu(x) + 1: always positive
  function nameRun() {
    const X = NAME.map((t, i) => embed(t, i));
    const Q = X.map(x => vecmat(x, WQ)), K = X.map(x => vecmat(x, WK)), V = X.map(x => vecmat(x, WV));
    const fQ = Q.map(q => q.map(phi)), fK = K.map(k => k.map(phi));
    const T = NAME.length;
    // softmax weights (scaled by √d_k), and linear weights φ(q)·φ(k) normalized by their row sum
    const soft = Q.map((q, i) => { const s = K.slice(0, i + 1).map(k => dot(q, k) / Math.sqrt(DQ)); const m = Math.max(...s); const e = s.map(v => Math.exp(v - m)); const z = e.reduce((a, b) => a + b, 0); return e.map(v => v / z); });
    const lin = fQ.map((q, i) => { const s = fK.slice(0, i + 1).map(k => dot(q, k)); const z = s.reduce((a, b) => a + b, 0); return s.map(v => v / z); });
    const mix = (W, i) => V[0].map((_, c) => W[i].reduce((a, w, j) => a + w * V[j][c], 0));
    // the running sum: S_i = S_{i-1} + φ(k_i)ᵀ v_i, z_i = z_{i-1} + φ(k_i)
    const Ss = [], zs = []; let S = Array.from({ length: DQ }, () => new Array(DQ).fill(0)), z = new Array(DQ).fill(0);
    for (let i = 0; i < T; i++) {
      S = S.map((row, a) => row.map((v, b) => v + fK[i][a] * V[i][b])); z = z.map((v, a) => v + fK[i][a]);
      Ss.push(S); zs.push(z);
    }
    const run = i => { const num = Ss[i][0].map((_, b) => fQ[i].reduce((a, q, r) => a + q * Ss[i][r][b], 0)); const den = dot(fQ[i], zs[i]); return num.map(v => v / den); };
    return { X, Q, K, V, fQ, fK, soft, lin, Ss, zs, ySoft: i => mix(soft, i), yGrid: i => mix(lin, i), yRun: run };
  }

  // ---------- real models: numbers from their config.json files (see the sources drawer) ----------
  // full: layers with a KV cache, kv: numbers kept per token per such layer (both K and V), state: fixed numbers
  const MODELS = [
    { id: 'qwen3next', label: 'Qwen3-Next 80B-A3B', layers: 48, full: 12, kv: 2 * 2 * 256, state: 36 * 32 * 128 * 128, conv: 36 * 3 * (2 * 16 * 128 + 32 * 128), ctx: 262144,
      note: '12 gated attention layers (2 KV heads of 256) and 36 Gated DeltaNet layers (32 heads, each a 128 × 128 memory)' },
    { id: 'kimilinear', label: 'Kimi Linear 48B-A3B', layers: 27, full: 7, kv: 512 + 64, state: 20 * 32 * 128 * 128, conv: 20 * 3 * (3 * 32 * 128), ctx: 1048576,
      note: '7 MLA layers (576 numbers per token, compressed) and 20 KDA layers (32 heads, each a 128 × 128 memory)' },
    { id: 'llama31', label: 'Llama 3.1 8B', layers: 32, full: 32, kv: 8 * 128 * 2, state: 0, conv: 0, ctx: 131072,
      note: 'every one of its 32 layers keeps 8 KV heads of 128 (the long-context article\'s numbers)' },
  ];
  const B = 2; // bytes per number (bf16)
  const perTok = m => m.full * m.kv * B;
  const allFull = m => m.layers * m.kv * B;
  const fixed = m => (m.state + m.conv) * B;

  return { rng, gauss, r3, EMO, TYPES, LET, DK, NV, NK, KEYS, KEYS_BIG, RULES, SHARP, NEWER, mem, read, write, readCache, dot, argmax, pick, ANSWER, play, latest, stale, answer, recall, stream, curves, randomNote, START,
    NAME, D, DQ, WQ, WK, WV, nameRun, phi, MODELS, B, perTok, allFull, fixed };
})();
if (typeof module !== 'undefined') module.exports = LA;
