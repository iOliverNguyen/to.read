// frogk.js: the frog-namer from Train a tiny GPT, run with top-k attention. Pure functions, no DOM:
// the page uses it (Demo 4), and so can Node, to check the numbers. Needs ../tiny.gpt/{kit,tokenizer,safetensors,model}.js.
(function (SA) {
  const exp = Math.exp;
  const GELU_C = Math.sqrt(2 / Math.PI);
  function linear(out, x, W, b, t, k, n) {
    for (let i = 0; i < t; i++) {
      const xo = i * k, oo = i * n;
      for (let j = 0; j < n; j++) out[oo + j] = b[j];
      for (let p = 0; p < k; p++) { const xv = x[xo + p], wo = p * n; for (let j = 0; j < n; j++) out[oo + j] += xv * W[wo + j]; }
    }
  }
  function layerNorm(out, x, w, b, t, d) {
    for (let i = 0; i < t; i++) {
      const o = i * d; let m = 0;
      for (let j = 0; j < d; j++) m += x[o + j];
      m /= d; let v = 0;
      for (let j = 0; j < d; j++) { const c = x[o + j] - m; v += c * c; }
      const inv = 1 / Math.sqrt(v / d + 1e-5);
      for (let j = 0; j < d; j++) out[o + j] = (x[o + j] - m) * inv * w[j] + b[j];
    }
  }
  // round a vector to 2^bits − 1 evenly spaced levels between −max|v| and +max|v| (a stand-in for FP8 / FP4)
  function rough(v, bits) {
    const n = v.length, out = new Float32Array(n);
    let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(v[i]));
    if (!m) return out;
    const L = (1 << (bits - 1)) - 1 || 1; // levels each side of 0: 2 bits gives −1, 0, 1
    for (let i = 0; i < n; i++) out[i] = Math.round(v[i] / m * L) / L * m;
    return out;
  }
  // opts: k (keep this many keys per query; 0 = all), layers ([true, true]: which layers are sparse),
  //       pick: 'exact' (top-k by the real scores), 'recent' (the last k: a sliding window) or 'rough' (top-k by scores of rounded q and k, bits),
  //       stats: an object to add {rows, cut, mass} to (per layer).
  SA.forward = function (P, cfg, ids, opts) {
    opts = opts || {};
    const K = opts.k || 0, layers = opts.layers || [true, true], pick = opts.pick || 'exact', bits = opts.bits || 4, st = opts.stats;
    const { V, d, L, H } = cfg, t = ids.length, hs = d / H, scale = 1 / Math.sqrt(hs);
    const x = new Float32Array(t * d), h = new Float32Array(t * d), qkv = new Float32Array(t * 3 * d);
    const y = new Float32Array(t * d), tmp = new Float32Array(t * d), ff = new Float32Array(t * 4 * d);
    const sc = new Float64Array(t), sel = new Float64Array(t), keep = new Uint8Array(t);
    const wte = P['wte.weight'], wpe = P['wpe.weight'];
    for (let i = 0; i < t; i++) for (let j = 0; j < d; j++) x[i * d + j] = wte[ids[i] * d + j] + wpe[i * d + j];
    const maps = opts.capture ? [] : null;
    for (let l = 0; l < L; l++) {
      const p = 'h.' + l + '.', sparse = K > 0 && layers[l];
      layerNorm(h, x, P[p + 'ln_1.weight'], P[p + 'ln_1.bias'], t, d);
      linear(qkv, h, P[p + 'attn.c_attn.weight'], P[p + 'attn.c_attn.bias'], t, d, 3 * d);
      for (let hd = 0; hd < H; hd++) {
        const qo = hd * hs, ko = d + hd * hs, vo = 2 * d + hd * hs;
        let rq = null, rk = null;
        if (sparse && pick === 'rough') {
          rq = []; rk = [];
          for (let i = 0; i < t; i++) { rq.push(rough(qkv.subarray(i * 3 * d + qo, i * 3 * d + qo + hs), bits)); rk.push(rough(qkv.subarray(i * 3 * d + ko, i * 3 * d + ko + hs), bits)); }
        }
        const A = maps ? new Float32Array(t * t) : null;
        for (let i = 0; i < t; i++) {
          const qi = i * 3 * d + qo, yi = i * d + hd * hs;
          let mx = -Infinity;
          for (let j = 0; j <= i; j++) {
            const kj = j * 3 * d + ko; let s = 0;
            for (let e = 0; e < hs; e++) s += qkv[qi + e] * qkv[kj + e];
            sc[j] = s * scale; if (sc[j] > mx) mx = sc[j];
          }
          const cut = sparse && i + 1 > K;
          if (cut) {
            for (let j = 0; j <= i; j++) {
              if (pick === 'recent') sel[j] = j; else if (rq) { let s = 0; const a = rq[i], b = rk[j]; for (let e = 0; e < hs; e++) s += a[e] * b[e]; sel[j] = s; } else sel[j] = sc[j];
            }
            const order = Array.from({ length: i + 1 }, (_, j) => j).sort((a, b) => sel[b] - sel[a] || a - b);
            keep.fill(0, 0, i + 1); for (let r = 0; r < K; r++) keep[order[r]] = 1;
          } else keep.fill(1, 0, i + 1);
          // the full softmax, to measure how much of it the kept keys hold
          let full = 0, kept = 0, mk = -Infinity;
          for (let j = 0; j <= i; j++) { const e = exp(sc[j] - mx); full += e; if (keep[j]) { kept += e; if (sc[j] > mk) mk = sc[j]; } }
          if (st && sparse) { const s = st[l] || (st[l] = { rows: 0, cut: 0, mass: 0 }); s.rows++; if (cut) { s.cut++; s.mass += kept / full; } }
          let sum = 0;
          for (let j = 0; j <= i; j++) { const e = keep[j] ? exp(sc[j] - mk) : 0; sc[j] = e; sum += e; }
          for (let e = 0; e < hs; e++) y[yi + e] = 0;
          for (let j = 0; j <= i; j++) {
            if (!keep[j]) continue;
            const a = sc[j] / sum, vj = j * 3 * d + vo;
            if (A) A[i * t + j] = a;
            for (let e = 0; e < hs; e++) y[yi + e] += a * qkv[vj + e];
          }
        }
        if (maps) (maps[l] || (maps[l] = [])).push(A);
      }
      linear(tmp, y, P[p + 'attn.c_proj.weight'], P[p + 'attn.c_proj.bias'], t, d, d);
      for (let i = 0; i < t * d; i++) x[i] += tmp[i];
      layerNorm(h, x, P[p + 'ln_2.weight'], P[p + 'ln_2.bias'], t, d);
      linear(ff, h, P[p + 'mlp.c_fc.weight'], P[p + 'mlp.c_fc.bias'], t, d, 4 * d);
      for (let i = 0; i < ff.length; i++) { const v = ff[i]; ff[i] = v / (1 + exp(-2 * GELU_C * (v + 0.044715 * v * v * v))); }
      linear(tmp, ff, P[p + 'mlp.c_proj.weight'], P[p + 'mlp.c_proj.bias'], t, 4 * d, d);
      for (let i = 0; i < t * d; i++) x[i] += tmp[i];
    }
    layerNorm(h, x, P['ln_f.weight'], P['ln_f.bias'], t, d);
    const logits = new Float32Array(t * V);
    linear(logits, h, P['lm_head.weight'], P['lm_head.bias'], t, d, V);
    return { logits, maps };
  };
  // surprise (−log p) of every real next token in one encoded row ([emoji, letters…, 0, −1 padding])
  SA.rowSurprise = function (P, cfg, row, opts) {
    let n = 0; while (n < row.length && row[n] >= 0) n++;
    const ids = Array.from(row.subarray(0, n - 1)), { logits } = SA.forward(P, cfg, ids, opts), V = cfg.V, out = [];
    for (let i = 0; i < ids.length; i++) {
      const o = i * V; let mx = -Infinity;
      for (let j = 0; j < V; j++) if (logits[o + j] > mx) mx = logits[o + j];
      let z = 0; for (let j = 0; j < V; j++) z += exp(logits[o + j] - mx);
      out.push(Math.log(z) + mx - logits[o + row[i + 1]]);
    }
    return out;
  };
})(globalThis.SA = globalThis.SA || {});
