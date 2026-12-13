// Shor's algorithm: demos. Depends on /lib/ia/figure.js ($, $$, fmt, tex, mathUpdater, setup, evtPos,
// RED, TEAL, FG, MUTED, PYHOOKS, reduceMotion, nfmt). Every demo registers PYHOOKS[name] = {inject, apply}.
(() => {
  const LINE = '#d8d2cc';
  const MONO = '12px JetBrains Mono, monospace';
  const TAU = 2 * Math.PI;
  const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; };
  // a^e mod n; safe while n^2 < 2^53
  const powmod = (a, e, n) => { let r = 1, b = a % n; while (e > 0) { if (e & 1) r = r * b % n; b = b * b % n; e = Math.floor(e / 2); } return r; };
  const period = (a, N) => { let x = a % N, r = 1; while (x !== 1) { x = x * a % N; r++; if (r > N) return -1; } return r; };
  const chips = (fig, sel, attr, val, on) => {
    const bs = $$(sel, fig);
    const mark = v => bs.forEach(b => b.classList.toggle('on', b.dataset[attr] === String(v)));
    bs.forEach(b => b.addEventListener('click', () => { mark(b.dataset[attr]); on(b.dataset[attr]); }));
    mark(val);
    return mark;
  };
  function fitCanvas(cv, aspect, draw, maxH = 1e9) {
    const go = () => { const w = cv.clientWidth || cv.parentElement.clientWidth || 360; const h = Math.min(maxH, Math.round(w * (typeof aspect === 'function' ? aspect(w) : aspect))); setup(cv, w, h); draw(); };
    new ResizeObserver(() => go()).observe(cv);
    go();
  }
  // a clock hand: t is the fraction of a turn, clockwise from 12 o'clock
  const hand = t => [Math.sin(TAU * t), -Math.cos(TAU * t)];
  function arrow(ctx, x0, y0, x1, y1, color, w = 1.6, head = 6) {
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy);
    if (L < 0.5) return;
    const ux = dx / L, uy = dy / L, h = Math.min(head, L * 0.6);
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1 - ux * h * 0.7, y1 - uy * h * 0.7); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - ux * h - uy * h * 0.5, y1 - uy * h + ux * h * 0.5);
    ctx.lineTo(x1 - ux * h * 0.75, y1 - uy * h * 0.75); ctx.lineTo(x1 - ux * h + uy * h * 0.5, y1 - uy * h - ux * h * 0.5); ctx.closePath(); ctx.fill();
  }
  // P(k) for an equal comb of m slots spaced r apart in Q slots (the start doesn't matter)
  function combP(Q, r, m) {
    const p = new Float64Array(Q);
    for (let k = 0; k < Q; k++) {
      const t = Math.PI * r * k / Q, s = Math.sin(t);
      p[k] = Math.abs(s) < 1e-9 ? m / Q : Math.pow(Math.sin(m * t) / s, 2) / (m * Q);
    }
    return p;
  }
  const sample = p => { let u = Math.random(), acc = 0; for (let i = 0; i < p.length; i++) { acc += p[i]; if (u < acc) return i; } return p.length - 1; };
  const fracTex = (a, b) => `\\tfrac{${a}}{${b}}`;

  window.SH = { fitCanvas, chips, hand, arrow };   // shared with helix.js

  // ===================================================================================
  // Demo 1 · trial division
  // ===================================================================================
  (() => {
    const fig = $('#td'); if (!fig) return;
    const inp = $('#td-in');
    let last = null;
    const upTex = mathUpdater('td', () => {
      if (!last || last.rsa) { tex($('#td-tex'), `N \\approx 2^{2048}: \\quad \\tfrac{\\sqrt N}{2} \\approx 2^{1023} \\approx 10^{308} \\text{ tries}`); return; }
      tex($('#td-tex'), `N = ${nfmt(last.n)}: \\quad \\sqrt N \\approx ${nfmt(Math.sqrt(last.n))}, \\quad \\text{tries} = ${nfmt(last.tries)}`);
    });
    function factor() {
      const s = inp.value.replace(/[,\s_]/g, '');
      if (!/^\d{1,15}$/.test(s) || +s < 2) { $('#td-out').innerHTML = 'type a whole number from 2 up to 15 digits (bigger ones lose precision in JavaScript)'; return; }
      const n = +s, t0 = performance.now();
      let tries = 1, p = n;
      if (n % 2 === 0) p = 2;
      else for (let d = 3; d * d <= n; d += 2) { tries++; if (n % d === 0) { p = d; break; } }
      const ms = performance.now() - t0;
      last = { n, p, tries, ms };
      const digits = s.length;
      $('#td-out').innerHTML = p === n
        ? `<span class="big">${nfmt(n)} is prime</span><br>${nfmt(tries)} tries · ${ms.toFixed(1)} ms`
        : `<span class="big">${nfmt(n)} = ${nfmt(p)} × ${nfmt(n / p)}</span><br>${digits} digits · ${nfmt(tries)} tries · ${ms < 1 ? '< 1' : ms.toFixed(0)} ms · multiplying them back: 1 step`;
      upTex();
    }
    function rsa() {
      last = { rsa: true };
      $('#td-out').innerHTML = `<span class="big">RSA-2048: 617 digits</span><br>trial division: about 10<sup>308</sup> tries<br>at a billion tries a second: about 10<sup>299</sup> seconds<br>age of the universe: about 4 × 10<sup>17</sup> seconds`;
      upTex();
    }
    const mark = chips(fig, '[data-n]', 'n', '3233', v => { if (v === 'rsa') rsa(); else { inp.value = v; factor(); } });
    $('#td-go').onclick = () => { mark(inp.value.replace(/[,\s_]/g, '')); factor(); };
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { mark(inp.value.replace(/[,\s_]/g, '')); factor(); } });
    PYHOOKS.td = { inject: () => ({ N: last && last.n ? last.n : 3233 }) };
    factor();
  })();

  // ===================================================================================
  // Demo 2 · the rhythm of a^x mod N
  // ===================================================================================
  (() => {
    const fig = $('#rh'); if (!fig) return;
    const cv = $('#rh-cv');
    const X = 36;
    let N = 15, a = 7;
    const coprimes = () => { const out = []; for (let b = 2; b < N; b++) if (gcd(b, N) === 1) out.push(b); return out; };
    function aChips() {
      $('#rh-as').innerHTML = coprimes().map(b => `<button type="button" class="chip${b === a ? ' on' : ''}" data-a="${b}">${b}</button>`).join('');
      $$('#rh-as [data-a]').forEach(b => b.onclick = () => { a = +b.dataset.a; aChips(); draw(); });
    }
    function analyse() {
      const r = period(a, N), seq = [];
      for (let x = 0; x < X; x++) seq.push(powmod(a, x, N));
      const res = { r, seq };
      if (r % 2) { res.fail = 'odd'; return res; }
      res.y = powmod(a, r / 2, N);
      if (res.y === N - 1) { res.fail = 'minus'; return res; }
      res.p = gcd(res.y - 1, N); res.q = gcd(res.y + 1, N);
      return res;
    }
    const upTex = mathUpdater('rh', () => {
      const R = analyse();
      let s = `a = ${a},\\ N = ${N}: \\quad r = ${R.r}`;
      if (R.fail === 'odd') s += `\\ \\text{is odd, so there is no } a^{r/2}`;
      else {
        s += `,\\quad a^{r/2} = ${a}^{${R.r / 2}} \\equiv ${R.y} \\pmod{${N}}`;
        if (R.fail) s += `\\equiv -1 \\quad \\text{(no luck)}`;
        else s += `\\\\[4pt] \\gcd(${R.y - 1},\\ ${N}) = ${R.p}, \\qquad \\gcd(${R.y + 1},\\ ${N}) = ${R.q}`;
      }
      tex($('#rh-tex'), s);
    });
    function draw() {
      const ctx = cv.getContext('2d'), W = cv._w, H = cv._h;
      ctx.clearRect(0, 0, W, H);
      const R = analyse();
      const padL = 30, padR = 10, top = 34, bot = 24;
      const xs = x => padL + (x + 0.5) * (W - padL - padR) / X, ys = v => H - bot - v / (N - 1) * (H - top - bot);
      // axes
      ctx.strokeStyle = LINE; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(padL, H - bot + 0.5); ctx.lineTo(W - padR, H - bot + 0.5); ctx.stroke();
      ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.textAlign = 'right';
      ctx.fillText('0', padL - 6, ys(0) + 4); ctx.fillText(String(N - 1), padL - 6, ys(N - 1) + 4);
      ctx.textAlign = 'center';
      // dashed line at every period, and the bracket on the first one
      ctx.strokeStyle = FG; ctx.setLineDash([3, 3]);
      for (let x = R.r; x < X; x += R.r) { const px = xs(x); ctx.beginPath(); ctx.moveTo(px, top - 6); ctx.lineTo(px, H - bot); ctx.stroke(); }
      ctx.setLineDash([]);
      for (let x = 0; x < X; x += R.r) ctx.fillText(String(x), xs(x), H - 7);
      if (R.r < X) {
        const x0 = xs(0), x1 = xs(R.r), yb = 16;
        ctx.strokeStyle = FG; ctx.beginPath(); ctx.moveTo(x0, yb); ctx.lineTo(x1, yb); ctx.moveTo(x0, yb - 4); ctx.lineTo(x0, yb + 4); ctx.moveTo(x1, yb - 4); ctx.lineTo(x1, yb + 4); ctx.stroke();
        ctx.fillStyle = FG; ctx.font = MONO; ctx.textAlign = x1 - x0 > 70 ? 'center' : 'left';
        ctx.fillText(`r = ${R.r}`, x1 - x0 > 70 ? (x0 + x1) / 2 : x1 + 6, yb - 5);
      }
      // the list
      ctx.strokeStyle = LINE; ctx.lineWidth = 1; ctx.beginPath();
      R.seq.forEach((v, x) => (x ? ctx.lineTo(xs(x), ys(v)) : ctx.moveTo(xs(x), ys(v)))); ctx.stroke();
      const showVals = W >= 560;
      R.seq.forEach((v, x) => {
        ctx.beginPath(); ctx.arc(xs(x), ys(v), v === 1 ? 4 : 3.2, 0, TAU);
        ctx.fillStyle = v === 1 ? RED : FG; ctx.fill();
        if (showVals) { ctx.fillStyle = MUTED; ctx.font = '10px JetBrains Mono, monospace'; ctx.textAlign = 'center'; ctx.fillText(String(v), xs(x), ys(v) - 7); }
      });
      // readout: the steps
      const head = `${a}ˣ mod ${N} = ${R.seq.slice(0, Math.min(R.r + 1, 8)).join(', ')}${R.r + 1 > 8 ? ', …' : ', …'} · repeats every <b>r = ${R.r}</b>`;
      let steps;
      if (R.fail === 'odd') steps = `<span class="bad">r = ${R.r} is odd</span>: there's no half power to split. Pick another a.`;
      else if (R.fail === 'minus') steps = `r is even ✓ · ${a}<sup>${R.r / 2}</sup> mod ${N} = ${R.y}, which is N − 1 <span class="bad">✗</span><br>the gcds would give 1 and ${N}. Pick another a.`;
      else steps = `r is even ✓ · ${a}<sup>${R.r / 2}</sup> mod ${N} = ${R.y}, not ${N - 1} ✓<br>gcd(${R.y} − 1, ${N}) = ${R.p} · gcd(${R.y} + 1, ${N}) = ${R.q}<br><span class="big">${N} = ${Math.min(R.p, R.q)} × ${Math.max(R.p, R.q)} ✨</span>`;
      $('#rh-out').innerHTML = head + '<br>' + steps;
      upTex();
    }
    chips(fig, '[data-n]', 'n', N, v => { N = +v; const cs = coprimes(); a = cs.includes(7) ? 7 : cs.includes(2) ? 2 : cs[0]; aChips(); draw(); });
    PYHOOKS.rh = { inject: () => ({ N, a }) };
    aChips();
    fitCanvas(cv, w => (w < 520 ? 0.62 : 0.36), draw, 300);
  })();

  // ===================================================================================
  // Demo 3 · spin the hands (signature)
  // ===================================================================================
  (() => {
    const fig = $('#hands'); if (!fig) return;
    const cv = $('#hands-cv'), sl = $('#hands-k');
    const Q = 32;
    let r = 4, x0 = 0, k = 3, sweep = null, L = {};
    const lit = () => { const xs = []; for (let x = x0; x < Q; x += r) xs.push(x); return xs; };
    const sumAt = kk => { let re = 0, im = 0; lit().forEach(x => { const [hx, hy] = hand(x * kk / Q); re += hx; im += hy; }); return [re, im]; };
    const lengths = () => { const out = []; for (let kk = 0; kk < Q; kk++) out.push(Math.hypot(...sumAt(kk))); return out; };
    function layout(W, H) {
      const wide = W >= 620;
      const stripH = 64;
      if (wide) {
        const cols = 8, gw = W * 0.6;
        return { wide, cols, rows: 4, gx: 10, gy: 10, gw: gw - 20, gh: H - stripH - 30, cx: gw + (W - gw) / 2, cy: (H - stripH - 14) / 2 + 4, cr: Math.min((W - gw) / 2, (H - stripH - 14) / 2) - 14, sy: H - stripH, sh: stripH - 22 };
      }
      const cols = 8, gh = W / cols * 4;
      const chainH = H - gh - stripH - 20;
      return { wide, cols, rows: 4, gx: 6, gy: 6, gw: W - 12, gh: gh - 6, cx: W / 2, cy: gh + 6 + chainH / 2, cr: Math.min(W / 2, chainH / 2) - 12, sy: H - stripH, sh: stripH - 22 };
    }
    const upTex = mathUpdater('hands', () => {
      const m = lit().length, [re, im] = sumAt(k), len = Math.hypot(re, im), t = r * k / Q;
      tex($('#hands-tex'), `Q = ${Q},\\ r = ${r},\\ x_0 = ${x0},\\ m = ${m},\\ k = ${fmt(k, Number.isInteger(k) ? 0 : 2)}: \\quad \\frac{rk}{Q} = ${fmt(t, 3)} \\text{ turns}, \\qquad |S(k)| = ${fmt(len, 2)} \\ \\text{of}\\ ${m}`);
    });
    function draw() {
      const ctx = cv.getContext('2d'), W = cv._w, H = cv._h, Lo = layout(W, H);
      ctx.clearRect(0, 0, W, H);
      const xs = lit(), set = new Set(xs), m = xs.length;
      // clock faces
      const cw = Lo.gw / Lo.cols, ch = Lo.gh / Lo.rows, rad = Math.max(4, Math.min(cw / 2 - 4, (ch - 13) / 2 - 1));
      for (let x = 0; x < Q; x++) {
        const cx = Lo.gx + (x % Lo.cols + 0.5) * cw, cy = Lo.gy + (Math.floor(x / Lo.cols) + 0.5) * ch;
        ctx.beginPath(); ctx.arc(cx, cy, rad, 0, TAU);
        ctx.lineWidth = 1; ctx.strokeStyle = set.has(x) ? FG : LINE; ctx.fillStyle = set.has(x) ? '#fff' : 'transparent';
        if (set.has(x)) ctx.fill();
        ctx.stroke();
        if (set.has(x)) { const [hx, hy] = hand(x * k / Q); arrow(ctx, cx, cy, cx + hx * rad * 0.85, cy + hy * rad * 0.85, RED, 1.6, Math.max(3, rad * 0.35)); }
        if (rad >= 7) { ctx.fillStyle = MUTED; ctx.font = '10px JetBrains Mono, monospace'; ctx.textAlign = 'center'; ctx.fillText(String(x), cx, cy + rad + 11); }
      }
      // the chain, head to tail
      const u = Lo.cr / m;
      ctx.strokeStyle = LINE; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.arc(Lo.cx, Lo.cy, Lo.cr, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      let px = Lo.cx, py = Lo.cy;
      xs.forEach(x => { const [hx, hy] = hand(x * k / Q); const nx = px + hx * u, ny = py + hy * u; arrow(ctx, px, py, nx, ny, RED, 1.4, Math.min(6, u * 0.45)); px = nx; py = ny; });
      arrow(ctx, Lo.cx, Lo.cy, px, py, FG, 2.6, 9);
      ctx.beginPath(); ctx.arc(Lo.cx, Lo.cy, 2.5, 0, TAU); ctx.fillStyle = FG; ctx.fill();
      ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.textAlign = 'center';
      if (Lo.cy + Lo.cr + 14 < Lo.sy - 18) ctx.fillText('dashed: all hands in step', Lo.cx, Lo.cy + Lo.cr + 14);
      else { ctx.textAlign = 'right'; ctx.fillText('dashed: all in step', W - 10, Lo.sy - 6); }
      // the strip: |S(k)|^2 for every k
      const Ls = lengths(), bw = (W - 20) / Q, mx = m * m;
      L = Ls;
      ctx.strokeStyle = LINE; ctx.beginPath(); ctx.moveTo(10, Lo.sy + Lo.sh + 0.5); ctx.lineTo(W - 10, Lo.sy + Lo.sh + 0.5); ctx.stroke();
      Ls.forEach((l, kk) => {
        const h = Math.max(1, l * l / mx * Lo.sh), x = 10 + kk * bw;
        const peak = l * l / mx > 0.25;
        ctx.fillStyle = peak ? RED : TEAL; ctx.globalAlpha = peak ? 0.85 : 0.45;
        ctx.fillRect(x + 1, Lo.sy + Lo.sh - h, Math.max(1, bw - 2), h); ctx.globalAlpha = 1;
      });
      const kx = 10 + (k + 0.5) * bw;
      ctx.strokeStyle = FG; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(kx, Lo.sy - 4); ctx.lineTo(kx, Lo.sy + Lo.sh + 2); ctx.stroke();
      ctx.fillStyle = MUTED; ctx.font = '10px JetBrains Mono, monospace'; ctx.textAlign = 'center';
      for (let kk = 0; kk < Q; kk += 8) ctx.fillText(String(kk), 10 + (kk + 0.5) * bw, Lo.sy + Lo.sh + 13);
      ctx.textAlign = 'left'; ctx.fillText('|sum|² for every speed k', 10, Lo.sy - 6);
      // readout
      const len = Math.hypot(px - Lo.cx, py - Lo.cy) / u, t = r * k / Q, whole = Math.abs(t - Math.round(t)) < 1e-9;
      const kTxt = Number.isInteger(k) ? String(k) : k.toFixed(1);
      $('#hands-kv').textContent = kTxt;
      $('#hands-out').innerHTML = `<span class="big">k = ${kTxt}: the sum is ${len.toFixed(1)} of ${m} hands long</span><br>`
        + `neighbouring lit hands differ by r·k/Q = ${r}·${kTxt}/${Q} = ${t.toFixed(t % 1 ? 3 : 0)} turn${t === 1 ? '' : 's'}`
        + (whole ? ` · <b>whole turns: they all line up</b>` : len < 0.05 * m ? ` · they go all the way round and cancel` : ` · they fan out and mostly cancel`)
        + `<br>long sums at k ≈ multiples of Q/r = ${Q}/${r} = ${(Q / r).toFixed(Q % r ? 2 : 0)}`;
      upTex();
    }
    const setK = v => { k = v; sl.value = Math.round(v); draw(); };
    function stopSweep() { if (sweep) { cancelAnimationFrame(sweep); sweep = null; $('#hands-sweep').textContent = '▶ sweep k'; } }
    $('#hands-sweep').onclick = () => {
      if (sweep) { stopSweep(); setK(Math.round(k)); return; }
      if (reduceMotion()) { setK((Math.round(k) + Q / r) % Q); return; }
      $('#hands-sweep').textContent = '❚❚ pause';
      let last = performance.now(), start = k >= Q - 1 ? 0 : k;
      k = start;
      const f = now => {
        k += (now - last) / 1000 * 2.4; last = now;
        if (k >= Q - 1) { k = Q - 1; stopSweep(); setK(Q - 1); return; }
        sl.value = Math.round(k); draw(); sweep = requestAnimationFrame(f);
      };
      sweep = requestAnimationFrame(f);
    };
    sl.addEventListener('input', () => { stopSweep(); setK(+sl.value); });
    $('#hands-shift').onclick = () => { x0 = (x0 + 1) % r; draw(); };
    $('#hands-reset').onclick = () => { stopSweep(); r = 4; x0 = 0; markR(4); setK(3); };
    const markR = chips(fig, '[data-r]', 'r', r, v => { r = +v; x0 = Math.min(x0, r - 1); draw(); });
    cv.addEventListener('click', e => {
      const [x, y] = evtPos(cv, e), Lo = layout(cv._w, cv._h);
      if (y < Lo.sy - 10) return;
      stopSweep(); setK(Math.max(0, Math.min(Q - 1, Math.floor((x - 10) / ((cv._w - 20) / Q)))));
    });
    cv.addEventListener('keydown', e => {
      const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!d) return;
      e.preventDefault(); stopSweep(); setK((Math.round(k) + d + Q) % Q);
    });
    PYHOOKS.hands = {
      inject: () => ({ Q, r, x0, k: Math.round(k) }),
      apply: ex => { const v = Math.round(+ex.k); if (isFinite(v) && v >= 0 && v < Q) { stopSweep(); setK(v); return `k set to ${v}`; } return 'expected export = {"k": a whole number from 0 to 31}'; },
    };
    fitCanvas(cv, w => (w >= 620 ? 0.46 : 1.4), draw, 760);
  })();

  // ===================================================================================
  // Demo 5 · the QFT machine
  // ===================================================================================
  (() => {
    const fig = $('#qft'); if (!fig) return;
    const cv = $('#qft-cv'), xs = $('#qft-x0');
    let n = 4, r = 4, x0 = 0, counts = null, lastK = null;
    const Q = () => 1 << n;
    const rChoices = () => [2, 3, 4, 5, 6, 8].filter(v => v < Q());
    function rChips() {
      if (!rChoices().includes(r)) r = rChoices().includes(4) ? 4 : 2;
      $('#qft-rs').innerHTML = rChoices().map(v => `<button type="button" class="chip${v === r ? ' on' : ''}" data-r="${v}">${v}</button>`).join('');
      $$('#qft-rs [data-r]').forEach(b => b.onclick = () => { r = +b.dataset.r; x0 = Math.min(x0, r - 1); clear(); rChips(); });
      xs.max = r - 1; xs.value = x0;
    }
    function state() {
      const q = Q(), lit = []; for (let x = x0; x < q; x += r) lit.push(x);
      const m = lit.length, amp = [];
      for (let k = 0; k < q; k++) {
        let re = 0, im = 0;
        lit.forEach(x => { re += Math.cos(TAU * x * k / q); im += Math.sin(TAU * x * k / q); });
        const s = 1 / Math.sqrt(m * q); amp.push([re * s, im * s]);
      }
      return { q, lit, m, amp, p: amp.map(([a, b]) => a * a + b * b) };
    }
    function clear() { counts = new Array(Q()).fill(0); lastK = null; draw(); }
    const upTex = mathUpdater('qft', () => {
      const S = state(), top = S.p.map((v, k) => [v, k]).filter(([v]) => v > 1e-3).sort((a, b) => b[0] - a[0]).slice(0, 6).sort((a, b) => a[1] - b[1]);
      tex($('#qft-tex'), `Q = ${S.q},\\ r = ${r},\\ m = ${S.m},\\ \\tfrac{Q}{r} = ${fmt(S.q / r, S.q % r ? 2 : 0)}: \\quad ${top.map(([v, k]) => `P(${k}) = ${fmt(v, 3)}`).join(',\\ ')}`);
    });
    function draw() {
      const ctx = cv.getContext('2d'), W = cv._w, H = cv._h, S = state(), q = S.q;
      ctx.clearRect(0, 0, W, H);
      const padL = 12, padR = 12, bw = (W - padL - padR) / q;
      const h1 = H * 0.28, y1 = 22 + h1;               // input panel baseline
      const y2top = y1 + 40, y2 = H - 40, h2 = y2 - y2top - 18; // output panel
      ctx.font = MONO; ctx.fillStyle = FG; ctx.textAlign = 'left';
      ctx.fillText('in: equal amplitudes on every r-th slot', padL, 14);
      ctx.fillText('out: chance of measuring k', padL, y1 + 28);
      ctx.strokeStyle = LINE; ctx.lineWidth = 1;
      [y1, y2].forEach(y => { ctx.beginPath(); ctx.moveTo(padL, y + 0.5); ctx.lineTo(W - padR, y + 0.5); ctx.stroke(); });
      const amp = 1 / Math.sqrt(S.m);
      S.lit.forEach(x => { const h = amp * h1; ctx.fillStyle = RED; ctx.globalAlpha = 0.8; ctx.fillRect(padL + x * bw + 1, y1 - h, Math.max(1, bw - 2), h); ctx.globalAlpha = 1; });
      const pmax = Math.max(...S.p);
      const hr = Math.max(3, Math.min(9, bw / 2 - 1));
      S.p.forEach((p, k) => {
        const h = p / pmax * h2, x = padL + k * bw;
        ctx.fillStyle = p > 0.5 * pmax ? RED : TEAL; ctx.globalAlpha = p > 0.5 * pmax ? 0.85 : 0.5;
        ctx.fillRect(x + 1, y2 - h, Math.max(1, bw - 2), h); ctx.globalAlpha = 1;
        if (p > 0.2 * pmax && bw >= 7) {
          // the output amplitude's phase as a small clock hand (counter-clockwise from 3 o'clock, like e^{iφ})
          const [a, b] = S.amp[k], ph = Math.atan2(b, a), cx = x + bw / 2, cy = y2 - h - hr - 4;
          ctx.strokeStyle = MUTED; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, cy, hr, 0, TAU); ctx.stroke();
          arrow(ctx, cx, cy, cx + Math.cos(ph) * hr * 0.9, cy - Math.sin(ph) * hr * 0.9, FG, 1.2, 3);
        }
      });
      // measurement tally as dots under the axis
      if (counts) {
        const cmax = Math.max(1, ...counts);
        counts.forEach((c, k) => {
          if (!c) return;
          const x = padL + (k + 0.5) * bw;
          ctx.fillStyle = k === lastK ? RED : FG;
          const dots = Math.min(c, 4);
          for (let i = 0; i < dots; i++) { ctx.beginPath(); ctx.arc(x, y2 + 7 + i * 6, 2.2, 0, TAU); ctx.fill(); }
          if (c > 4 || cmax > 4) { ctx.font = '9px JetBrains Mono, monospace'; ctx.textAlign = 'center'; ctx.fillStyle = MUTED; if (c > 4 && bw >= 12) ctx.fillText(String(c), x, H - 2); }
        });
      }
      ctx.font = '10px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.textAlign = 'center';
      const every = q <= 16 ? 1 : q <= 32 ? 4 : 8;
      if (!counts || !counts.some(c => c)) for (let k = 0; k < q; k += every) ctx.fillText(String(k), padL + (k + 0.5) * bw, y2 + 12);
      for (let x = 0; x < q; x += every) ctx.fillText(String(x), padL + (x + 0.5) * bw, y1 + 12);
      // readout
      const peaks = []; for (let s = 0; s < r; s++) peaks.push(s * q / r);
      const tot = counts ? counts.reduce((a, b) => a + b, 0) : 0;
      $('#qft-x0v').textContent = x0;
      $('#qft-out').innerHTML = `<span class="big">peaks at multiples of Q/r = ${q}/${r} = ${(q / r).toFixed(q % r ? 2 : 0)}</span>: `
        + peaks.map(v => Number.isInteger(v) ? v : '≈' + v.toFixed(1)).join(', ')
        + (lastK != null ? `<br>last: k = ${lastK} · k/Q = ${lastK}/${q} = ${(lastK / q).toFixed(3)}${r ? ` ≈ ${nearest(lastK / q)}` : ''}` : '')
        + (tot ? `<br>${tot} measurements` : '');
      upTex();
    }
    function nearest(f) { let best = [0, 1], bd = 9; for (let d = 1; d <= r; d++) { const s = Math.round(f * d), e = Math.abs(f - s / d); if (e < bd - 1e-9) { bd = e; best = [s, d]; } } return `${best[0]}/${best[1]}`; }
    function measure(times) {
      const S = state();
      if (!counts) counts = new Array(S.q).fill(0);
      for (let i = 0; i < times; i++) { lastK = sample(S.p); counts[lastK]++; }
      draw();
    }
    $('#qft-meas').onclick = () => measure(1);
    $('#qft-meas100').onclick = () => measure(100);
    $('#qft-clear').onclick = clear;
    xs.addEventListener('input', () => { x0 = +xs.value; draw(); });
    chips(fig, '[data-n]', 'n', n, v => { n = +v; x0 = 0; rChips(); clear(); });
    PYHOOKS.qft = { inject: () => ({ n, r, x0 }) };
    rChips(); counts = new Array(Q()).fill(0);
    fitCanvas(cv, w => (w < 520 ? 0.95 : 0.5), draw, 420);
  })();

  // ===================================================================================
  // Demo 6 · Shor's machine
  // ===================================================================================
  (() => {
    const fig = $('#shor'); if (!fig) return;
    const cv = $('#shor-cv');
    let N = 15, cur = null, log = [], busy = false;
    const qubits = () => Math.ceil(Math.log2(N * N));
    // convergents of k/Q: [[num, den], ...]
    function convergents(k, Q) {
      const out = []; let a = k, b = Q, h0 = 0, h1 = 1, k0 = 1, k1 = 0;
      while (b) { const c = Math.floor(a / b); [a, b] = [b, a - c * b]; [h0, h1] = [h1, c * h1 + h0]; [k0, k1] = [k1, c * k1 + k0]; out.push([h1, k1]); }
      return out;
    }
    function attempt(aFixed) {
      const Q = 1 << qubits();
      // a random a shares no factor with N, so every random attempt shows the quantum part; a typed a may be lucky
      let a = aFixed;
      if (!a) do { a = 2 + Math.floor(Math.random() * (N - 2)); } while (gcd(a, N) > 1);
      const at = { a, Q, N };
      const g = gcd(a, N);
      if (g > 1) { at.lucky = g; at.ok = true; at.p = g; at.q = N / g; return at; }
      const r = period(a, N); at.r = r;
      // the value register: x0 in 0..r-1 is picked with weight m (its comb size)
      const ms = []; for (let x0 = 0; x0 < r; x0++) ms.push(Math.ceil((Q - x0) / r));
      let u = Math.random() * Q, x0 = 0; while (u >= ms[x0]) { u -= ms[x0]; x0++; }
      at.x0 = x0; at.seen = powmod(a, x0, N);
      at.P = combP(Q, r, ms[x0]);
      const k = sample(at.P); at.k = k;
      // continued fractions: the first convergent denominator d (or a small multiple, up to 4·d) with a^d = 1;
      // searching further multiples would just be the classical period search in disguise
      at.conv = convergents(k, Q).filter(([s, d]) => d < N && d > 1 && s > 0);   // 0/1 and s/1 say nothing about r
      let guess = null;
      for (const [s, d] of at.conv) {
        for (let m = 1; m <= 4 && m * d < N; m++) if (powmod(a, m * d, N) === 1) { guess = { s, d, m, r: m * d }; break; }
        if (guess) break;
      }
      at.guess = guess;
      if (k === 0) { at.why = 'measured k = 0: no information'; return at; }
      if (!guess) { at.why = 'no fraction with a small denominator fits'; return at; }
      if (guess.r % 2) { at.why = `r = ${guess.r} is odd`; return at; }
      const y = powmod(a, guess.r / 2, N); at.y = y;
      if (y === N - 1) { at.why = `a^(r/2) = N − 1`; return at; }
      at.p = gcd(y - 1, N); at.q = gcd(y + 1, N);
      if (at.p === 1 || at.p === N) { at.why = 'gcd gave a trivial factor'; return at; }
      at.ok = true; return at;
    }
    const upTex = mathUpdater('shor', () => {
      if (!cur) { tex($('#shor-tex'), `N = ${N}: \\quad Q = 2^{${qubits()}} = ${1 << qubits()} \\ge N^2 = ${N * N}`); return; }
      if (cur.lucky) { tex($('#shor-tex'), `\\gcd(${cur.a}, ${N}) = ${cur.lucky}`); return; }
      const cv = cur.conv.map(([s, d]) => fracTex(s, d)).join(',\\ ');
      tex($('#shor-tex'), `\\frac{k}{Q} = \\frac{${cur.k}}{${cur.Q}} = ${fmt(cur.k / cur.Q, 5)} \\qquad \\text{convergents with denominator} < ${N}:\\ ${cv || '\\text{none}'}`);
    });
    function draw() {
      const ctx = cv.getContext('2d'), W = cv._w, H = cv._h;
      ctx.clearRect(0, 0, W, H);
      const padL = 12, padR = 12, top = 22, bot = 22, y0 = H - bot;
      ctx.strokeStyle = LINE; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(padL, y0 + 0.5); ctx.lineTo(W - padR, y0 + 0.5); ctx.stroke();
      ctx.font = MONO; ctx.textAlign = 'left'; ctx.fillStyle = FG;
      if (!cur || !cur.P) {
        ctx.fillStyle = MUTED; ctx.fillText(cur && cur.lucky ? `lucky: a = ${cur.a} shares a factor with ${N}, no quantum step needed` : `press run once: the chance of each k appears here`, padL, H / 2);
        return;
      }
      const Q = cur.Q, cols = Math.floor(W - padL - padR), per = Q / cols;
      // max per pixel column, so thin peaks survive at Q = 65,536
      const pm = Math.max(...cur.P);
      ctx.fillStyle = TEAL;
      for (let c = 0; c < cols; c++) {
        let mx = 0; const k0 = Math.floor(c * per), k1 = Math.max(k0 + 1, Math.floor((c + 1) * per));
        for (let k = k0; k < k1; k++) if (cur.P[k] > mx) mx = cur.P[k];
        const h = mx / pm * (y0 - top);
        if (h > 0.3) { ctx.globalAlpha = mx > 0.3 * pm ? 0.9 : 0.5; ctx.fillStyle = mx > 0.3 * pm ? FG : TEAL; ctx.fillRect(padL + c, y0 - h, 1, h); }
      }
      ctx.globalAlpha = 1;
      const kx = padL + cur.k / Q * cols;
      ctx.strokeStyle = RED; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(kx, top - 4); ctx.lineTo(kx, y0); ctx.stroke();
      ctx.fillStyle = RED; ctx.textAlign = kx > W - 110 ? 'right' : 'left';
      ctx.fillText(`k = ${nfmt(cur.k)}`, kx + (kx > W - 110 ? -6 : 6), top + 6);
      ctx.fillStyle = MUTED; ctx.font = '10px JetBrains Mono, monospace'; ctx.textAlign = 'left';
      ctx.fillText('0', padL, H - 6); ctx.textAlign = 'right'; ctx.fillText(nfmt(Q - 1), W - padR, H - 6);
      ctx.textAlign = 'center'; ctx.fillText(`k: ${qubits()} qubits, Q = ${nfmt(Q)}`, W / 2, H - 6);
    }
    function render() {
      draw();
      const out = [];
      if (!cur) out.push(`N = ${N}: ${qubits()} qubits for the slots, Q = 2<sup>${qubits()}</sup> = ${nfmt(1 << qubits())} ≥ N² = ${nfmt(N * N)}`);
      else if (cur.lucky) out.push(`<ol class="steps"><li>a = ${cur.a}: gcd(${cur.a}, ${N}) = ${cur.lucky}. Lucky guess, no quantum step needed.</li><li><span class="big">${N} = ${Math.min(cur.p, cur.q)} × ${Math.max(cur.p, cur.q)}</span></li></ol>`);
      else {
        const c = cur, steps = [];
        steps.push(`a = ${c.a} · gcd(a, N) = 1 ✓`);
        steps.push(`quantum part: measured the value ${c.seen}, so the slots are ${c.x0}, ${c.x0 + c.r}, ${c.x0 + 2 * c.r}, … · QFT · measured <b>k = ${nfmt(c.k)}</b>`);
        if (c.k === 0) steps.push(`<span class="bad">k = 0 says nothing about r</span>`);
        else {
          const conv = c.conv.slice(0, 6).map(([s, d]) => `${s}/${d}`).join(', ');
          steps.push(`k/Q = ${nfmt(c.k)}/${nfmt(c.Q)} = ${(c.k / c.Q).toFixed(5)} · fractions with denominator &lt; ${N}: ${conv || 'none'}`);
          if (c.guess) steps.push(`try r = ${c.guess.m > 1 ? `${c.guess.m} × ${c.guess.d} = ` : ''}${c.guess.r}: ${c.a}<sup>${c.guess.r}</sup> mod ${N} = 1 ✓`);
          else steps.push(`<span class="bad">no denominator d (or small multiple) has a<sup>d</sup> mod N = 1</span>`);
          if (c.guess && !(c.guess.r % 2) && c.y != null) steps.push(`${c.a}<sup>${c.guess.r / 2}</sup> mod ${N} = ${c.y}` + (c.ok ? ` · gcd(${c.y} − 1, ${N}) = ${c.p} · gcd(${c.y} + 1, ${N}) = ${c.q}` : ''));
        }
        steps.push(c.ok ? `<span class="big">${N} = ${Math.min(c.p, c.q)} × ${Math.max(c.p, c.q)} ✨</span>` : `<span class="bad">no luck: ${c.why}</span>. Run again.`);
        out.push(`<ol class="steps">${steps.map(s => `<li>${s}</li>`).join('')}</ol>`);
      }
      $('#shor-out').innerHTML = out.join('');
      $('#shor-log').innerHTML = log.length ? `<table><tr><th>#</th><th>a</th><th>k</th><th>r</th><th>result</th></tr>${log.map((c, i) => `<tr><td>${i + 1}</td><td>${c.a}</td><td>${c.k != null ? nfmt(c.k) : '–'}</td><td>${c.guess ? c.guess.r : c.lucky ? '–' : '?'}</td><td>${c.ok ? `<span class="ok">${Math.min(c.p, c.q)} × ${Math.max(c.p, c.q)}</span>` : c.why}</td></tr>`).join('')}</table>` : '';
      upTex();
    }
    function aInput() {
      const v = $('#shor-a').value.trim();
      if (!v) return 0;
      const a = Math.round(+v);
      return a >= 2 && a < N ? a : -1;
    }
    function runOnce() {
      const a = aInput();
      if (a < 0) { $('#shor-out').innerHTML = `a has to be a whole number from 2 to ${N - 1}, or empty for a random one`; return null; }
      cur = attempt(a); log.push(cur); render(); return cur;
    }
    $('#shor-run').onclick = () => { if (!busy) runOnce(); };
    $('#shor-until').onclick = () => {
      if (busy) return;
      busy = true; let n = 0;
      const go = () => {
        const c = runOnce(); n++;
        if (!c || c.ok || n >= 20 || aInput() > 0 && n >= 3) { busy = false; return; }
        setTimeout(go, reduceMotion() ? 0 : 450);
      };
      go();
    };
    $('#shor-reset').onclick = () => { cur = null; log = []; render(); };
    chips(fig, '[data-n]', 'n', N, v => { N = +v; cur = null; log = []; render(); });
    PYHOOKS.shor = { inject: () => ({ N }) };
    fitCanvas(cv, w => (w < 520 ? 0.55 : 0.3), render, 240);
  })();

  // typeset the page's static math once, after the scripts have run
  document.addEventListener('DOMContentLoaded', () => {
    if (window.renderMathInElement) window.renderMathInElement(document.body, {
      delimiters: [{ left: '$$', right: '$$', display: true }, { left: '\\(', right: '\\)', display: false }],
      ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'], throwOnError: false,
    });
    if (typeof fitMathSoon === 'function') fitMathSoon();
  });
})();
