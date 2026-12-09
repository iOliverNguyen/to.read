// engine.js: the frog-namer's forward pass with a sliding window, a kept first token, a blank emoji,
// a sink logit per head and an output gate. Pure: no DOM, so the page and worker.js share it.
// Needs tiny.gpt's kit.js, tokenizer.js, safetensors.js and model.js (TG) loaded first.
(function (AS) {
  'use strict';
  const exp = Math.exp, GELU_C = Math.sqrt(2 / Math.PI);
  const ACC = new Float64Array(1024);
  // out[t x n] = x[t x k] . W[k x n] + b
  function linear(out, x, W, b, t, k, n) {
    for (let i = 0; i < t; i++) {
      const xo = i * k, oo = i * n;
      for (let j = 0; j < n; j++) ACC[j] = b[j];
      for (let p = 0; p < k; p++) {
        const xv = x[xo + p], wo = p * n;
        for (let j = 0; j < n; j++) ACC[j] += xv * W[wo + j];
      }
      for (let j = 0; j < n; j++) out[oo + j] = ACC[j];
    }
  }
  function layerNorm(out, x, w, b, t, d) {
    for (let i = 0; i < t; i++) {
      const o = i * d;
      let m = 0;
      for (let j = 0; j < d; j++) m += x[o + j];
      m /= d;
      let v = 0;
      for (let j = 0; j < d; j++) { const c = x[o + j] - m; v += c * c; }
      const inv = 1 / Math.sqrt(v / d + 1e-5);
      for (let j = 0; j < d; j++) out[o + j] = (x[o + j] - m) * inv * w[j] + b[j];
    }
  }

  // M: { P, cfg, sink: Float32Array(L*H) | null, gate: [{ W, b }] per layer | null }
  // ids: token ids, ids[0] the emoji. o:
  //   w       window: letter i sees tokens j with i - j < w (default: all)
  //   keep    the first token stays visible to every letter (StreamingLLM)
  //   blank   use the average of the 8 emoji rows instead of ids[0]'s row (an emoji that says nothing)
  //   cut0    letters can't see the first token at all (the token itself still sees itself)
  //   only    [layer, head]: apply w / keep / cut0 to this one head; every other head sees everything
  //   capture keep every head's weights (attn[l][h] = t*t), the sink's share (rest[l][h] = t)
  //           and the size of each token's value (vsize[l][h] = t)
  AS.forward = function (M, ids, o) {
    o = o || {};
    const { P, cfg } = M, { V, d, L, H } = cfg, t = ids.length, hs = d / H, scale = 1 / Math.sqrt(hs);
    const W = o.w || 1e9, keep = !!o.keep, only = o.only, cut0 = !!o.cut0;
    const x = new Float32Array(t * d), h = new Float32Array(t * d), qkv = new Float32Array(t * 3 * d);
    const y = new Float32Array(t * d), tmp = new Float32Array(t * d), ff = new Float32Array(t * 4 * d), sc = new Float32Array(t + 1);
    const wte = P['wte.weight'], wpe = P['wpe.weight'];
    for (let i = 0; i < t; i++) {
      for (let j = 0; j < d; j++) {
        let e;
        if (i === 0 && o.blank) { e = 0; for (let k = 1; k <= cfg.nTypes; k++) e += wte[k * d + j]; e /= cfg.nTypes; }
        else e = wte[ids[i] * d + j];
        x[i * d + j] = e + wpe[i * d + j];
      }
    }
    const attn = o.capture ? [] : null, rest = o.capture ? [] : null, vsize = o.capture ? [] : null;
    for (let l = 0; l < L; l++) {
      const p = 'h.' + l + '.';
      layerNorm(h, x, P[p + 'ln_1.weight'], P[p + 'ln_1.bias'], t, d);
      linear(qkv, h, P[p + 'attn.c_attn.weight'], P[p + 'attn.c_attn.bias'], t, d, 3 * d);
      if (attn) { attn.push([]); rest.push([]); vsize.push([]); }
      for (let hd = 0; hd < H; hd++) {
        const qo = hd * hs, ko = d + hd * hs, vo = 2 * d + hd * hs;
        const ruled = !only || (only[0] === l && only[1] === hd);
        const sink = M.sink ? M.sink[l * H + hd] : null;
        const A = attn ? new Float32Array(t * t) : null, R = rest ? new Float32Array(t) : null;
        for (let i = 0; i < t; i++) {
          const qi = i * 3 * d + qo, yi = i * d + hd * hs;
          let mx = sink == null ? -Infinity : sink;
          for (let j = 0; j <= i; j++) {
            if (ruled && ((i - j >= W && !(keep && j === 0)) || (cut0 && j === 0 && i > 0))) { sc[j] = -Infinity; continue; }
            const kj = j * 3 * d + ko;
            let s = 0;
            for (let e = 0; e < hs; e++) s += qkv[qi + e] * qkv[kj + e];
            s *= scale;
            sc[j] = s;
            if (s > mx) mx = s;
          }
          let sum = sink == null ? 0 : exp(sink - mx);
          const sinkE = sum;
          for (let j = 0; j <= i; j++) { const e = sc[j] === -Infinity ? 0 : exp(sc[j] - mx); sc[j] = e; sum += e; }
          const inv = 1 / sum;
          for (let e = 0; e < hs; e++) y[yi + e] = 0;
          for (let j = 0; j <= i; j++) {
            const a = sc[j] * inv;
            if (A) A[i * t + j] = a;
            if (!a) continue;
            const vj = j * 3 * d + vo;
            for (let e = 0; e < hs; e++) y[yi + e] += a * qkv[vj + e];
          }
          if (R) R[i] = sinkE * inv;
        }
        if (attn) {
          const S = new Float32Array(t);
          for (let j = 0; j < t; j++) { let n = 0; for (let e = 0; e < hs; e++) n += qkv[j * 3 * d + vo + e] ** 2; S[j] = Math.sqrt(n); }
          attn[l].push(A); rest[l].push(R); vsize[l].push(S);
        }
      }
      if (M.gate) { // y *= sigmoid(h Wg + bg): one gate number per output number, from the same h as q, k, v
        const g = M.gate[l];
        linear(tmp, h, g.W, g.b, t, d, d);
        for (let i = 0; i < t * d; i++) y[i] *= 1 / (1 + exp(-tmp[i]));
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
    return { logits, attn, rest, vsize };
  };

  // ids of a name: [emoji, letters..., end]
  AS.encode = function (vocab, typeIdx, name) {
    return [1 + typeIdx, ...[...name].map((c) => vocab.stoi.get(c)), 0];
  };

  // surprise (-log p, natural log) of each next token; returns per-position surprise, and the forward's captures
  AS.score = function (M, ids, o) {
    const inp = ids.slice(0, -1), V = M.cfg.V;
    const out = AS.forward(M, inp, o);
    const s = new Float32Array(inp.length);
    for (let i = 0; i < inp.length; i++) {
      const off = i * V;
      let mx = -Infinity;
      for (let j = 0; j < V; j++) if (out.logits[off + j] > mx) mx = out.logits[off + j];
      let z = 0;
      for (let j = 0; j < V; j++) z += exp(out.logits[off + j] - mx);
      s[i] = Math.log(z) + mx - out.logits[off + ids[i + 1]];
    }
    out.surprise = s;
    return out;
  };

  // one name at temperature 0.8 with a seeded generator, under the same window settings
  AS.sample = function (M, vocab, typeIdx, o, seed) {
    const r = TG.rng(seed), ids = [1 + typeIdx], { V, T, nTypes } = M.cfg;
    while (ids.length < T) {
      const { logits } = AS.forward(M, ids, o), off = (ids.length - 1) * V;
      let mx = -Infinity;
      for (let i = 0; i < V; i++) if (!(i >= 1 && i <= nTypes) && logits[off + i] / 0.8 > mx) mx = logits[off + i] / 0.8;
      const e = new Float64Array(V);
      let s = 0;
      for (let i = 0; i < V; i++) if (!(i >= 1 && i <= nTypes)) { e[i] = exp(logits[off + i] / 0.8 - mx); s += e[i]; }
      let u = r() * s, pick = 0;
      for (let i = 0; i < V; i++) { if (!e[i]) continue; pick = i; u -= e[i]; if (u < 0) break; }
      if (pick === 0) break;
      ids.push(pick);
    }
    return TG.decode(vocab, ids);
  };

  // the model files: tiny.gpt's pretrained run, or one of this page's retrained runs (extra tensors sink, gate.{l}.W/b)
  AS.load = function (b64) {
    const bytes = TG.st.fromB64(b64), dec = TG.st.decode(bytes), m = TG.loadModel(bytes);
    const t = dec.tensors, M = { P: m.params, cfg: m.cfg, vocab: m.vocab, sink: null, gate: null };
    if (t.sink) M.sink = t.sink.data;
    if (t['gate.0.W']) M.gate = Array.from({ length: m.cfg.L }, (_, l) => ({ W: t['gate.' + l + '.W'].data, b: t['gate.' + l + '.b'].data }));
    return M;
  };

  // validation rows [typeIdx, name] -> mean surprise over every predicted token (tiny.gpt's loss)
  AS.loss = function (M, rows, o) {
    let s = 0, n = 0;
    for (const [ti, name] of rows) {
      const r = AS.score(M, AS.encode(M.vocab, ti, name), o);
      for (const v of r.surprise) { s += v; n++; }
    }
    return s / n;
  };

  // per head: the average share of a letter's attention on the first token, and on the sink (no token)
  AS.shares = function (M, rows) {
    const { L, H } = M.cfg, first = new Float64Array(L * H), sink = new Float64Array(L * H);
    const v0 = new Float64Array(L * H), vl = new Float64Array(L * H);
    let n = 0;
    for (const [ti, name] of rows) {
      const ids = AS.encode(M.vocab, ti, name), t = ids.length - 1;
      const r = AS.forward(M, ids.slice(0, -1), { capture: true });
      for (let l = 0; l < L; l++) for (let h = 0; h < H; h++) {
        const A = r.attn[l][h], R = r.rest[l][h];
        for (let i = 1; i < t; i++) { first[l * H + h] += A[i * t]; sink[l * H + h] += R[i]; vl[l * H + h] += r.vsize[l][h][i]; }
        v0[l * H + h] += r.vsize[l][h][0];
      }
      n += t - 1;
    }
    // value ratio: the first token's average value size over the letters' average (letters weighted equally)
    return {
      first: Array.from(first, (v) => v / n), sink: Array.from(sink, (v) => v / n),
      ratio: Array.from(v0, (v, k) => (v / rows.length) / (vl[k] / n)),
    };
  };
})(globalThis.AS = globalThis.AS || {});
