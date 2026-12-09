// Attention, one token at a time: the engine (arrows, one head, softmax, checks) and the shared pieces every demo
// draws with (the plane with its spotlight beams, the token strip, the 2×2 matrix editor, the heat grid).
// Depends on /lib/ia/figure.js (globals $, $$, clamp, fmt, setup, RED, TEAL, FG, MUTED, …). Everything here lives
// in the ATN namespace so nothing clashes with figure.js.
const ATN = (() => {
  'use strict';
  const D2R = Math.PI / 180;
  const ang = d => [Math.cos(d * D2R), Math.sin(d * D2R)];
  const r2 = v => Math.round(v * 100) / 100;

  // ---- the arrows ----
  // Six letters, 30° apart, all pointing right-ish (−75° … +75°); the 🐸 (the first token) points straight left.
  // Positions are clock hands, 40° per step, so 9 tokens (🐸 + 8 letters) never wrap around.
  const ORDER = 'tai od', ALPHA = 'adiot ';
  const LETTER = {};
  [...ORDER].forEach((c, i) => { LETTER[c] = ang(-75 + 30 * i).map(r2); });
  LETTER['^'] = [-1, 0];
  const STEP = 40, MAXLEN = 8;
  const posArrow = i => ang(STEP * i).map(r2);
  const glyph = t => (t === '^' ? '🐸' : t === ' ' ? '␣' : t);
  const tokens = word => ['^', ...word];
  const cleanWord = s => [...String(s).toLowerCase()].filter(c => ALPHA.includes(c)).join('').slice(0, MAXLEN);

  // ---- small linear algebra on 2-D arrows ----
  const mv = (M, x) => [M[0][0] * x[0] + M[0][1] * x[1], M[1][0] * x[0] + M[1][1] * x[1]];
  // row convention, as in code: x W, the arrow on the left of the matrix
  const vm = (x, M) => [x[0] * M[0][0] + x[1] * M[1][0], x[0] * M[0][1] + x[1] * M[1][1]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  const len = a => Math.hypot(a[0], a[1]);
  const rot = (x, deg) => { const c = Math.cos(deg * D2R), s = Math.sin(deg * D2R); return [c * x[0] - s * x[1], s * x[0] + c * x[1]]; };
  const rotM = deg => { const c = Math.cos(deg * D2R), s = Math.sin(deg * D2R); return [[c, -s], [s, c]]; };
  const mm = (A, B) => [[A[0][0] * B[0][0] + A[0][1] * B[1][0], A[0][0] * B[0][1] + A[0][1] * B[1][1]], [A[1][0] * B[0][0] + A[1][1] * B[1][0], A[1][0] * B[0][1] + A[1][1] * B[1][1]]];
  const I2 = () => [[1, 0], [0, 1]];
  const copyM = M => M.map(r => r.slice());
  const roundM = M => M.map(r => r.map(v => Math.round(v * 10) / 10 + 0));
  function softmax(s) {
    const m = Math.max(...s.filter(v => v > -Infinity));
    const e = s.map(v => (v === -Infinity ? 0 : Math.exp(v - m)));
    const z = e.reduce((a, b) => a + b, 0);
    return e.map(v => v / z);
  }

  // ---- one attention head over a word ----
  // view: what the queries and keys read ('letters' or 'positions'); values always read the letter arrows.
  // rope: degrees each position rotates q and k by (0 = off); shift: where the first token sits (for RoPE).
  function run({ word, view = 'letters', WQ = I2(), WK = I2(), WV = I2(), mask = true, rope = 0, shift = 0, dk = 2, toks }) {
    toks = toks || tokens(word);
    const n = toks.length;
    const X = toks.map((t, i) => (view === 'positions' ? posArrow(i) : LETTER[t].slice()));
    const L = toks.map(t => LETTER[t].slice());
    let Q = X.map(x => vm(x, WQ)), K = X.map(x => vm(x, WK));
    if (rope) { Q = Q.map((q, i) => rot(q, rope * (i + shift))); K = K.map((k, j) => rot(k, rope * (j + shift))); }
    const V = L.map(x => vm(x, WV));
    const sc = 1 / Math.sqrt(dk);
    const raw = Q.map(q => K.map(k => dot(q, k)));
    const S = raw.map((row, i) => row.map((v, j) => (mask && j > i ? -Infinity : v * sc)));
    const A = S.map(softmax);
    const out = A.map(a => a.reduce((o, w, j) => [o[0] + w * V[j][0], o[1] + w * V[j][1]], [0, 0]));
    return { toks, n, X, L, Q, K, V, raw, S, A, out, view, rope, shift, mask };
  }

  // ---- the three puzzles ----
  const PUZ = {
    start: { name: 'look at the start', view: 'letters', goal: 'Every letter puts most of its attention on the 🐸, the first token.' },
    prev: { name: 'look one back', view: 'positions', goal: 'Every letter puts most of its attention on the token just before it.' },
    same: { name: 'find your twin', view: 'letters', goal: 'Every letter puts most of its attention on copies of its own letter (itself included).' },
  };
  const PASS = 0.6;
  // the share of token i's attention that lands where the puzzle wants it
  function targetShare(toks, A, i, puzzle) {
    if (puzzle === 'start') return A[i][0];
    if (puzzle === 'prev') return A[i][i - 1];
    let s = 0;
    for (let j = 0; j <= i; j++) if (toks[j] === toks[i]) s += A[i][j];
    return s;
  }
  function check(r, puzzle) {
    const per = r.toks.map((_, i) => (i === 0 ? null : targetShare(r.toks, r.A, i, puzzle)));
    const vals = per.slice(1);
    return { per, ok: vals.every(v => v >= PASS), hits: vals.filter(v => v >= PASS).length, of: vals.length, min: Math.min(...vals) };
  }

  // what a value mix "means": the closest letter arrow (by cosine) and how close
  function decode(v, WV = I2()) {
    const l = len(v);
    if (l < 1e-6) return { t: null, cos: 0 };
    let best = null, bc = -2;
    for (const t of ['^', ...ORDER]) {
      const e = vm(LETTER[t], WV), le = len(e);
      if (le < 1e-9) continue;
      const c = dot(v, e) / (l * le);
      if (c > bc) { bc = c; best = t; }
    }
    return { t: best, cos: bc };
  }

  // ---- storage that never breaks the page ----
  const store = {
    get(k, d) { try { const v = localStorage.getItem('attn:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('attn:' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
  };

  // =====================================================================================================
  // The plane: arrows from the origin, a query, and spotlight beams from the query's tip to every key,
  // as wide as that key's weight.
  // =====================================================================================================
  function Plane(cv, opts = {}) {
    const self = { range: opts.range || 1.6, target: opts.range || 1.6, auto: !!opts.auto, state: null };
    let W = 0;
    const resize = () => {
      const w = Math.round(cv.clientWidth || cv.parentElement.clientWidth || 340);
      if (w === W || !w) return;
      W = w; setup(cv, W, W); self.draw();
    };
    const toPx = v => [W / 2 + (v[0] / self.range) * (W / 2), W / 2 - (v[1] / self.range) * (W / 2)];
    const fromPx = (x, y) => [((x - W / 2) / (W / 2)) * self.range, (-(y - W / 2) / (W / 2)) * self.range];
    self.toPx = toPx; self.fromPx = fromPx;

    function arrow(ctx, from, to, color, width, head = 9, dash) {
      const [x0, y0] = from, [x1, y1] = to, dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy);
      if (L < 1) return;
      const ux = dx / L, uy = dy / L, h = Math.min(head, L * 0.45);
      ctx.save();
      ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
      if (dash) ctx.setLineDash(dash);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1 - ux * h * 0.8, y1 - uy * h * 0.8); ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(x1, y1);
      ctx.lineTo(x1 - ux * h - uy * h * 0.45, y1 - uy * h + ux * h * 0.45);
      ctx.lineTo(x1 - ux * h + uy * h * 0.45, y1 - uy * h - ux * h * 0.45);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    self.arrow = arrow;

    // text with a background-coloured outline, so it reads on top of beams without boxing them out
    function halo(ctx, txt, x, y, color) {
      ctx.save();
      ctx.lineJoin = 'round'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(251,250,248,0.92)';
      ctx.strokeText(txt, x, y);
      ctx.fillStyle = color; ctx.fillText(txt, x, y);
      ctx.restore();
    }

    self.draw = () => {
      if (!W) return;
      const st = self.state;
      const ctx = cv.getContext('2d');
      ctx.clearRect(0, 0, W, W);
      ctx.fillStyle = '#fbfaf8'; ctx.fillRect(0, 0, W, W);
      if (!st) return;
      if (self.auto) {
        let m = 1.25;
        for (const k of st.keys || []) m = Math.max(m, len(k.v));
        if (st.query) m = Math.max(m, len(st.query.v));
        for (const e of st.extra || []) m = Math.max(m, len(e.v));
        self.target = m * 1.22;
        if (reduceMotion()) self.range = self.target;
        if (Math.abs(self.target - self.range) > 0.01) {
          self.range += (self.target - self.range) * 0.35;
          if (!self._raf) self._raf = requestAnimationFrame(() => { self._raf = 0; self.draw(); });
        } else self.range = self.target;
      }
      const O = toPx([0, 0]);
      // grid: axes, the unit circle, and rings at 2, 4, 6… when zoomed out
      ctx.strokeStyle = 'rgba(34,39,42,0.10)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, O[1]); ctx.lineTo(W, O[1]); ctx.moveTo(O[0], 0); ctx.lineTo(O[0], W); ctx.stroke();
      const unit = W / 2 / self.range;
      ctx.setLineDash([3, 4]); ctx.strokeStyle = 'rgba(34,39,42,0.18)';
      ctx.beginPath(); ctx.arc(O[0], O[1], unit, 0, 2 * Math.PI); ctx.stroke();
      ctx.setLineDash([]);
      if (self.range > 3) {
        ctx.strokeStyle = 'rgba(34,39,42,0.06)';
        for (let r = 2; r < self.range * 1.5; r += 2) { ctx.beginPath(); ctx.arc(O[0], O[1], unit * r, 0, 2 * Math.PI); ctx.stroke(); }
      }
      if (st.ring) { ctx.fillStyle = MUTED; ctx.font = '10px "JetBrains Mono", monospace'; ctx.fillText('1', O[0] + unit * 0.71 + 3, O[1] - unit * 0.71 - 3); }

      const keys = st.keys || [];
      const qtip = st.query ? toPx(st.query.v) : null;
      // spotlight beams: a wedge from the query's tip to each key's tip, as wide as the weight
      if (qtip && st.beams !== false) {
        for (const k of keys) {
          if (k.dim || !(k.w > 0.004)) continue;
          const kt = toPx(k.v), dx = kt[0] - qtip[0], dy = kt[1] - qtip[1], L = Math.hypot(dx, dy);
          const half = 2 + k.w * W * 0.07;
          if (L < 2) continue;
          const nx = -dy / L, ny = dx / L;
          const g = ctx.createLinearGradient(qtip[0], qtip[1], kt[0], kt[1]);
          g.addColorStop(0, `rgba(204,42,65,${0.05 + 0.25 * k.w})`);
          g.addColorStop(1, `rgba(204,42,65,${0.08 + 0.42 * k.w})`);
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.moveTo(qtip[0], qtip[1]);
          ctx.lineTo(kt[0] + nx * half, kt[1] + ny * half);
          ctx.arc(kt[0], kt[1], half, Math.atan2(ny, nx), Math.atan2(-ny, -nx), dx * ny - dy * nx > 0);
          ctx.closePath(); ctx.fill();
        }
      }
      // ghosts (e.g. the arrows before a rotation)
      for (const g of st.ghosts || []) arrow(ctx, O, toPx(g.v), 'rgba(34,39,42,0.18)', 1.2, 7, [3, 3]);
      // keys
      for (const k of keys) {
        const t = toPx(k.v);
        // the weight blob, only when there are no beams (a beam's round end already marks its key)
        if (k.w > 0.004 && !k.dim && !(qtip && st.beams !== false)) {
          ctx.fillStyle = `rgba(204,42,65,${0.12 + 0.3 * k.w})`;
          ctx.beginPath(); ctx.arc(t[0], t[1], 6 + 16 * Math.sqrt(k.w), 0, 2 * Math.PI); ctx.fill();
        }
        arrow(ctx, O, t, k.dim ? 'rgba(34,39,42,0.22)' : (k.color || FG), k.dim ? 1.2 : 1.8, 8, k.dim ? [3, 3] : null);
      }
      for (const e of st.extra || []) arrow(ctx, O, toPx(e.v), e.color || FG, e.width || 2, 9, e.dash);
      if (st.post) st.post(ctx, toPx);
      if (st.query) arrow(ctx, O, qtip, RED, 3, 12);
      // labels, merged where tips overlap
      const groups = [];
      for (const k of keys) {
        if (!k.label) continue;
        const t = toPx(k.v);
        const g = groups.find(g => Math.hypot(g.x - t[0], g.y - t[1]) < 7);
        if (g) { g.labels.push(k.label); g.w += k.w || 0; g.dim = g.dim && k.dim; } else groups.push({ x: t[0], y: t[1], v: k.v, labels: [k.label], w: k.w || 0, dim: k.dim });
      }
      ctx.font = '600 13px "JetBrains Mono", monospace'; ctx.textBaseline = 'middle';
      const placed = [], hasPct = st.pct !== false && !!st.query, bh = hasPct ? 32 : 18;
      const hits = (x, y, tw) => placed.some(p => Math.abs(p.x - x) < (p.tw + tw) / 2 + 4 && Math.abs(p.y - y) < bh);
      groups.sort((a, b) => b.w - a.w); // the brightest keys get the best spots
      for (const g of groups) {
        const l = len(g.v) || 1, ux = g.v[0] / l, uy = -g.v[1] / l;
        const txt = g.labels.join(','), tw = ctx.measureText(txt).width;
        let x0 = clamp(g.x + ux * 16, tw / 2 + 3, W - tw / 2 - 3), y0 = g.y + uy * 16, x = x0, y = y0;
        // keys lined up in a row would stack their labels: try spots further out, then above and below
        for (const [dx, dy] of [[0, 0], [ux * 30, uy * 30], [0, bh], [0, -bh], [ux * 60, uy * 60], [0, 2 * bh], [0, -2 * bh]]) {
          x = clamp(x0 + dx, tw / 2 + 3, W - tw / 2 - 3); y = clamp(y0 + dy, 10, W - (hasPct ? 24 : 10));
          if (!hits(x, y, tw)) break;
        }
        placed.push({ x, y, tw });
        ctx.textAlign = 'center';
        halo(ctx, txt, x, y, g.dim ? 'rgba(34,39,42,0.35)' : FG);
        if (st.pct !== false && !g.dim && st.query) {
          ctx.font = '11px "JetBrains Mono", monospace';
          halo(ctx, pctS(g.w), x, y + 14, RED);
          ctx.font = '600 13px "JetBrains Mono", monospace';
        }
      }
      if (st.query && st.query.label) {
        const l = len(st.query.v) || 1, ux = st.query.v[0] / l, uy = -st.query.v[1] / l;
        ctx.font = '700 13px "JetBrains Mono", monospace'; ctx.fillStyle = RED; ctx.textAlign = 'center';
        const tw = ctx.measureText(st.query.label).width;
        // beside the tip (on the anticlockwise side), so it never sits on a key's label at the same spot
        const qx = clamp(qtip[0] + ux * 6 + uy * (tw / 2 + 12), tw / 2 + 3, W - tw / 2 - 3), qy = clamp(qtip[1] + uy * 6 - ux * 14, 10, W - 10);
        halo(ctx, st.query.label, qx, qy, RED);
      }
      for (const e of st.extra || []) if (e.label) {
        const t = toPx(e.v), l = len(e.v) || 1;
        ctx.font = '600 12px "JetBrains Mono", monospace'; ctx.fillStyle = e.color || FG; ctx.textAlign = 'center';
        ctx.fillText(e.label, clamp(t[0] + e.v[0] / l * 16, 14, W - 14), clamp(t[1] - e.v[1] / l * 16, 9, W - 9));
      }
      ctx.textAlign = 'start';
    };
    self.set = st => { self.state = st; self.draw(); };

    // dragging: onDrag(v, e, phase) with v in data units; pick(v) chooses what to drag (return falsy to ignore)
    if (opts.onDrag) {
      let drag = null;
      cv.addEventListener('pointerdown', e => {
        const r = cv.getBoundingClientRect(), v = fromPx((e.clientX - r.left) * W / r.width, (e.clientY - r.top) * W / r.height);
        drag = opts.pick ? opts.pick(v) : 'q';
        if (!drag) return;
        cv.setPointerCapture(e.pointerId); opts.onDrag(v, drag); e.preventDefault();
      });
      cv.addEventListener('pointermove', e => {
        if (!drag) return;
        const r = cv.getBoundingClientRect(), v = fromPx((e.clientX - r.left) * W / r.width, (e.clientY - r.top) * W / r.height);
        opts.onDrag(v, drag);
      });
      const end = () => { drag = null; };
      cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    }
    if (opts.onKey) {
      cv.tabIndex = 0;
      cv.addEventListener('keydown', e => { if (opts.onKey(e.key, e)) e.preventDefault(); });
    }
    new ResizeObserver(resize).observe(cv);
    resize();
    return self;
  }
  const pctS = w => (w >= 0.995 ? '100%' : w < 0.005 ? '0%' : Math.round(w * 100) + '%');

  // =====================================================================================================
  // The token strip: one button per token; the asking token is outlined, the others tinted by weight.
  // =====================================================================================================
  function Strip(host, onPick) {
    host.classList.add('strip');
    host.setAttribute('role', 'group');
    return {
      render(toks, { sel = -1, w = null, marks = null, dimAfter = true, pick = true } = {}) {
        host.innerHTML = toks.map((t, i) => {
          const wi = w ? w[i] : 0, fut = dimAfter && sel >= 0 && i > sel;
          const bg = w && !fut && i !== sel ? `background:rgba(204,42,65,${(0.06 + 0.6 * wi).toFixed(3)})` : '';
          const mk = marks && marks[i] != null ? `<span class="mk ${marks[i] ? 'ok' : 'no'}">${marks[i] ? '✓' : '·'}</span>` : '<span class="mk"></span>';
          return `<button type="button" class="tk${t === '^' ? ' start' : ''}${i === sel ? ' sel' : ''}${fut ? ' fut' : ''}" data-i="${i}" style="${bg}" ${pick ? '' : 'tabindex="-1"'} aria-label="token ${i}: ${t === '^' ? 'the frog emoji' : t === ' ' ? 'space' : t}${w && !fut ? ', weight ' + pctS(wi) : ''}">${mk}<span class="g">${glyph(t)}</span><span class="w">${w && !fut && i !== sel ? pctS(wi) : w && i === sel ? pctS(wi) : ''}</span><span class="ix">${i}</span></button>`;
        }).join('');
        if (pick) $$('.tk', host).forEach(b => b.addEventListener('click', () => onPick && onPick(+b.dataset.i)));
      },
    };
  }

  // =====================================================================================================
  // A 2×2 matrix you edit by dragging its numbers sideways (or arrow keys, or tap to type), plus a few ops.
  // =====================================================================================================
  function MatEd(host, label, M, onChange, { lim = 5, ops = ['I', '0', '×2', '×−1', '⟲', '⟳'], note = '' } = {}) {
    let m = copyM(M);
    host.classList.add('mated');
    host.innerHTML = `<div class="mname">${label}${note ? `<span class="small">${note}</span>` : ''}</div>
      <div class="mbr">${[0, 1].map(i => [0, 1].map(j => `<button type="button" class="scrub" data-i="${i}" data-j="${j}" aria-label="${label.replace(/<[^>]+>/g, '')} row ${i + 1} column ${j + 1}"></button>`).join('')).join('')}</div>
      ${ops.length ? `<div class="mops">${ops.map(o => `<button type="button" class="chip" data-op="${o}" title="${OPT[o]}">${o}</button>`).join('')}</div>` : ''}`;
    const cells = $$('.scrub', host);
    const paint = () => {
      const mx = Math.max(1e-9, ...m.flat().map(Math.abs));
      cells.forEach(c => {
        const v = m[c.dataset.i][c.dataset.j], a = (Math.abs(v) / mx * 0.42).toFixed(3);
        c.textContent = fmt(v, 1);
        c.style.background = v >= 0 ? `rgba(204,42,65,${a})` : `rgba(86,124,119,${a})`;
      });
    };
    const set = (v, quiet) => { m = roundM(v.map(r => r.map(x => clamp(x, -lim, lim)))); paint(); if (!quiet) onChange(copyM(m)); };
    cells.forEach(c => {
      const i = +c.dataset.i, j = +c.dataset.j;
      let x0 = 0, v0 = 0, moved = false, down = false;
      c.addEventListener('pointerdown', e => { down = true; moved = false; x0 = e.clientX; v0 = m[i][j]; c.setPointerCapture(e.pointerId); });
      c.addEventListener('pointermove', e => {
        if (!down) return;
        const dx = e.clientX - x0;
        if (Math.abs(dx) > 3) moved = true;
        if (moved) { const n = copyM(m); n[i][j] = Math.round((v0 + dx / 18) * 10) / 10; set(n); }
      });
      c.addEventListener('pointerup', () => {
        if (down && !moved) edit(c, i, j);
        down = false;
      });
      c.addEventListener('pointercancel', () => { down = false; });
      c.addEventListener('keydown', e => {
        const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
        if (d) { e.preventDefault(); const n = copyM(m); n[i][j] += d * (e.shiftKey ? 1 : 0.1); set(n); }
        else if (e.key === 'Enter') { e.preventDefault(); edit(c, i, j); }
      });
    });
    function edit(c, i, j) {
      const inp = document.createElement('input');
      Object.assign(inp, { type: 'number', step: '0.1', min: -lim, max: lim, value: m[i][j], className: 'scrubin' });
      inp.setAttribute('aria-label', c.getAttribute('aria-label'));
      c.replaceWith(inp); inp.focus(); inp.select();
      let done = false;
      const commit = ok => {
        if (done) return; done = true;
        inp.replaceWith(c);
        if (ok && inp.value !== '' && isFinite(+inp.value)) { const n = copyM(m); n[i][j] = +inp.value; set(n); }
        c.focus();
      };
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') commit(true); else if (e.key === 'Escape') commit(false); });
      inp.addEventListener('blur', () => commit(true));
    }
    $$('.mops button', host).forEach(b => b.addEventListener('click', () => {
      const o = b.dataset.op;
      if (o === 'I') set(I2());
      else if (o === '0') set([[0, 0], [0, 0]]);
      else if (o === '×2') set(m.map(r => r.map(v => v * 2)));
      else if (o === '×−1') set(m.map(r => r.map(v => -v)));
      else if (o === '⟲') set(mm(m, rotM(-STEP)));
      else if (o === '⟳') set(mm(m, rotM(STEP)));
    }));
    paint();
    return { get: () => copyM(m), set: (v, quiet) => set(v, quiet) };
  }
  const OPT = { I: 'identity: leave arrows as they are', 0: 'all zeros', '×2': 'double every number', '×−1': 'flip the sign of every number', '⟲': `rotate the output ${STEP}° anticlockwise`, '⟳': `rotate the output ${STEP}° clockwise` };

  // =====================================================================================================
  // The heat grid: one row per asking token, one column per token looked at; masked cells are left blank.
  // =====================================================================================================
  function heat(host, toks, A, { sel = -1, masked = null, onPick = null, nums = true, cap = '' } = {}) {
    const n = toks.length;
    let h = `<table class="heat" role="grid">${cap ? `<caption>${cap}</caption>` : ''}<tr><th></th>${toks.map(t => `<th>${glyph(t)}</th>`).join('')}</tr>`;
    for (let i = 0; i < n; i++) {
      h += `<tr class="${i === sel ? 'sel' : ''}" data-i="${i}"><th>${glyph(toks[i])}</th>`;
      for (let j = 0; j < n; j++) {
        const m = masked && masked[i][j], w = A[i][j];
        h += m ? '<td class="m" title="masked: can\'t look ahead"></td>'
          : `<td style="background:rgba(204,42,65,${(w * 0.85).toFixed(3)});color:${w > 0.55 ? '#fff' : 'inherit'}" title="${glyph(toks[i])}${i} → ${glyph(toks[j])}${j}: ${(w * 100).toFixed(1)}%">${nums ? (w < 0.005 ? '' : Math.round(w * 100)) : ''}</td>`;
      }
      h += '</tr>';
    }
    host.innerHTML = h + '</table>';
    if (onPick) $$('tr[data-i]', host).forEach(r => r.addEventListener('click', () => onPick(+r.dataset.i)));
  }

  // ---- shared formatting ----
  const vec = (v, d = 2) => `(${fmt(v[0], d)}, ${fmt(v[1], d)})`;
  const rv = (v, d = 2) => `\\begin{bmatrix}${num(v[0], d)} & ${num(v[1], d)}\\end{bmatrix}`;
  const tv = (v, d = 2) => `\\begin{bmatrix}${num(v[0], d)}\\\\${num(v[1], d)}\\end{bmatrix}`;
  const tm = (M, d = 1) => `\\begin{bmatrix}${num(M[0][0], d)} & ${num(M[0][1], d)}\\\\${num(M[1][0], d)} & ${num(M[1][1], d)}\\end{bmatrix}`;
  const tg = t => (t === '^' ? '\\langle\\text{frogs}\\rangle' : t === ' ' ? '\\text{(space)}' : `\\text{${t}}`);
  const labels = toks => toks.map((t, i) => glyph(t) + sub(i));

  // typeset the page's static math (prose, captions, drawers, cheat sheet) once, after the scripts have run
  document.addEventListener('DOMContentLoaded', () => {
    if (window.renderMathInElement) window.renderMathInElement(document.body, {
      delimiters: [{ left: '$$', right: '$$', display: true }, { left: '\\(', right: '\\)', display: false }],
      ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'], throwOnError: false,
    });
    if (typeof fitMathSoon === 'function') fitMathSoon();
  });

  return {
    ang, LETTER, ORDER, ALPHA, STEP, MAXLEN, posArrow, glyph, tokens, cleanWord,
    mv, vm, dot, len, rot, rotM, mm, I2, copyM, roundM, softmax, run, PUZ, PASS, check, targetShare, decode, store,
    Plane, Strip, MatEd, heat, pctS, vec, tv, rv, tm, tg, labels,
  };
})();
