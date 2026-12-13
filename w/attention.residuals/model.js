// model.js: a small pre-norm GPT on tiny.gpt's names, with plain residuals or Attention Residuals (AttnRes).
// Pure JS, no DOM: the page, the training Web Worker and the Node recorder all load this same file, so a recorded run
// and a live run in your browser are the same code with the same seed (and give the same numbers).
//
// Counting follows the AttnRes paper (arXiv 2603.15031, §2): attention and MLP are separate "layers", so a model with
// L blocks has 2L layers. Layer l reads an input h_l, and writes an output f_l = layer(LayerNorm(h_l)).
//   plain residual:  h_{l+1} = h_l + f_l, so h_l = v_0 + f_1 + ... + f_{l-1}     (v_0 = the token's embedding)
//   AttnRes (full):  h_l = sum_i a_{i->l} v_i over the sources v_0 = embedding, v_i = f_i (i < l),
//                    a_{i->l} = softmax_i( w_l . RMSNorm(v_i) ), w_l a learned vector per layer, initialised to 0.
//   Block AttnRes:   sources are the finished blocks' sums b_0 = embedding, b_1 ... b_{n-1}, plus the current block's
//                    partial sum when it isn't empty (paper eq. 6). S = layers per block; S = 1 is full AttnRes.
//   The output also has its own query: the final LayerNorm reads sum_i a_{i->out} v_i (paper Fig. 1).
(function (AR) {
  'use strict';

  AR.CFG = { V: 38, T: 26, d: 32, L: 8, H: 4, ff: 4, res: 'plain', S: 1, lr: 0.003, warm: 100, minLr: 0.1, steps: 2000, batch: 32, seed: 1, wd: 0.01, std: 0.02 };

  // ---------- seeded randomness (mulberry32 + Box-Muller) ----------
  AR.rng = function (seed) {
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

  // ---------- parameters: one flat Float64Array, named views ----------
  AR.layout = function (cfg) {
    const { V, T, d, L, ff } = cfg, spec = [];
    spec.push(['wte', V * d, 'w'], ['wpe', T * d, 'w']);
    for (let b = 0; b < L; b++) {
      const p = `h.${b}.`;
      spec.push([p + 'ln_1.g', d, 'one'], [p + 'ln_1.b', d, 'zero'], [p + 'attn.W', d * 3 * d, 'w'], [p + 'attn.b', 3 * d, 'zero'],
        [p + 'proj.W', d * d, 'w'], [p + 'proj.b', d, 'zero'], [p + 'ln_2.g', d, 'one'], [p + 'ln_2.b', d, 'zero'],
        [p + 'fc.W', d * ff * d, 'w'], [p + 'fc.b', ff * d, 'zero'], [p + 'fc2.W', ff * d * d, 'w'], [p + 'fc2.b', d, 'zero']);
    }
    if (cfg.res === 'attn') for (let l = 0; l <= 2 * L; l++) spec.push([`res.${l}.w`, d, 'zero'], [`res.${l}.g`, d, 'one']);
    spec.push(['ln_f.g', d, 'one'], ['ln_f.b', d, 'zero'], ['head.W', d * V, 'w'], ['head.b', V, 'zero']);
    let off = 0; const at = {};
    for (const [n, size, init] of spec) { at[n] = [off, size, init]; off += size; }
    return { at, size: off };
  };
  const views = (cfg, buf) => { const { at } = AR.layout(cfg), v = {}; for (const n in at) v[n] = buf.subarray(at[n][0], at[n][0] + at[n][1]); return v; };
  AR.views = views;
  AR.init = function (cfg) {
    const { at, size } = AR.layout(cfg), buf = new Float64Array(size), r = AR.rng(cfg.seed);
    for (const n in at) {
      const [o, s, init] = at[n];
      for (let i = 0; i < s; i++) buf[o + i] = init === 'one' ? 1 : init === 'zero' ? 0 : cfg.std * gauss(r);
    }
    return { cfg, buf, w: views(cfg, buf) };
  };
  AR.fromBuffer = (cfg, buf) => { const b = Float64Array.from(buf); return { cfg, buf: b, w: views(cfg, b) }; };

  // ---------- ops: each returns its output and pushes a backward closure on the tape ----------
  // A tensor is {v: values, g: gradient (allocated on first use), r: rows, c: cols}.
  const T_ = (r, c, v) => ({ v: v || new Float64Array(r * c), g: null, r, c });
  const G = (x) => x.g || (x.g = new Float64Array(x.v.length));

  function linear(tape, x, W, b, gW, gb, n) {
    const { r, c } = x, y = T_(r, n), X = x.v, Y = y.v;
    for (let t = 0; t < r; t++) {
      const yo = t * n, xo = t * c;
      for (let j = 0; j < n; j++) Y[yo + j] = b[j];
      for (let i = 0; i < c; i++) { const xv = X[xo + i], wo = i * n; for (let j = 0; j < n; j++) Y[yo + j] += xv * W[wo + j]; }
    }
    if (tape) tape.push(() => {
      if (!y.g) return;
      const dY = y.g, dX = G(x);
      for (let t = 0; t < r; t++) {
        const yo = t * n, xo = t * c;
        for (let j = 0; j < n; j++) gb[j] += dY[yo + j];
        for (let i = 0; i < c; i++) {
          const xv = X[xo + i], wo = i * n; let s = 0;
          for (let j = 0; j < n; j++) { const dy = dY[yo + j]; gW[wo + j] += xv * dy; s += W[wo + j] * dy; }
          dX[xo + i] += s;
        }
      }
    });
    return y;
  }

  function layerNorm(tape, x, g, b, gg, gb) {
    const { r, c } = x, y = T_(r, c), X = x.v, Y = y.v, Z = new Float64Array(r * c), inv = new Float64Array(r);
    for (let t = 0; t < r; t++) {
      const o = t * c; let mu = 0; for (let i = 0; i < c; i++) mu += X[o + i]; mu /= c;
      let v = 0; for (let i = 0; i < c; i++) { const e = X[o + i] - mu; v += e * e; } v /= c;
      const s = 1 / Math.sqrt(v + 1e-5); inv[t] = s;
      for (let i = 0; i < c; i++) { const z = (X[o + i] - mu) * s; Z[o + i] = z; Y[o + i] = z * g[i] + b[i]; }
    }
    if (tape) tape.push(() => {
      if (!y.g) return;
      const dY = y.g, dX = G(x);
      for (let t = 0; t < r; t++) {
        const o = t * c; let m1 = 0, m2 = 0;
        for (let i = 0; i < c; i++) { const dz = dY[o + i] * g[i]; gg[i] += dY[o + i] * Z[o + i]; gb[i] += dY[o + i]; m1 += dz; m2 += dz * Z[o + i]; }
        m1 /= c; m2 /= c;
        for (let i = 0; i < c; i++) dX[o + i] += inv[t] * (dY[o + i] * g[i] - m1 - Z[o + i] * m2);
      }
    });
    return y;
  }

  const GC = Math.sqrt(2 / Math.PI);
  function gelu(tape, x) {
    const y = T_(x.r, x.c), X = x.v, Y = y.v, th = new Float64Array(X.length);
    for (let i = 0; i < X.length; i++) { const u = X[i], t = Math.tanh(GC * (u + 0.044715 * u * u * u)); th[i] = t; Y[i] = 0.5 * u * (1 + t); }
    if (tape) tape.push(() => {
      if (!y.g) return;
      const dY = y.g, dX = G(x);
      for (let i = 0; i < X.length; i++) {
        const u = X[i], t = th[i];
        dX[i] += dY[i] * (0.5 * (1 + t) + 0.5 * u * (1 - t * t) * GC * (1 + 3 * 0.044715 * u * u));
      }
    });
    return y;
  }

  function add(tape, a, b) {
    const y = T_(a.r, a.c), Y = y.v;
    for (let i = 0; i < Y.length; i++) Y[i] = a.v[i] + b.v[i];
    if (tape) tape.push(() => { if (!y.g) return; const da = G(a), db = G(b); for (let i = 0; i < Y.length; i++) { da[i] += y.g[i]; db[i] += y.g[i]; } });
    return y;
  }

  // causal multi-head attention on packed qkv [T, 3d]; returns [T, d] (before the output projection)
  function attention(tape, qkv, H, keepAtt) {
    const T = qkv.r, d = qkv.c / 3, dk = d / H, sc = 1 / Math.sqrt(dk), Q = qkv.v, y = T_(T, d), Y = y.v;
    const A = new Float64Array(H * T * T);
    for (let h = 0; h < H; h++) {
      const qo = h * dk, ko = d + h * dk, vo = 2 * d + h * dk, ao = h * T * T;
      for (let i = 0; i < T; i++) {
        let mx = -Infinity;
        for (let j = 0; j <= i; j++) {
          let s = 0; for (let e = 0; e < dk; e++) s += Q[i * 3 * d + qo + e] * Q[j * 3 * d + ko + e];
          s *= sc; A[ao + i * T + j] = s; if (s > mx) mx = s;
        }
        let sum = 0;
        for (let j = 0; j <= i; j++) { const e = Math.exp(A[ao + i * T + j] - mx); A[ao + i * T + j] = e; sum += e; }
        for (let j = 0; j <= i; j++) {
          const a = (A[ao + i * T + j] /= sum);
          for (let e = 0; e < dk; e++) Y[i * d + h * dk + e] += a * Q[j * 3 * d + vo + e];
        }
      }
    }
    if (tape) tape.push(() => {
      if (!y.g) return;
      const dY = y.g, dQ = G(qkv), dA = new Float64Array(T);
      for (let h = 0; h < H; h++) {
        const qo = h * dk, ko = d + h * dk, vo = 2 * d + h * dk, ao = h * T * T;
        for (let i = 0; i < T; i++) {
          let dot = 0;
          for (let j = 0; j <= i; j++) {
            const a = A[ao + i * T + j]; let s = 0;
            for (let e = 0; e < dk; e++) { const dy = dY[i * d + h * dk + e]; s += dy * Q[j * 3 * d + vo + e]; dQ[j * 3 * d + vo + e] += a * dy; }
            dA[j] = s; dot += a * s;
          }
          for (let j = 0; j <= i; j++) {
            const ds = A[ao + i * T + j] * (dA[j] - dot) * sc;
            if (ds === 0) continue;
            for (let e = 0; e < dk; e++) { dQ[i * 3 * d + qo + e] += ds * Q[j * 3 * d + ko + e]; dQ[j * 3 * d + ko + e] += ds * Q[i * 3 * d + qo + e]; }
          }
        }
      }
    });
    y.att = keepAtt ? A : null;
    return y;
  }

  // AttnRes over depth: h[t] = sum_i a_i[t] v_i[t], a[t] = softmax_i( w . (g * v_i[t] / rms(v_i[t])) )
  // srcs: list of [T, d] tensors. Returns h and the weights alpha [T, n].
  function depthMix(tape, srcs, w, g, gw, gg) {
    const n = srcs.length, T = srcs[0].r, d = srcs[0].c, y = T_(T, d), Y = y.v;
    const alpha = new Float64Array(T * n), rinv = new Float64Array(T * n);
    for (let t = 0; t < T; t++) {
      let mx = -Infinity;
      for (let i = 0; i < n; i++) {
        const V = srcs[i].v, o = t * d; let ms = 0;
        for (let e = 0; e < d; e++) ms += V[o + e] * V[o + e];
        const ri = 1 / Math.sqrt(ms / d + 1e-6); rinv[t * n + i] = ri;
        let s = 0; for (let e = 0; e < d; e++) s += w[e] * g[e] * V[o + e] * ri;
        alpha[t * n + i] = s; if (s > mx) mx = s;
      }
      let sum = 0;
      for (let i = 0; i < n; i++) { const e = Math.exp(alpha[t * n + i] - mx); alpha[t * n + i] = e; sum += e; }
      for (let i = 0; i < n; i++) {
        const a = (alpha[t * n + i] /= sum), V = srcs[i].v, o = t * d;
        for (let e = 0; e < d; e++) Y[o + e] += a * V[o + e];
      }
    }
    if (tape) tape.push(() => {
      if (!y.g) return;
      const dY = y.g, da = new Float64Array(n), kn = new Float64Array(d);
      for (let t = 0; t < T; t++) {
        const o = t * d; let dot = 0;
        for (let i = 0; i < n; i++) { const V = srcs[i].v; let s = 0; for (let e = 0; e < d; e++) s += dY[o + e] * V[o + e]; da[i] = s; dot += alpha[t * n + i] * s; }
        for (let i = 0; i < n; i++) {
          const V = srcs[i].v, dV = G(srcs[i]), a = alpha[t * n + i], ri = rinv[t * n + i];
          for (let e = 0; e < d; e++) dV[o + e] += a * dY[o + e];
          const ds = a * (da[i] - dot);
          if (ds === 0) continue;
          // s = sum_e w_e g_e x_e, x = V * ri (RMS-normalised)
          let m = 0;
          for (let e = 0; e < d; e++) { const x = V[o + e] * ri; kn[e] = ds * w[e] * g[e]; gw[e] += ds * g[e] * x; gg[e] += ds * w[e] * x; m += kn[e] * x; }
          m /= d;
          for (let e = 0; e < d; e++) dV[o + e] += ri * (kn[e] - V[o + e] * ri * m);
        }
      }
    });
    y.alpha = alpha;
    return y;
  }

  // ---------- one sequence: forward, and backward when grad is given ----------
  // ids: token ids (length n+1: inputs are ids[0..n-1], targets ids[1..n]).
  // opts: keep (return every layer's input, output, sources and weights in info), probs (return the guesses),
  // query: {l, w} replaces layer l's AttnRes query (l = 1..2L, 2L + 1 = the output) by w, for the page's drag demo.
  // Returns {loss, losses, probs?, info?}.
  AR.run = function (m, ids, grad, scale, opts) {
    opts = opts || {};
    const cfg = m.cfg, { V, d, L, H, ff } = cfg, w = m.w, gw = grad ? grad.w : null, n = ids.length - 1;
    const tape = grad ? [] : null, keep = opts.keep;
    const z = (k) => (gw ? gw[k] : null);
    // embedding
    const x0 = T_(n, d);
    for (let t = 0; t < n; t++) for (let e = 0; e < d; e++) x0.v[t * d + e] = w.wte[ids[t] * d + e] + w.wpe[t * d + e];
    if (tape) tape.push(() => {
      if (!x0.g) return;
      for (let t = 0; t < n; t++) for (let e = 0; e < d; e++) { const g = x0.g[t * d + e]; gw.wte[ids[t] * d + e] += g; gw.wpe[t * d + e] += g; }
    });
    const attn = cfg.res === 'attn', S = cfg.S || 1;
    const outs = [x0];                 // v_0 = embedding, then each layer's output f_l
    const blocks = [x0];               // Block AttnRes: finished block sums b_0 ... (b_0 = embedding)
    let partial = null, inLayer = 0;   // current block's partial sum and how many layers are in it
    let h = x0;                        // plain residual stream
    const info = keep ? { x0: x0.v, h: [], f: [], alpha: [], srcs: [], att: [] } : null;
    const layerIn = (l) => {           // the input h_l of layer l (1-based)
      if (!attn) return h;
      const srcs = partial ? blocks.concat([partial]) : blocks.slice();
      const q = opts.query && opts.query.l === l ? opts.query.w : w[`res.${l - 1}.w`];
      const r = depthMix(tape, srcs, q, w[`res.${l - 1}.g`], z(`res.${l - 1}.w`), z(`res.${l - 1}.g`));
      if (keep) { info.alpha.push(r.alpha); info.srcs.push(srcs.map((x) => x.v)); }
      return r;
    };
    const layerOut = (hin, f) => {
      outs.push(f);
      if (!attn) { h = add(tape, hin, f); return; }
      partial = partial ? add(tape, partial, f) : f;
      if (++inLayer === S) { blocks.push(partial); partial = null; inLayer = 0; }
    };
    for (let b = 0; b < L; b++) {
      const p = `h.${b}.`;
      // attention layer (l = 2b + 1)
      let hin = layerIn(2 * b + 1);
      let a = layerNorm(tape, hin, w[p + 'ln_1.g'], w[p + 'ln_1.b'], z(p + 'ln_1.g'), z(p + 'ln_1.b'));
      a = linear(tape, a, w[p + 'attn.W'], w[p + 'attn.b'], z(p + 'attn.W'), z(p + 'attn.b'), 3 * d);
      a = attention(tape, a, H, keep);
      if (keep) info.att.push(a.att);
      a = linear(tape, a, w[p + 'proj.W'], w[p + 'proj.b'], z(p + 'proj.W'), z(p + 'proj.b'), d);
      if (keep) { info.h.push(hin.v); info.f.push(a.v); }
      layerOut(hin, a);
      // MLP layer (l = 2b + 2)
      hin = layerIn(2 * b + 2);
      let u = layerNorm(tape, hin, w[p + 'ln_2.g'], w[p + 'ln_2.b'], z(p + 'ln_2.g'), z(p + 'ln_2.b'));
      u = linear(tape, u, w[p + 'fc.W'], w[p + 'fc.b'], z(p + 'fc.W'), z(p + 'fc.b'), ff * d);
      u = gelu(tape, u);
      u = linear(tape, u, w[p + 'fc2.W'], w[p + 'fc2.b'], z(p + 'fc2.W'), z(p + 'fc2.b'), d);
      if (keep) { info.h.push(hin.v); info.f.push(u.v); }
      layerOut(hin, u);
    }
    // output: plain = the stream; AttnRes = its own query over all sources (a finished last block included)
    let hout;
    if (attn) {
      const srcs = partial ? blocks.concat([partial]) : blocks.slice();
      const q = opts.query && opts.query.l === 2 * L + 1 ? opts.query.w : w[`res.${2 * L}.w`];
      hout = depthMix(tape, srcs, q, w[`res.${2 * L}.g`], z(`res.${2 * L}.w`), z(`res.${2 * L}.g`));
      if (keep) { info.alpha.push(hout.alpha); info.srcs.push(srcs.map((x) => x.v)); }
    } else hout = h;
    if (keep) info.h.push(hout.v);
    let o = layerNorm(tape, hout, w['ln_f.g'], w['ln_f.b'], z('ln_f.g'), z('ln_f.b'));
    const logits = linear(tape, o, w['head.W'], w['head.b'], z('head.W'), z('head.b'), V);
    // cross-entropy
    const P = new Float64Array(n * V), losses = new Float64Array(n); let loss = 0;
    for (let t = 0; t < n; t++) {
      let mx = -Infinity; for (let c = 0; c < V; c++) mx = Math.max(mx, logits.v[t * V + c]);
      let s = 0; for (let c = 0; c < V; c++) { const e = Math.exp(logits.v[t * V + c] - mx); P[t * V + c] = e; s += e; }
      for (let c = 0; c < V; c++) P[t * V + c] /= s;
      losses[t] = -Math.log(Math.max(1e-12, P[t * V + ids[t + 1]])); loss += losses[t];
    }
    loss /= n;
    if (grad) {
      const dl = G(logits), k = scale / n;
      for (let t = 0; t < n; t++) for (let c = 0; c < V; c++) dl[t * V + c] = (P[t * V + c] - (c === ids[t + 1] ? 1 : 0)) * k;
      for (let i = tape.length - 1; i >= 0; i--) tape[i]();
    }
    return { loss, losses, probs: opts.probs ? P : null, info };
  };

  // ---------- data: tiny.gpt's names as token ids ----------
  // vocab exactly as tiny.gpt builds it: '.' = 0, the 8 emoji = 1..8, then the 29 characters by code point.
  AR.data = function (DATA) {
    const types = DATA.types.map((t) => t.emoji), set = new Set();
    for (const [, nm] of DATA.train.concat(DATA.val)) for (const c of nm) set.add(c);
    const itos = ['.', ...types, ...[...set].sort((a, b) => a.codePointAt(0) - b.codePointAt(0))];
    const stoi = new Map(itos.map((s, i) => [s, i]));
    const enc = ([ti, nm]) => [1 + ti, ...[...nm].map((c) => stoi.get(c)), 0];
    return { itos, stoi, enc, train: DATA.train.map(enc), val: DATA.val.map(enc) };
  };

  // ---------- training: AdamW, warm-up then cosine (tiny.gpt's schedule) ----------
  AR.lrAt = (cfg, step) => step < cfg.warm ? cfg.lr * (step + 1) / cfg.warm
    : cfg.lr * (cfg.minLr + (1 - cfg.minLr) * 0.5 * (1 + Math.cos(Math.PI * Math.min(1, (step - cfg.warm) / Math.max(1, cfg.steps - cfg.warm)))));
  AR.trainer = function (cfg, data) {
    const m = AR.init(cfg), n = m.buf.length, { at } = AR.layout(cfg);
    const grad = { buf: new Float64Array(n) }; grad.w = views(cfg, grad.buf);
    const decay = new Uint8Array(n);   // weight decay on the matrices only
    for (const k in at) if (at[k][2] === 'w') decay.fill(1, at[k][0], at[k][0] + at[k][1]);
    const frozen = [];                 // cfg.freezeQ: AttnRes queries stay at 0 (a fixed, even average over depth)
    if (cfg.freezeQ) for (const k in at) if (/^res\.\d+\.w$/.test(k)) frozen.push(at[k]);
    const mo = new Float64Array(n), ve = new Float64Array(n), r = AR.rng(cfg.seed * 7919 + 13);
    let step = 0;
    return {
      m,
      get step() { return step; },
      step1() {
        grad.buf.fill(0);
        let loss = 0;
        for (let b = 0; b < cfg.batch; b++) {
          const ids = data.train[Math.floor(r() * data.train.length)];
          loss += AR.run(m, ids, grad, 1 / cfg.batch).loss;
        }
        for (const [o, sz] of frozen) grad.buf.fill(0, o, o + sz);
        const lr = AR.lrAt(cfg, step);
        step++;
        const b1 = 0.9, b2 = 0.999, eps = 1e-8, c1 = 1 - Math.pow(b1, step), c2 = 1 - Math.pow(b2, step), buf = m.buf, gb = grad.buf;
        let gn = 0; for (let i = 0; i < n; i++) gn += gb[i] * gb[i];
        for (let i = 0; i < n; i++) {
          const gi = gb[i];
          mo[i] = b1 * mo[i] + (1 - b1) * gi; ve[i] = b2 * ve[i] + (1 - b2) * gi * gi;
          if (decay[i]) buf[i] -= lr * cfg.wd * buf[i];
          buf[i] -= lr * (mo[i] / c1) / (Math.sqrt(ve[i] / c2) + eps);
        }
        return { loss: loss / cfg.batch, gnorm: Math.sqrt(gn) };
      },
    };
  };

  AR.evalLoss = function (m, list) {
    let s = 0, k = 0;
    for (const ids of list) { const o = AR.run(m, ids, null, 1); s += o.loss * (ids.length - 1); k += ids.length - 1; }
    return s / k;
  };

  // ---------- what depth does: sizes and shares, averaged over every token of a probe list ----------
  // Sizes are lengths of the d numbers (as in tiny.gpt: a layer norm's output has size sqrt(d) before its gain).
  // For each layer l (1..2L) and the output (index 2L): size of its input h_l; for each layer, the size of its output
  // f_l and the ratio |f_l| / |h_l| (how far one layer moves what it read). share[l][i]: how much of h_l comes from
  // source i, the projection (w_i v_i . h_l) / |h_l|^2 (w_i = 1 for a plain residual, alpha_{i->l} for AttnRes):
  // these add up to 1 exactly. With AttnRes, alpha[l][i] is the mean weight (sources are blocks for Block AttnRes).
  const size = (v, o, d) => { let s = 0; for (let e = 0; e < d; e++) s += v[o + e] * v[o + e]; return Math.sqrt(s); };
  // per-token sources and weights of layer l's input (plain: v_0..v_{l-1}, weights 1)
  AR.sourcesOf = function (m, info, l) {
    if (m.cfg.res !== 'attn') return { v: [info.x0].concat(info.f.slice(0, l)), a: null };
    return { v: info.srcs[l], a: info.alpha[l] };
  };
  AR.measure = function (m, list) {
    const { d, L } = m.cfg, nl = 2 * L, hIn = new Float64Array(nl + 1), fOut = new Float64Array(nl), ratio = new Float64Array(nl);
    const share = [], alpha = m.cfg.res === 'attn' ? [] : null;
    let cnt = 0;
    for (const ids of list) {
      const o = AR.run(m, ids, null, 1, { keep: true }), I = o.info, n = ids.length - 1;
      for (let l = 0; l <= nl; l++) {
        const src = AR.sourcesOf(m, I, l), k = src.v.length;
        if (!share[l]) share[l] = new Float64Array(k);
        if (alpha && !alpha[l]) alpha[l] = new Float64Array(k);
        for (let t = 0; t < n; t++) {
          const o2 = t * d, H = I.h[l]; let hh = 0;
          for (let e = 0; e < d; e++) hh += H[o2 + e] * H[o2 + e];
          for (let i = 0; i < k; i++) {
            const V = src.v[i], a = src.a ? src.a[t * k + i] : 1; let s = 0;
            for (let e = 0; e < d; e++) s += V[o2 + e] * H[o2 + e];
            share[l][i] += a * s / hh;
            if (alpha) alpha[l][i] += a;
          }
        }
      }
      for (let t = 0; t < n; t++) {
        cnt++;
        for (let l = 0; l <= nl; l++) hIn[l] += size(I.h[l], t * d, d);
        for (let l = 0; l < nl; l++) { const fr = size(I.f[l], t * d, d); fOut[l] += fr; ratio[l] += fr / size(I.h[l], t * d, d); }
      }
    }
    for (let l = 0; l <= nl; l++) hIn[l] /= cnt;
    for (let l = 0; l < nl; l++) { fOut[l] /= cnt; ratio[l] /= cnt; }
    for (const a of share) for (let i = 0; i < a.length; i++) a[i] /= cnt;
    if (alpha) for (const a of alpha) for (let i = 0; i < a.length; i++) a[i] /= cnt;
    const arr = (x) => Array.from(x);
    return { hIn: arr(hIn), fOut: arr(fOut), ratio: arr(ratio), share: share.map(arr), alpha: alpha && alpha.map(arr), tokens: cnt };
  };
})(typeof globalThis !== 'undefined' ? (globalThis.AR = globalThis.AR || {}) : (self.AR = self.AR || {}));

// ---------- half-precision weights (the recorded runs ship their weights as float16, base64) ----------
(function (AR) {
  'use strict';
  AR.f16decode = function (b64) {
    const bin = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
    const n = bin.length >> 1, out = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const h = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8);
      const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, f = h & 1023;
      out[i] = e === 0 ? s * f * Math.pow(2, -24) : e === 31 ? (f ? NaN : s * Infinity) : s * (1 + f / 1024) * Math.pow(2, e - 15);
    }
    return out;
  };
})(typeof globalThis !== 'undefined' ? globalThis.AR : self.AR);
