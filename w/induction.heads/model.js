// model.js: a 2-layer, attention-only transformer, trained from scratch on letter sequences with repeats.
// Pure JS, no DOM: the page, the training Web Worker and the Node recorder all load this same file, so the recorded
// run and a live run in your browser are the same code with the same seed.
// Model: x0 = E[token] + P[position]; each layer adds the outputs of its heads to the residual stream;
// logits = x2 · U + b. No MLPs, no layer norm. Trained with Adam on next-letter cross-entropy.
(function (IH) {
  'use strict';

  const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  IH.ABC = ABC;
  IH.CFG = { V: 26, T: 32, d: 32, L: 2, H: 1, dh: 16, lr: 0.003, batch: 16, steps: 2000, seed: 6, Lmin: 4, Lmax: 10 };

  // ---------- seeded randomness (mulberry32 + Box-Muller) ----------
  IH.rng = function (seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const gauss = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const randInt = (r, n) => Math.floor(r() * n);

  // ---------- the data: random letters, then a random chunk that repeats ----------
  // A sequence is T+1 letters: a chunk of L distinct letters (L = 4..12), placed after a random prefix of p letters (any
  // length that still leaves room for two copies), repeated
  // until the end. Inputs are the first T letters, targets the last T. rep[t] = 1 when target t can be predicted by
  // copying (it lies in a repeat of the chunk), 0 when it's a fresh random letter nobody could guess.
  IH.makeSeq = function (r, cfg) {
    const { V, T } = cfg;
    const pool = Array.from({ length: V }, (_, i) => i);
    for (let i = V - 1; i > 0; i--) { const j = randInt(r, i + 1); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const s = [];
    if (cfg.data === 'many') {
      let k = 0; const next = () => pool[k++ % V];
      while (s.length < T + 1) {
        const gap = randInt(r, 4), L = 3 + randInt(r, 6), n = 2 + (r() < 0.3 ? 1 : 0);
        for (let i = 0; i < gap; i++) s.push(next());
        const chunk = []; for (let i = 0; i < L; i++) chunk.push(next());
        for (let c = 0; c < n; c++) s.push(...chunk);
      }
      s.length = T + 1;
    } else {
      const L = (cfg.Lmin || 4) + randInt(r, (cfg.Lmax || 12) - (cfg.Lmin || 4) + 1), p = randInt(r, T - L);
      const chunk = pool.slice(0, L);
      for (let i = 0; i < p; i++) s.push(randInt(r, V));
      while (s.length < T + 1) s.push(chunk[(s.length - p) % L]);
    }
    const x = s.slice(0, T), y = s.slice(1, T + 1);
    return { x, y, rep: IH.copyable(x, y) };
  };
  // rep[t] = 1 when target t can be predicted by copying: the letter x[t] appeared earlier, and what followed it
  // then is what follows now. Works for any sequence, including one you type.
  IH.copyable = function (x, y) {
    const rep = new Uint8Array(x.length);
    for (let t = 1; t < x.length; t++) for (let j = 0; j < t; j++) if (x[j] === x[t] && y && y[j] === y[t]) { rep[t] = 1; break; }
    return rep;
  };

  // ---------- parameters: one flat Float64Array, named views into it ----------
  function layout(cfg) {
    const { V, T, d, L, H, dh } = cfg, spec = [];
    spec.push(['E', V * d], ['P', T * d]);
    for (let l = 0; l < L; l++) for (let h = 0; h < H; h++) for (const w of ['q', 'k', 'v']) spec.push([`W${w}${l}${h}`, d * dh]);
    for (let l = 0; l < L; l++) for (let h = 0; h < H; h++) spec.push([`Wo${l}${h}`, dh * d]);
    spec.push(['U', d * V], ['b', V]);
    let off = 0; const at = {};
    for (const [n, size] of spec) { at[n] = [off, size]; off += size; }
    return { at, size: off };
  }
  function views(cfg, buf) {
    const { at } = layout(cfg), v = {};
    for (const n in at) v[n] = buf.subarray(at[n][0], at[n][0] + at[n][1]);
    return v;
  }
  IH.layout = layout;
  IH.views = views;

  IH.init = function (cfg, seed) {
    const { size, at } = layout(cfg), buf = new Float64Array(size), r = IH.rng(seed);
    for (const n in at) {
      const [o, s] = at[n];
      const std = n === 'b' ? 0 : n === 'E' || n === 'P' ? 0.3 : n === 'U' ? 1 / Math.sqrt(cfg.d) : 1 / Math.sqrt(cfg.d);
      for (let i = 0; i < s; i++) buf[o + i] = std * gauss(r);
    }
    const w = views(cfg, buf);
    if (cfg.pos === 'sin') IH.sinPositions(cfg, w.P);
    return { cfg, buf, w };
  };
  // fixed position codes (the original Transformer's): pairs of sin/cos waves of different speeds, never trained
  IH.sinPositions = function (cfg, P) {
    const { T, d } = cfg, sc = cfg.posScale || 1;
    for (let t = 0; t < T; t++) for (let i = 0; i < d / 2; i++) {
      const f = Math.pow(cfg.posBase || 100, -2 * i / d);
      P[t * d + 2 * i] = sc * Math.sin(t * f); P[t * d + 2 * i + 1] = sc * Math.cos(t * f);
    }
    return P;
  };
  IH.fromBuffer = (cfg, buf) => ({ cfg, buf, w: views(cfg, buf) });

  // ---------- forward (and optional backward) for one sequence ----------
  // knock: Set of "l,h" strings, heads whose output is zeroed (ablation). cut: {q, k, v} booleans, forward only: layer 2
  // builds that part from x0 instead of x1, so it can't see what layer 1 wrote. Returns the loss and, if grad is given,
  // accumulates d(loss)/d(params) into it, scaled by `scale`.
  function run(m, x, y, knock, grad, scale, keep, cut) {
    const { V, T: Tmax, d, L, H, dh } = m.cfg, w = m.w, T = x.length, sc = 1 / Math.sqrt(dh);
    const X = [new Float64Array(T * d)];
    for (let t = 0; t < T; t++) for (let j = 0; j < d; j++) X[0][t * d + j] = w.E[x[t] * d + j] + w.P[t * d + j];
    const C = []; // per layer, per head: {Q, K, Vv, A, Z}
    for (let l = 0; l < L; l++) {
      const Xi = X[l], Xo = Float64Array.from(Xi), cl = [];
      for (let h = 0; h < H; h++) {
        const Wq = w[`Wq${l}${h}`], Wk = w[`Wk${l}${h}`], Wv = w[`Wv${l}${h}`], Wo = w[`Wo${l}${h}`];
        const Q = new Float64Array(T * dh), K = new Float64Array(T * dh), Vv = new Float64Array(T * dh);
        if (cut && l > 0 && (cut.q || cut.k || cut.v)) {
          // path ablation: this head's query, key or value reads the stream *without* layer 1's output (just x0)
          for (const [M, Wm, src] of [[Q, Wq, cut.q ? X[0] : Xi], [K, Wk, cut.k ? X[0] : Xi], [Vv, Wv, cut.v ? X[0] : Xi]])
            for (let t = 0; t < T; t++) for (let i = 0; i < d; i++) {
              const xv = src[t * d + i];
              for (let e = 0; e < dh; e++) M[t * dh + e] += xv * Wm[i * dh + e];
            }
        } else for (let t = 0; t < T; t++) for (let i = 0; i < d; i++) {
          const xv = Xi[t * d + i]; if (xv === 0) continue;
          for (let e = 0; e < dh; e++) { Q[t * dh + e] += xv * Wq[i * dh + e]; K[t * dh + e] += xv * Wk[i * dh + e]; Vv[t * dh + e] += xv * Wv[i * dh + e]; }
        }
        const A = new Float64Array(T * T), Z = new Float64Array(T * dh);
        for (let t = 0; t < T; t++) {
          let mx = -Infinity;
          for (let s = 0; s <= t; s++) {
            let v = 0; for (let e = 0; e < dh; e++) v += Q[t * dh + e] * K[s * dh + e];
            v *= sc; A[t * T + s] = v; if (v > mx) mx = v;
          }
          let sum = 0;
          for (let s = 0; s <= t; s++) { const e = Math.exp(A[t * T + s] - mx); A[t * T + s] = e; sum += e; }
          for (let s = 0; s <= t; s++) {
            const a = (A[t * T + s] /= sum);
            for (let e = 0; e < dh; e++) Z[t * dh + e] += a * Vv[s * dh + e];
          }
        }
        const off = knock && knock.has(l + ',' + h);
        if (!off) for (let t = 0; t < T; t++) for (let e = 0; e < dh; e++) {
          const z = Z[t * dh + e]; if (z === 0) continue;
          for (let j = 0; j < d; j++) Xo[t * d + j] += z * Wo[e * d + j];
        }
        cl.push({ Q, K, Vv, A, Z, off });
      }
      C.push(cl); X.push(Xo);
    }
    const XL = X[L], logits = new Float64Array(T * V), probs = new Float64Array(T * V);
    let loss = 0; const losses = new Float64Array(T);
    for (let t = 0; t < T; t++) {
      let mx = -Infinity;
      for (let c = 0; c < V; c++) {
        let v = w.b[c]; for (let j = 0; j < d; j++) v += XL[t * d + j] * w.U[j * V + c];
        logits[t * V + c] = v; if (v > mx) mx = v;
      }
      let sum = 0;
      for (let c = 0; c < V; c++) { const e = Math.exp(logits[t * V + c] - mx); probs[t * V + c] = e; sum += e; }
      for (let c = 0; c < V; c++) probs[t * V + c] /= sum;
      if (y) { const l1 = -Math.log(Math.max(1e-12, probs[t * V + y[t]])); losses[t] = l1; loss += l1; }
    }
    const out = { loss: y ? loss / T : NaN, losses, probs, logits };
    if (keep) { out.X = X; out.C = C; }
    if (!grad) return out;

    // ---------- backward ----------
    const g = grad.w;
    let dX = new Float64Array(T * d);
    for (let t = 0; t < T; t++) for (let c = 0; c < V; c++) {
      const dl = (probs[t * V + c] - (c === y[t] ? 1 : 0)) * scale / T;
      if (dl === 0) continue;
      g.b[c] += dl;
      for (let j = 0; j < d; j++) { g.U[j * V + c] += XL[t * d + j] * dl; dX[t * d + j] += w.U[j * V + c] * dl; }
    }
    for (let l = L - 1; l >= 0; l--) {
      const Xi = X[l], dXi = Float64Array.from(dX); // residual path
      for (let h = 0; h < H; h++) {
        const { Q, K, Vv, A, Z, off } = C[l][h];
        if (off) continue;
        const Wq = w[`Wq${l}${h}`], Wk = w[`Wk${l}${h}`], Wv = w[`Wv${l}${h}`], Wo = w[`Wo${l}${h}`];
        const gq = g[`Wq${l}${h}`], gk = g[`Wk${l}${h}`], gv = g[`Wv${l}${h}`], go = g[`Wo${l}${h}`];
        const dZ = new Float64Array(T * dh);
        for (let t = 0; t < T; t++) for (let e = 0; e < dh; e++) {
          const z = Z[t * dh + e]; let s = 0;
          for (let j = 0; j < d; j++) { const dy = dX[t * d + j]; go[e * d + j] += z * dy; s += Wo[e * d + j] * dy; }
          dZ[t * dh + e] = s;
        }
        const dQ = new Float64Array(T * dh), dK = new Float64Array(T * dh), dV = new Float64Array(T * dh);
        const dA = new Float64Array(T);
        for (let t = 0; t < T; t++) {
          let dot = 0;
          for (let s = 0; s <= t; s++) {
            const a = A[t * T + s]; let v = 0;
            for (let e = 0; e < dh; e++) { v += dZ[t * dh + e] * Vv[s * dh + e]; dV[s * dh + e] += a * dZ[t * dh + e]; }
            dA[s] = v; dot += a * v;
          }
          for (let s = 0; s <= t; s++) {
            const ds = A[t * T + s] * (dA[s] - dot) * sc;
            if (ds === 0) continue;
            for (let e = 0; e < dh; e++) { dQ[t * dh + e] += ds * K[s * dh + e]; dK[s * dh + e] += ds * Q[t * dh + e]; }
          }
        }
        for (let t = 0; t < T; t++) for (let i = 0; i < d; i++) {
          const xv = Xi[t * d + i]; let s = 0;
          for (let e = 0; e < dh; e++) {
            const q = dQ[t * dh + e], k = dK[t * dh + e], v = dV[t * dh + e];
            gq[i * dh + e] += xv * q; gk[i * dh + e] += xv * k; gv[i * dh + e] += xv * v;
            s += Wq[i * dh + e] * q + Wk[i * dh + e] * k + Wv[i * dh + e] * v;
          }
          dXi[t * d + i] += s;
        }
      }
      dX = dXi;
    }
    for (let t = 0; t < T; t++) for (let j = 0; j < d; j++) { const v = dX[t * d + j]; g.E[x[t] * d + j] += v; g.P[t * d + j] += v; }
    return out;
  }
  IH.run = run;
  IH.forward = (m, x, opts = {}) => run(m, x, opts.y || null, opts.knock || null, null, 1, true, opts.cut || null);

  // ---------- training ----------
  IH.trainer = function (cfg = IH.CFG) {
    const m = IH.init(cfg, cfg.seed), n = m.buf.length;
    const grad = { buf: new Float64Array(n) }; grad.w = views(cfg, grad.buf);
    const mo = new Float64Array(n), ve = new Float64Array(n), data = IH.rng(cfg.seed * 1000 + 1);
    let step = 0;
    return {
      m,
      get step() { return step; },
      // one Adam step on a fresh batch; returns the mean loss and the loss on the copyable positions only
      step1() {
        grad.buf.fill(0);
        let loss = 0, lr = 0, nr = 0;
        for (let b = 0; b < cfg.batch; b++) {
          const s = IH.makeSeq(data, cfg);
          const o = run(m, s.x, s.y, null, grad, 1 / cfg.batch, false);
          loss += o.loss;
          for (let t = 0; t < cfg.T; t++) if (s.rep[t]) { lr += o.losses[t]; nr++; }
        }
        step++;
        const b1 = 0.9, b2 = 0.99, eps = 1e-8, c1 = 1 - Math.pow(b1, step), c2 = 1 - Math.pow(b2, step);
        const buf = m.buf, gb = grad.buf, rate = cfg.lr;
        if (cfg.pos === 'sin') grad.w.P.fill(0); // fixed position codes: not trained
        for (let i = 0; i < n; i++) {
          const gi = gb[i];
          mo[i] = b1 * mo[i] + (1 - b1) * gi; ve[i] = b2 * ve[i] + (1 - b2) * gi * gi;
          buf[i] -= rate * (mo[i] / c1) / (Math.sqrt(ve[i] / c2) + eps);
        }
        return { loss: loss / cfg.batch, copy: lr / Math.max(1, nr) };
      },
    };
  };

  // ---------- what each head is doing ----------
  // A fixed probe set (its own seed): sequences built like the training data.
  IH.probeSet = function (cfg, n = 24, seed = 4242) {
    const r = IH.rng(seed), out = [];
    for (let i = 0; i < n; i++) out.push(IH.makeSeq(r, cfg));
    return out;
  };
  // previous-token score: mean attention from position t to t − 1 (over t ≥ 1).
  // induction score: on copyable positions, total attention on the positions just after an earlier copy of the
  // current letter (every s ≤ t with x[s − 1] = x[t]): the letters that came next last time.
  // loss: mean loss on fresh letters and on copyable letters; knock: optional Set of heads to zero out.
  IH.measure = function (m, probes, knock, cut) {
    const { L, H } = m.cfg;
    const prev = [], ind = [];
    for (let l = 0; l < L; l++) { prev.push(new Array(H).fill(0)); ind.push(new Array(H).fill(0)); }
    let np = 0, ni = 0, lf = 0, nf = 0, lc = 0, nc = 0, hit = 0;
    for (const s of probes) {
      const o = IH.forward(m, s.x, { y: s.y, knock, cut }), T = s.x.length;
      for (let t = 0; t < T; t++) {
        if (s.rep[t]) { lc += o.losses[t]; nc++; } else { lf += o.losses[t]; nf++; }
        if (s.rep[t]) {
          let best = 0; for (let c = 1; c < m.cfg.V; c++) if (o.probs[t * m.cfg.V + c] > o.probs[t * m.cfg.V + best]) best = c;
          if (best === s.y[t]) hit++;
        }
      }
      for (let l = 0; l < L; l++) for (let h = 0; h < H; h++) {
        const A = o.C[l][h].A;
        for (let t = 1; t < T; t++) prev[l][h] += A[t * T + t - 1];
        for (let t = 0; t < T; t++) if (s.rep[t]) for (let j = 1; j <= t; j++) if (s.x[j - 1] === s.x[t]) ind[l][h] += A[t * T + j];
      }
      np += T - 1;
      for (let t = 0; t < T; t++) if (s.rep[t]) ni++;
    }
    for (let l = 0; l < L; l++) for (let h = 0; h < H; h++) { prev[l][h] /= np; ind[l][h] /= Math.max(1, ni); }
    return { prev, ind, lossFresh: lf / Math.max(1, nf), lossCopy: lc / Math.max(1, nc), copyAcc: hit / Math.max(1, nc) };
  };
})(typeof globalThis !== 'undefined' ? (globalThis.IH = globalThis.IH || {}) : (self.IH = self.IH || {}));

// ---------- half-precision snapshots (the recorded run ships its weights as float16, base64) ----------
(function (IH) {
  'use strict';
  IH.f16decode = function (b64) {
    const bin = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
    const n = bin.length >> 1, out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const h = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8);
      const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, f = h & 1023;
      out[i] = e === 0 ? s * f * Math.pow(2, -24) : e === 31 ? (f ? NaN : s * Infinity) : s * (1 + f / 1024) * Math.pow(2, e - 15);
    }
    return out;
  };
})(typeof globalThis !== 'undefined' ? globalThis.IH : self.IH);
