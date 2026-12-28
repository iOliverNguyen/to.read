// A complete tiny JEPA in plain JavaScript: a pixel room with a moving dot, an encoder, a predictor, hand-written
// backprop, Adam, and three guards against collapse (nothing, stop-gradient + EMA, SIGReg). No DOM here, so it also
// runs in Node. Everything is on the global JP.
const JP = (() => {
  const SIDE = 12, PIX = SIDE * SIDE, STEP = 0.16, BLOB = 0.085;

  // ---------- a small seeded random generator, so a "start over" is repeatable ----------
  function rng(seed) {
    let s = seed >>> 0, spare = null;
    const u = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const n = () => { if (spare !== null) { const v = spare; spare = null; return v; } const r = Math.sqrt(-2 * Math.log(1 - u())), a = 2 * Math.PI * u(); spare = r * Math.sin(a); return r * Math.cos(a); };
    return { u, n };
  }

  // ---------- the room: a dot at (x, y) in the unit square, drawn as a soft blob on SIDE × SIDE pixels ----------
  const clip = v => v < 0 ? 0 : v > 1 ? 1 : v;
  // an optional wall down the middle with a door in it: { x, half (thickness / 2), lo, hi (the door's y range) }
  const WALL = { x: 0.5, half: 0.13, lo: 0.33, hi: 0.67 };
  const inWall = (x, y, w = WALL) => Math.abs(x - w.x) < w.half && (y < w.lo || y > w.hi);
  // the real physics: slide along the walls, never through them
  function move(x, y, dx, dy, wall = null) {
    if (!wall) return [clip(x + dx), clip(y + dy)];
    const n = 8; let X = x, Y = y;
    for (let i = 0; i < n; i++) { const nx = clip(X + dx / n), ny = clip(Y + dy / n); if (!inWall(nx, Y, wall)) X = nx; if (!inWall(X, ny, wall)) Y = ny; }
    return [X, Y];
  }
  function draw(x, y, out, o = 0, bg = null, amp = 0) {
    const m = 0.1, k = 1 - 2 * m, cx = m + k * x, cy = m + k * y;
    for (let r = 0; r < SIDE; r++) for (let c = 0; c < SIDE; c++) {
      const dx = (c + 0.5) / SIDE - cx, dy = (r + 0.5) / SIDE - cy;
      out[o + r * SIDE + c] = Math.exp(-(dx * dx + dy * dy) / (2 * BLOB * BLOB)) + (bg ? amp * bg[r * SIDE + c] : 0);
    }
  }
  // one batch of (frame, action, next frame). world: 'clean' | 'flicker' (new noise every frame) | 'frozen' (same noise in both frames)
  function batch(R, B, world, amp, wall = null) {
    const x = new Float32Array(B * PIX), y = new Float32Array(B * PIX), a = new Float32Array(B * 2), p = new Float32Array(B * 2), q = new Float32Array(B * 2);
    const n1 = new Float32Array(PIX), n2 = new Float32Array(PIX);
    for (let i = 0; i < B; i++) {
      let px = R.u(), py = R.u();
      while (wall && inWall(px, py, wall)) { px = R.u(); py = R.u(); }
      const ax = (R.u() * 2 - 1) * STEP, ay = (R.u() * 2 - 1) * STEP;
      const [qx, qy] = move(px, py, ax, ay, wall);
      if (world !== 'clean') for (let j = 0; j < PIX; j++) { n1[j] = R.n(); n2[j] = world === 'frozen' ? n1[j] : R.n(); }
      draw(px, py, x, i * PIX, world === 'clean' ? null : n1, amp);
      draw(qx, qy, y, i * PIX, world === 'clean' ? null : n2, amp);
      a[2 * i] = ax / STEP; a[2 * i + 1] = ay / STEP; p[2 * i] = px; p[2 * i + 1] = py; q[2 * i] = qx; q[2 * i + 1] = qy;
    }
    return { x, y, a, p, q, B };
  }

  // ---------- an MLP: sizes [in, h…, out], tanh between layers, linear at the end ----------
  function mlp(sizes, R, lastScale = 1) {
    const L = [];
    for (let l = 0; l + 1 < sizes.length; l++) {
      const n = sizes[l], m = sizes[l + 1], W = new Float32Array(n * m), b = new Float32Array(m);
      const s = Math.sqrt(1 / n) * (l + 2 === sizes.length ? lastScale : 1);
      for (let i = 0; i < W.length; i++) W[i] = R.n() * s;
      L.push({ n, m, W, b, gW: new Float32Array(n * m), gb: new Float32Array(m) });
    }
    return L;
  }
  function forward(L, X, B) {
    const acts = [X]; let h = X;
    for (let l = 0; l < L.length; l++) {
      const { n, m, W, b } = L[l], out = new Float32Array(B * m), last = l === L.length - 1;
      for (let i = 0; i < B; i++) {
        const oi = i * m, hi = i * n;
        for (let j = 0; j < m; j++) out[oi + j] = b[j];
        for (let k = 0; k < n; k++) { const v = h[hi + k]; if (v === 0) continue; const w = k * m; for (let j = 0; j < m; j++) out[oi + j] += v * W[w + j]; }
        if (!last) for (let j = 0; j < m; j++) out[oi + j] = Math.tanh(out[oi + j]);
      }
      acts.push(out); h = out;
    }
    return acts;
  }
  // adds gradients into gW/gb, returns d loss / d input when asked
  function backward(L, acts, G, B, wantInput) {
    let g = G;
    for (let l = L.length - 1; l >= 0; l--) {
      const { n, m, W, gW, gb } = L[l], x = acts[l], out = acts[l + 1];
      if (l < L.length - 1) { const t = new Float32Array(g.length); for (let i = 0; i < g.length; i++) t[i] = g[i] * (1 - out[i] * out[i]); g = t; }
      const need = l > 0 || wantInput, gx = need ? new Float32Array(B * n) : null;
      for (let i = 0; i < B; i++) {
        const gi = i * m, xi = i * n;
        for (let j = 0; j < m; j++) gb[j] += g[gi + j];
        for (let k = 0; k < n; k++) {
          const v = x[xi + k], w = k * m; let s = 0;
          for (let j = 0; j < m; j++) { const gg = g[gi + j]; gW[w + j] += v * gg; s += W[w + j] * gg; }
          if (need) gx[xi + k] = s;
        }
      }
      g = gx;
    }
    return g;
  }
  function adam(nets, lr) {
    const M = nets.flat().flatMap(l => [[l.W, l.gW], [l.b, l.gb]]).map(([w, g]) => ({ w, g, m: new Float32Array(w.length), v: new Float32Array(w.length) }));
    let t = 0;
    return {
      zero() { for (const p of M) p.g.fill(0); },
      step(rate = lr) {
        t++; const c1 = 1 - 0.9 ** t, c2 = 1 - 0.999 ** t;
        for (const { w, g, m, v } of M) for (let i = 0; i < w.length; i++) { m[i] = 0.9 * m[i] + 0.1 * g[i]; v[i] = 0.999 * v[i] + 0.001 * g[i] * g[i]; w[i] -= rate * (m[i] / c1) / (Math.sqrt(v[i] / c2) + 1e-8); }
      },
    };
  }

  // ---------- SIGReg: is every 1-D shadow of the cloud a standard bell curve? (Epps–Pulley, as in LeJEPA) ----------
  // 17 knots on [−5, 5], weight e^(−t²/2). Divided by N, so the number doesn't grow with the batch.
  const KN = 17, TS = Array.from({ length: KN }, (_, i) => -5 + 10 * i / (KN - 1)), PHI = TS.map(t => Math.exp(-t * t / 2)), DT = 10 / (KN - 1);
  const WT = PHI.map((p, i) => p * DT * (i === 0 || i === KN - 1 ? 0.5 : 1));
  // one direction (ux, uy); adds d stat / d Z into g (scaled) when given
  function epps(Z, N, ux, uy, g = null, scale = 1) {
    const h = new Float64Array(N); let T = 0;
    for (let i = 0; i < N; i++) h[i] = Z[2 * i] * ux + Z[2 * i + 1] * uy;
    for (let k = 0; k < KN; k++) {
      const t = TS[k]; let re = 0, im = 0;
      for (let i = 0; i < N; i++) { re += Math.cos(t * h[i]); im += Math.sin(t * h[i]); }
      re = re / N - PHI[k]; im /= N;
      T += WT[k] * (re * re + im * im);
      if (g) for (let i = 0; i < N; i++) { const d = scale * WT[k] * 2 * t / N * (im * Math.cos(t * h[i]) - re * Math.sin(t * h[i])); g[2 * i] += d * ux; g[2 * i + 1] += d * uy; }
    }
    return T;
  }
  function sigreg(Z, N, dirs, g = null, scale = 1) {
    let T = 0;
    for (const [ux, uy] of dirs) T += epps(Z, N, ux, uy, g, scale / dirs.length);
    return T / dirs.length;
  }
  const randDirs = (R, M) => { const o = R.u() * Math.PI; return Array.from({ length: M }, (_, i) => { const a = o + Math.PI * (i + R.u()) / M; return [Math.cos(a), Math.sin(a)]; }); };

  // ---------- the JEPA ----------
  // guard: 'none' | 'ema' | 'sigreg'
  function model({ seed = 1, guard = 'sigreg', world = 'clean', amp = 0.25, lam = 1, lr = 2e-3, B = 128, hid = 48, tau = 0.99, M = 12, ph = 32, wall = null } = {}) {
    const R = rng(seed), enc = mlp([PIX, hid, hid, 2], R), pred = mlp([4, ph, 2], R, 0.1);
    const tgt = guard === 'ema' ? enc.map(l => ({ ...l, W: l.W.slice(), b: l.b.slice() })) : enc;
    const opt = adam([enc, pred], lr);
    const S = { enc, pred, tgt, guard, world, amp, lam, wall, step: 0, pl: NaN, sr: NaN, R };
    // z → ẑ' = z + MLP(z, a): the predictor learns the change
    const pin = (z, a, B) => { const v = new Float32Array(B * 4); for (let i = 0; i < B; i++) { v[4 * i] = z[2 * i]; v[4 * i + 1] = z[2 * i + 1]; v[4 * i + 2] = a[2 * i]; v[4 * i + 3] = a[2 * i + 1]; } return v; };
    S.encode = (X, B) => { const A = forward(enc, X, B); return A[A.length - 1]; };
    S.predict = (z, a, B) => { const A = forward(pred, pin(z, a, B), B), d = A[A.length - 1], o = new Float32Array(B * 2); for (let i = 0; i < 2 * B; i++) o[i] = z[i] + d[i]; return o; };
    S.train = (n = 1) => {
      for (let it = 0; it < n; it++) {
        const D = batch(R, B, S.world, S.amp, wall);
        const Ax = forward(enc, D.x, B), zx = Ax[Ax.length - 1], Ay = forward(S.tgt, D.y, B), zy = Ay[Ay.length - 1];
        const Ap = forward(pred, pin(zx, D.a, B), B), d = Ap[Ap.length - 1];
        const gd = new Float32Array(2 * B), gx = new Float32Array(2 * B), gy = new Float32Array(2 * B);
        let pl = 0;
        for (let i = 0; i < 2 * B; i++) { const e = zx[i] + d[i] - zy[i]; pl += e * e; gd[i] = 2 * e / B; gx[i] = gd[i]; gy[i] = -gd[i]; }
        S.pl = pl / B;
        opt.zero();
        const gi = backward(pred, Ap, gd, B, true);
        for (let i = 0; i < B; i++) { gx[2 * i] += gi[4 * i]; gx[2 * i + 1] += gi[4 * i + 1]; }
        if (guard === 'sigreg') { const dirs = randDirs(R, M); S.sr = (sigreg(zx, B, dirs, gx, S.lam / 2) + sigreg(zy, B, dirs, gy, S.lam / 2)) / 2; }
        backward(enc, Ax, gx, B, false);
        if (guard !== 'ema') backward(enc, Ay, gy, B, false);
        opt.step(lr * Math.min(1, (S.step + 1) / 50));
        if (guard === 'ema') for (let l = 0; l < enc.length; l++) for (const k of ['W', 'b']) { const e = enc[l][k], t = tgt[l][k]; for (let i = 0; i < e.length; i++) t[i] = tau * t[i] + (1 - tau) * e[i]; }
        S.step++;
      }
    };
    return S;
  }

  // all the weights as one flat array, and back (the worker sends them to the page this way)
  const parts = S => [...S.enc, ...S.pred].flatMap(l => [l.W, l.b]);
  function dump(S) { const P = parts(S), o = new Float32Array(P.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of P) { o.set(p, i); i += p.length; } return o; }
  function load(S, w) { let i = 0; for (const p of parts(S)) { p.set(w.subarray(i, i + p.length)); i += p.length; } if (S.tgt !== S.enc) S.enc.forEach((l, k) => { S.tgt[k].W.set(l.W); S.tgt[k].b.set(l.b); }); }

  // ---------- planning: imagine many action sequences, keep the best, resample around them (cross-entropy method) ----------
  // S: a trained model; z0, zg: latents of now and of the goal. Returns { acts, path (latents), cost, end (distance from the goal at the end), tries (some imagined paths) }
  function plan(S, z0, zg, { H = 10, N = 256, iters = 6, elite = 24, R, init = null, hurry = 1 } = {}) {
    const mu = new Float32Array(2 * H), sd = new Float32Array(2 * H).fill(0.8), tries = [];
    if (init) mu.set(init);
    let best = null;
    for (let it = 0; it < iters; it++) {
      const A = new Float32Array(N * 2 * H), paths = [new Float32Array(2 * N)];
      for (let i = 0; i < N; i++) { paths[0][2 * i] = z0[0]; paths[0][2 * i + 1] = z0[1]; for (let k = 0; k < 2 * H; k++) A[i * 2 * H + k] = Math.max(-1, Math.min(1, mu[k] + sd[k] * R.n())); }
      for (let h = 0; h < H; h++) { const a = new Float32Array(2 * N); for (let i = 0; i < N; i++) { a[2 * i] = A[i * 2 * H + 2 * h]; a[2 * i + 1] = A[i * 2 * H + 2 * h + 1]; } paths.push(S.predict(paths[h], a, N)); }
      const far = (h, i) => (paths[h][2 * i] - zg[0]) ** 2 + (paths[h][2 * i + 1] - zg[1]) ** 2;
      // mostly: how far from the goal does the imagined path end? plus how far it is on average along the way, so it doesn't dawdle
      const cost = Array.from({ length: N }, (_, i) => { let s = 0; for (let h = 1; h <= H; h++) s += far(h, i); return far(H, i) + hurry * s / H; });
      const ord = cost.map((_, i) => i).sort((a, b) => cost[a] - cost[b]);
      const get = i => paths.map(p => [p[2 * i], p[2 * i + 1]]);
      tries.push({ cost: cost[ord[0]], paths: ord.filter((_, j) => j % Math.ceil(N / 40) === 0).map(get) });
      if (!best || cost[ord[0]] < best.cost) best = { cost: cost[ord[0]], end: Math.sqrt(far(H, ord[0])), acts: Array.from(A.subarray(ord[0] * 2 * H, (ord[0] + 1) * 2 * H)), path: get(ord[0]) };
      for (let k = 0; k < 2 * H; k++) { let m = 0, v = 0; for (let e = 0; e < elite; e++) m += A[ord[e] * 2 * H + k] / elite; for (let e = 0; e < elite; e++) v += (A[ord[e] * 2 * H + k] - m) ** 2 / elite; mu[k] = m; sd[k] = Math.sqrt(v) + 0.05; }
    }
    return { ...best, tries };
  }

  // ---------- looking inside ----------
  // least squares: how well does a straight-line readout of z recover the dot's (x, y)? returns { r2, coef } (coef: 3 × 2)
  function probe(Z, P, N) {
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], Y = [[0, 0], [0, 0], [0, 0]], my = [0, 0];
    for (let i = 0; i < N; i++) { const f = [Z[2 * i], Z[2 * i + 1], 1]; for (let r = 0; r < 3; r++) { for (let c = 0; c < 3; c++) A[r][c] += f[r] * f[c]; Y[r][0] += f[r] * P[2 * i]; Y[r][1] += f[r] * P[2 * i + 1]; } my[0] += P[2 * i] / N; my[1] += P[2 * i + 1] / N; }
    for (let r = 0; r < 3; r++) A[r][r] += 1e-9 * N;
    const M = A.map((r, i) => [...r, ...Y[i]]);
    for (let c = 0; c < 3; c++) { let p = c; for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; [M[c], M[p]] = [M[p], M[c]]; for (let r = 0; r < 3; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k < 5; k++) M[r][k] -= f * M[c][k]; } }
    const W = M.map((r, i) => [r[3] / r[i], r[4] / r[i]]);
    let ss = 0, st = 0;
    for (let i = 0; i < N; i++) for (let k = 0; k < 2; k++) { const e = Z[2 * i] * W[0][k] + Z[2 * i + 1] * W[1][k] + W[2][k] - P[2 * i + k]; ss += e * e; st += (P[2 * i + k] - my[k]) ** 2; }
    return { r2: 1 - ss / st, coef: W };
  }
  function spread(Z, N) { let a = 0, b = 0, s = 0; for (let i = 0; i < N; i++) { a += Z[2 * i] / N; b += Z[2 * i + 1] / N; } for (let i = 0; i < N; i++) s += (Z[2 * i] - a) ** 2 + (Z[2 * i + 1] - b) ** 2; return Math.sqrt(s / (2 * N)); }

  return { SIDE, PIX, STEP, WALL, inWall, move, dump, load, plan, rng, clip, draw, batch, mlp, forward, backward, adam, epps, sigreg, randDirs, model, probe, spread, TS, PHI, WT };
})();
if (typeof module !== 'undefined') module.exports = JP;
