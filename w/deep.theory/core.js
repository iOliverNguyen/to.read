// The maths behind the demos, no DOM. DT is a global in the page and a module in node (for tests).
const DT = (() => {
  // ---------- random numbers (seeded, so every reload shows the same networks) ----------
  function rng(seed) {
    let s = seed >>> 0;
    const u32 = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (t ^ (t >>> 14)) >>> 0; };
    const u = () => (u32() + 0.5) / 4294967296;
    let spare = null;
    const normal = () => {
      if (spare !== null) { const v = spare; spare = null; return v; }
      const r = Math.sqrt(-2 * Math.log(u())), a = 2 * Math.PI * u();
      spare = r * Math.sin(a); return r * Math.cos(a);
    };
    // Gamma(k, 1), Marsaglia and Tsang
    const gamma = k => {
      if (k < 1) return gamma(k + 1) * Math.pow(u(), 1 / k);
      const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
      for (;;) { const x = normal(), v = (1 + c * x) ** 3; if (v > 0 && Math.log(u()) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v; }
    };
    const coins = n => { // how many of n fair coins come up heads
      let k = 0;
      for (; n > 0; n -= 32) { let b = u32(); if (n < 32) b = b >>> (32 - n); while (b) { b &= b - 1; k++; } }
      return k;
    };
    return { u, normal, gamma, coins };
  }
  const normals = (n, seed) => { const g = rng(seed), a = new Float64Array(n); for (let i = 0; i < n; i++) a[i] = g.normal(); return a; };

  const ACT = {
    tanh: { f: Math.tanh, name: 'tanh', crit: 1, nu: 2 / 3 },
    relu: { f: x => (x > 0 ? x : 0), name: 'ReLU', crit: 2, nu: 5 },
    linear: { f: x => x, name: 'linear', crit: 1, nu: 2 },
    sigmoid: { f: x => 1 / (1 + Math.exp(-x)), name: 'sigmoid', crit: null },
  };

  // ---------- one hidden ReLU layer, many networks: f(x) = sqrt(2/n) Σ v_i relu(w_i x + b_i) ----------
  function ensemble(n, M, seed) {
    const g = rng(seed), w = new Float64Array(n * M), b = new Float64Array(n * M), v = new Float64Array(n * M);
    for (let i = 0; i < n * M; i++) { w[i] = g.normal(); b[i] = g.normal(); v[i] = g.normal(); }
    const s = Math.sqrt(2 / n);
    const at = (m, x) => { let t = 0; for (let i = m * n, e = i + n; i < e; i++) { const z = w[i] * x + b[i]; if (z > 0) t += v[i] * z; } return s * t; };
    return { n, M, at, all: x => { const o = new Float64Array(M); for (let m = 0; m < M; m++) o[m] = at(m, x); return o; }, K: x => 1 + x * x };
  }
  function moments(a) {
    let m2 = 0, m4 = 0; for (const v of a) { m2 += v * v; m4 += v ** 4; }
    m2 /= a.length; m4 /= a.length;
    return { m2, kurt: m4 / (m2 * m2) - 3 };
  }

  // ---------- a circle through a deep random network ----------
  // weights are fixed unit normals; the knob C_W only rescales them, so the picture deforms smoothly
  function circleNet(n, L, seed) {
    const W1 = normals(n * 2, seed), W = normals(n * n * (L - 1), seed + 1);
    // returns per layer: Float64Array(P × n) of preactivations
    function run(act, CW, P) {
      const f = ACT[act].f, out = [];
      let z = new Float64Array(P * n), s = Math.sqrt(CW / 2);
      for (let p = 0; p < P; p++) {
        const a = 2 * Math.PI * p / P, x = Math.SQRT2 * Math.cos(a), y = Math.SQRT2 * Math.sin(a);
        for (let i = 0; i < n; i++) z[p * n + i] = s * (W1[2 * i] * x + W1[2 * i + 1] * y);
      }
      out.push(z); s = Math.sqrt(CW / n);
      const h = new Float64Array(n);
      for (let l = 1; l < L; l++) {
        const nz = new Float64Array(P * n), base = (l - 1) * n * n;
        for (let p = 0; p < P; p++) {
          for (let j = 0; j < n; j++) h[j] = f(z[p * n + j]) * s;
          for (let i = 0; i < n; i++) { let t = 0; const r = base + i * n; for (let j = 0; j < n; j++) t += W[r + j] * h[j]; nz[p * n + i] = t; }
        }
        out.push(z = nz);
      }
      return out;
    }
    // size: mean z². gap: mean (z(a) − z(a + 10°))², for neighbours 10° apart on the circle (P must be a multiple of 36)
    function measure(layers, P) {
      const k = P / 36;
      return layers.map(z => {
        let s = 0, d = 0;
        for (let p = 0; p < P; p++) { const q = ((p + k) % P) * n; for (let i = 0; i < n; i++) { const a = z[p * n + i], e = a - z[q + i]; s += a * a; d += e * e; } }
        return { size: s / (P * n), gap: d / (P * n) };
      });
    }
    return { n, L, run, measure };
  }
  // infinite width: the same two numbers from a two-line recursion, no weights at all
  const GRID = (() => { const N = 61, z = [], w = []; let t = 0; for (let i = 0; i < N; i++) { const v = -6 + 12 * i / (N - 1); z.push(v); w.push(Math.exp(-v * v / 2)); t += w[i]; } return { z, w: w.map(v => v / t) }; })();
  function stepK(act, CW, K) {
    if (act === 'relu') return CW * K / 2;
    const f = ACT[act].f, s = Math.sqrt(K); let t = 0;
    GRID.z.forEach((z, i) => { t += GRID.w[i] * f(s * z) ** 2; });
    return CW * t;
  }
  function stepGap(act, CW, K, D) {
    const f = ACT[act].f, sm = Math.sqrt(Math.max(0, K - D / 4)), sd = Math.sqrt(D) / 2; let t = 0;
    for (let i = 0; i < 61; i++) { const m = sm * GRID.z[i]; for (let j = 0; j < 61; j++) { const d = sd * GRID.z[j], e = f(m + d) - f(m - d); t += GRID.w[i] * GRID.w[j] * e * e; } }
    return CW * t;
  }
  function theory(act, CW, L) {
    let K = CW, D = CW * 2 * (1 - Math.cos(Math.PI / 18));
    const out = [{ size: K, gap: D }];
    for (let l = 1; l < L; l++) { const nk = stepK(act, CW, K); D = stepGap(act, CW, K, D); K = nk; out.push({ size: K, gap: D }); }
    return out;
  }

  // ---------- the swarm: how big the signal is in many ReLU networks, C_W = 2, one input ----------
  // Given the size G of a layer, the next one is (2/n) Σ relu(√G z)²: a sum of k squared normals, where k of the n
  // neurons are on. That is 2·Gamma(k/2), so we can draw each layer exactly without its n² weights.
  function swarm(n, L, M, seed) {
    const g = rng(seed), out = [];
    for (let m = 0; m < M; m++) {
      const a = new Float64Array(L); let G = 1; a[0] = 1;
      for (let l = 1; l < L; l++) { const k = G > 0 ? g.coins(n) : 0; G = k ? G * (2 / n) * 2 * g.gamma(k / 2) : 0; a[l] = G; }
      out.push(a);
    }
    return out;
  }
  const wobble = (n, L, nu = 5) => Math.pow(1 + nu / n, L - 1) - 1;

  // ---------- a small network and its frozen twin ----------
  // f = v·tanh(z2)·√(C/n), z2 = W2 tanh(z1)·√(C/n) + b2, z1 = w1 x·√C + b1 ("NTK parametrization": all weights ~ N(0,1))
  function TwinNet(n, seed, CW = 1.5, CB = 0.1) {
    const g = rng(seed), S = Math.sqrt(CW / n), S0 = Math.sqrt(CW), B = Math.sqrt(CB);
    const w1 = new Float64Array(n), b1 = new Float64Array(n), W2 = new Float64Array(n * n), b2 = new Float64Array(n), v = new Float64Array(n);
    for (const a of [w1, b1, W2, b2, v]) for (let i = 0; i < a.length; i++) a[i] = g.normal();
    function fwd(x) {
      const h1 = new Float64Array(n), h2 = new Float64Array(n); let f = 0;
      for (let i = 0; i < n; i++) h1[i] = Math.tanh(S0 * w1[i] * x + B * b1[i]);
      for (let i = 0; i < n; i++) { let t = 0; const r = i * n; for (let j = 0; j < n; j++) t += W2[r + j] * h1[j]; h2[i] = Math.tanh(S * t + B * b2[i]); f += v[i] * h2[i]; }
      return { x, h1, h2, f: S * f };
    }
    function back(c) { // df/dz2, df/dz1
      const d2 = new Float64Array(n), d1 = new Float64Array(n);
      for (let i = 0; i < n; i++) { d2[i] = S * v[i] * (1 - c.h2[i] ** 2); const r = i * n, k = S * d2[i]; for (let j = 0; j < n; j++) d1[j] += k * W2[r + j]; }
      for (let j = 0; j < n; j++) d1[j] *= 1 - c.h1[j] ** 2;
      c.d1 = d1; c.d2 = d2; return c;
    }
    const dot = (a, b) => { let t = 0; for (let i = 0; i < n; i++) t += a[i] * b[i]; return t; };
    // the NTK: how much a gradient step on one point moves the output at the other
    const kernel = (a, b) => S * S * dot(a.h2, b.h2) + dot(a.d2, b.d2) * (S * S * dot(a.h1, b.h1) + CB) + dot(a.d1, b.d1) * (CW * a.x * b.x + CB);
    const feats = xs => xs.map(x => back(fwd(x)));
    const gram = (A, Bs) => A.map(a => Bs.map(b => kernel(a, b)));
    function step(xs, ys, lr) { // full-batch gradient descent on ½ Σ (f − y)²
      const C = feats(xs), e = C.map((c, i) => lr * (c.f - ys[i]));
      C.forEach((c, k) => {
        const ek = e[k];
        for (let i = 0; i < n; i++) {
          v[i] -= ek * S * c.h2[i]; b2[i] -= ek * B * c.d2[i]; b1[i] -= ek * B * c.d1[i]; w1[i] -= ek * S0 * c.x * c.d1[i];
          const r = i * n, q = ek * S * c.d2[i]; for (let j = 0; j < n; j++) W2[r + j] -= q * c.h1[j];
        }
      });
      return C.reduce((t, c, i) => t + (c.f - ys[i]) ** 2, 0) / xs.length;
    }
    return { n, f: x => fwd(x).f, feats, gram, step, params: n * n + 4 * n };
  }
  function maxEig(M) {
    let v = M.map(() => 1), l = 0;
    for (let k = 0; k < 50; k++) { const u = M.map(r => r.reduce((t, a, j) => t + a * v[j], 0)); l = Math.hypot(...u); v = u.map(a => a / l); }
    return l;
  }
  // the real network and its linear twin, trained side by side from the same start with the same step size
  function duel(n, xs, ys, grid, seed) {
    const net = TwinNet(n, seed), X0 = net.feats(xs), G0 = net.feats(grid);
    const T0 = net.gram(X0, X0), Tg = net.gram(G0, X0), lr = 0.25 / maxEig(T0);
    const D = { net, xs, ys, grid, lr, T0, step: 0, init: G0.map(c => c.f), tw: X0.map(c => c.f), twg: G0.map(c => c.f) };
    D.advance = k => {
      while (k--) {
        // the real network's kernel can grow a lot, and steps above 2 / eigenvalue make training bounce: shrink them, for both
        if (D.step % 10 === 0) D.lr = Math.min(lr, 1 / maxEig(D.Tnow()));
        net.step(xs, ys, D.lr);
        const e = D.tw.map((f, i) => D.lr * (f - ys[i]));
        D.twg = D.twg.map((f, i) => f - Tg[i].reduce((t, a, j) => t + a * e[j], 0));
        D.tw = D.tw.map((f, i) => f - T0[i].reduce((t, a, j) => t + a * e[j], 0));
        D.step++;
      }
    };
    D.curve = () => grid.map(net.f);
    D.loss = () => xs.reduce((t, x, i) => t + (net.f(x) - ys[i]) ** 2, 0) / xs.length;
    D.Tnow = () => { const C = net.feats(xs); return net.gram(C, C); };
    D.moved = () => { const T = D.Tnow(); let a = 0, b = 0; T.forEach((r, i) => r.forEach((v, j) => { a += (v - T0[i][j]) ** 2; b += T0[i][j] ** 2; })); return Math.sqrt(a / b); };
    D.apart = () => { const c = D.curve(); return Math.sqrt(c.reduce((t, v, i) => t + (v - D.twg[i]) ** 2, 0) / c.length); };
    return D;
  }

  // ---------- the book's appendix A: information shared by two halves of the last layer, equation (A.71) ----------
  const info = (r, nu, nL) => { const m = nL / 2, a = nu * r; return m * m / 8 * a * a - m * m * (20 + 6 * m) / 48 * a ** 3; };
  const rStar = (nu, nL) => 4 / (20 + 3 * nL) / nu;

  return { rng, normals, ACT, ensemble, moments, circleNet, theory, stepK, swarm, wobble, TwinNet, duel, maxEig, info, rStar };
})();
if (typeof module !== 'undefined') module.exports = DT;
