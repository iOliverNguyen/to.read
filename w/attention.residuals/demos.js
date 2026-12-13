// demos.js: the page. Three recorded models (plain residual, full AttnRes, Block AttnRes; run.js, trained by this
// page's own model.js) feed every demo; the training demo can also train in your browser (worker.js).
// Uses the globals from /lib/ia/figure.js ($, $$, fmt, tex, mt, meq, matUpdater, mathUpdater, setup, evtPos, esc,
// reduceMotion, PYHOOKS, RED, TEAL, FG, MUTED), TG.DATA from ../tiny.gpt/data.js and AR from model.js.
(function () {
  'use strict';
  // typeset the page's static math once KaTeX's auto-render is in
  (function mathAll() {
    const go = () => window.renderMathInElement && window.renderMathInElement(document.body, {
      delimiters: [{ left: '$$', right: '$$', display: true }, { left: '\\[', right: '\\]', display: true }, { left: '\\(', right: '\\)', display: false }],
      ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'], throwOnError: false,
    });
    if (window.renderMathInElement) go(); else window.addEventListener('load', go);
  })();
  const LINE = '#d8d2cc';
  const redA = (a) => `rgba(204,42,65,${a})`, tealA = (a) => `rgba(86,124,119,${a})`, fgA = (a) => `rgba(34,39,42,${a})`;
  const n0 = (v) => Math.round(v).toLocaleString('en-US');
  const show = (c) => (c === ' ' ? '␣' : c);
  const KEYS = ['plain', 'full', 'block'];
  const NAMES = { plain: 'plain residual', full: 'AttnRes', block: 'Block AttnRes' };

  // ---------- data, models ----------
  const D = AR.data(TG.DATA), types = TG.DATA.types;
  const S = { R: null, models: {}, cfg: {}, ready: false, listeners: [] };
  const onReady = (fn) => (S.ready ? fn() : S.listeners.push(fn));
  function loadRecorded() {
    return new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = 'run.js';
      s.onload = res; s.onerror = () => rej(new Error('could not load run.js')); document.head.appendChild(s);
    }).then(() => {
      S.R = AR.RUN;
      for (const k of KEYS) {
        const r = S.R.runs[k], cfg = Object.assign({}, AR.CFG, { seed: r.seed, res: r.res, S: r.S, steps: S.R.meta.steps });
        S.cfg[k] = cfg; S.models[k] = AR.fromBuffer(cfg, AR.f16decode(S.R.w16[k]));
      }
      S.ready = true; S.listeners.forEach((f) => f());
    });
  }
  const L2 = AR.CFG.L * 2, d = AR.CFG.d;
  // layer names: layer l (1..16) is the attention (odd) or the MLP (even) of block ceil(l / 2); 17 = the output
  const lname = (l) => (l > L2 ? 'the output' : `layer ${l}`);
  const lkind = (l) => (l > L2 ? 'output' : l % 2 ? `attention of block ${(l + 1) / 2}` : `MLP of block ${l / 2}`);
  const sname = (i) => (i === 0 ? 'the embedding' : `layer ${i}`);
  const sshort = (i) => (i === 0 ? 'emb' : String(i));
  const encode = (ti, text) => D.enc([ti, text]);
  const vlen = (v, o = 0) => { let s = 0; for (let e = 0; e < d; e++) s += v[o + e] * v[o + e]; return Math.sqrt(s); };

  // ---------- small helpers ----------
  const relayouts = [];
  let rT = null;
  window.addEventListener('resize', () => { clearTimeout(rT); rT = setTimeout(() => relayouts.forEach((f) => f()), 120); });
  const widthOf = (el, min = 0) => { const p = el.parentElement, cs = getComputedStyle(p); return Math.max(min, Math.floor(p.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight))); };
  const setupW = (cv, w, h) => { const ctx = setup(cv, w, h); cv.style.width = w + 'px'; cv.style.height = h + 'px'; return ctx; };

  // a picker: the 8 emoji, a name, and the letter to follow. Calls onChange({ti, text, ids, pos}).
  // ids are the tokens the model reads plus the end (tiny.gpt counts the end too); pos indexes the token read.
  function picker(root, init, onChange) {
    const st = { ti: init.ti, text: init.text, pos: init.pos, ids: null };
    root.innerHTML = '<div class="btns pk-types" role="group" aria-label="type"></div>' +
      '<input type="text" class="tkin" maxlength="24" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="a name">' +
      '<div class="tkmsg small" aria-live="polite"></div><div class="atrow pk-row" role="group" aria-label="the name, one token per button: pick the one to follow"></div>';
    const tbox = $('.pk-types', root), input = $('input', root), msg = $('.tkmsg', root), row = $('.pk-row', root);
    types.forEach((t, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'chip emo'; b.textContent = t.emoji;
      b.title = t.label; b.setAttribute('aria-label', t.label);
      b.addEventListener('click', () => { st.ti = i; load(); });
      tbox.appendChild(b);
    });
    input.value = st.text;
    function load(keepPos) {
      const text = input.value.toLowerCase();
      const bad = [...text].filter((c) => !D.stoi.has(c) || D.stoi.get(c) <= 8);
      if (!text.length || bad.length) { msg.textContent = !text.length ? 'Type a name.' : `The model only knows a to z, spaces, hyphens and apostrophes ("${bad[0]}" isn't one).`; root.classList.add('stale'); return; }
      msg.textContent = ''; root.classList.remove('stale');
      st.text = text; st.ids = encode(st.ti, text);
      const n = st.ids.length - 1;
      if (!keepPos || st.pos >= n) st.pos = Math.min(keepPos ? st.pos : st.pos, n - 1);
      $$('button', tbox).forEach((b, i) => b.classList.toggle('on', i === st.ti));
      row.innerHTML = '';
      for (let t = 0; t < n; t++) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'tk' + (t === 0 ? ' start' : '') + (t === st.pos ? ' on' : '');
        b.textContent = t === 0 ? types[st.ti].emoji : show(D.itos[st.ids[t]]);
        b.setAttribute('aria-label', t === 0 ? 'the prompt ' + types[st.ti].emoji : `letter ${t}: ${D.itos[st.ids[t]] === ' ' ? 'space' : D.itos[st.ids[t]]}`);
        b.addEventListener('click', () => { st.pos = t; load(true); });
        row.appendChild(b);
      }
      onChange(st);
    }
    input.addEventListener('input', () => load(true));
    st.reset = () => { st.ti = init.ti; st.pos = init.pos; input.value = init.text; load(true); };
    st.load = load;
    return st;
  }
  const nextOf = (st) => { const c = D.itos[st.ids[st.pos + 1]]; return c === '.' ? 'the end' : `"${show(c)}"`; };
  const letterOf = (st) => (st.pos === 0 ? types[st.ti].emoji : `"${show(D.itos[st.ids[st.pos]])}"`);

  // the weights as a dict of nested lists by tensor name (for the 🐍 drawers)
  function pyW(m) {
    const { at } = AR.layout(m.cfg), out = {};
    const shape = (n) => {
      const { V, T, d, ff } = m.cfg;
      if (n === 'wte') return [V, d]; if (n === 'wpe') return [T, d]; if (n === 'head.W') return [d, V];
      if (n.endsWith('attn.W')) return [d, 3 * d]; if (n.endsWith('proj.W')) return [d, d];
      if (n.endsWith('fc.W')) return [d, ff * d]; if (n.endsWith('fc2.W')) return [ff * d, d];
      return null;
    };
    for (const n in at) {
      const v = m.w[n], sh = shape(n);
      out[n] = sh ? Array.from({ length: sh[0] }, (_, i) => Array.from(v.subarray(i * sh[1], (i + 1) * sh[1]))) : Array.from(v);
    }
    return out;
  }

  // the shares of what layer l reads, for one token: share_i = (w_i v_i . h) / |h|^2 (adds up to 1); and |h|
  function sharesAt(m, info, l, t) {
    const src = AR.sourcesOf(m, info, l - 1), k = src.v.length, H = info.h[l - 1], o = t * d, hh = vlen(H, o) ** 2;
    const sh = [], w = [];
    for (let i = 0; i < k; i++) {
      const a = src.a ? src.a[t * k + i] : 1; let s = 0;
      for (let e = 0; e < d; e++) s += src.v[i][o + e] * H[o + e];
      sh.push(a * s / hh); w.push(a);
    }
    return { sh, w, size: Math.sqrt(hh) };
  }
  // block AttnRes sources: which layers each source sums (b_0 = embedding; b_n = layers of block n; partial sum)
  function blockSources(l, S0) {
    const n = Math.floor((l - 1) / S0), i = (l - 1) % S0, out = [[0]];
    for (let b = 0; b < n; b++) out.push(Array.from({ length: S0 }, (_, j) => b * S0 + j + 1));
    if (l > L2) return out;
    if (i > 0) out.push(Array.from({ length: i }, (_, j) => n * S0 + j + 1));
    return out;
  }
  const srcLabel = (key, l, i) => {
    if (key !== 'block') return sname(i);
    const g = blockSources(l, S.cfg.block.S)[i];
    return g[0] === 0 ? 'the embedding' : g.length === 1 ? `layer ${g[0]}` : `layers ${g[0]}–${g[g.length - 1]}`;
  };

  // ================= Demo 1: who wrote the stream =================
  (function stack() {
    const cv = $('#stack-cv');
    if (!cv) return;
    const el = { pick: $('#stack-pick'), models: $('#stack-models'), out: $('#stack-out'), reset: $('#stack-reset') };
    const INIT = { ti: 3, text: 'slender bush frog', pos: 17 };
    let key = 'plain', pk = null, info = null, hover = null, cols = null;
    KEYS.forEach((k) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = NAMES[k]; b.dataset.k = k;
      b.addEventListener('click', () => { key = k; compute(); });
      el.models.appendChild(b);
    });
    function compute() {
      if (!S.ready || !pk || !pk.ids) return;
      $$('button', el.models).forEach((b) => b.classList.toggle('on', b.dataset.k === key));
      const m = S.models[key], o = AR.run(m, pk.ids, null, 1, { keep: true, probs: true });
      info = o.info; info.probs = o.probs;
      cols = [];
      for (let l = 1; l <= L2 + 1; l++) cols.push(sharesAt(m, info, l, pk.pos));
      draw(); readout(); mat(); math();
    }
    function draw() {
      const w = widthOf(cv), h = w < 520 ? 250 : 300;
      const ctx = setupW(cv, w, h);
      ctx.clearRect(0, 0, w, h);
      if (!cols) { ctx.fillStyle = MUTED; ctx.font = '13px JetBrains Mono, monospace'; ctx.textAlign = 'center'; ctx.fillText('loading the trained models…', w / 2, h / 2); return; }
      let top = 0, bot = 0;
      for (const c of cols) { let p = 0, n = 0; for (let i = 0; i < c.sh.length; i++) { const v = c.sh[i] * c.size; if (v > 0) p += v; else n -= v; } top = Math.max(top, p); bot = Math.max(bot, n); }
      const Lp = 34, R = 6, Tp = 8, B = 30, span = top + bot || 1;
      const y0 = Tp + (h - Tp - B) * (top / span), sc = (h - Tp - B) / span;
      const n = cols.length, cw = (w - Lp - R) / n, bw = Math.max(6, cw * 0.62);
      ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = MUTED; ctx.strokeStyle = LINE; ctx.lineWidth = 1;
      // size gridlines
      const step = span > 40 ? 10 : span > 16 ? 5 : span > 6 ? 2 : 1;
      ctx.textAlign = 'right';
      for (let v = 0; v <= top; v += step) { const y = y0 - v * sc; ctx.beginPath(); ctx.moveTo(Lp, y); ctx.lineTo(w - R, y); ctx.stroke(); ctx.fillText(String(v), Lp - 5, y + 3.5); }
      for (let v = step; v <= bot; v += step) { const y = y0 + v * sc; ctx.beginPath(); ctx.moveTo(Lp, y); ctx.lineTo(w - R, y); ctx.stroke(); ctx.fillText('−' + v, Lp - 5, y + 3.5); }
      cols.forEach((c, j) => {
        const x = Lp + j * cw + (cw - bw) / 2, last = c.sh.length - 1;
        let up = 0, dn = 0;
        // oldest at the bottom of the stack, newest on top
        for (let i = 0; i <= last; i++) {
          const v = c.sh[i] * c.size, hh = Math.abs(v) * sc;
          const newest = i === last && !(key === 'block' && j === n - 1);
          const isHover = hover && hover.j === j && hover.i === i;
          ctx.fillStyle = isHover ? FG : newest ? RED : v < 0 ? tealA(0.55) : i % 2 ? fgA(0.22) : fgA(0.36);
          if (i === 0 && !newest && !isHover) ctx.fillStyle = v < 0 ? tealA(0.35) : fgA(0.1);
          const y = v >= 0 ? y0 - up * sc - hh : y0 + dn * sc;
          ctx.fillRect(x, y, bw, Math.max(0.5, hh));
          if (hh > 2.5) { ctx.fillStyle = '#f8f7f5'; ctx.fillRect(x, v >= 0 ? y : y + hh - 0.6, bw, 0.6); }
          if (v >= 0) up += Math.abs(v); else dn += Math.abs(v);
        }
        // the stream's size: a tick at the top
        ctx.fillStyle = FG; ctx.fillRect(x - 2, y0 - c.size * sc - 1, bw + 4, 2);
        ctx.fillStyle = hover && hover.j === j ? FG : MUTED; ctx.textAlign = 'center';
        ctx.fillText(j === n - 1 ? 'out' : String(j + 1), x + bw / 2, h - B + 14);
      });
      ctx.fillStyle = MUTED; ctx.textAlign = 'left'; ctx.fillText('the input of layer …', Lp, h - 3);
      ctx.strokeStyle = FG; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(Lp, y0); ctx.lineTo(w - R, y0); ctx.stroke();
      cv._geo = { Lp, cw, bw, y0, sc, n };
    }
    function readout() {
      if (!cols) return;
      const j = hover ? hover.j : cols.length - 1, c = cols[j], l = j + 1, last = c.sh.length - 1;
      const i = hover && hover.i != null ? hover.i : last;
      const p = info.probs, V = AR.CFG.V, t = pk.pos;
      let best = 0; for (let q = 1; q < V; q++) if (p[t * V + q] > p[t * V + best]) best = q;
      const nb = key === 'block' && l > L2;
      el.out.innerHTML = `${NAMES[key]} · at ${letterOf(pk)} (next: ${nextOf(pk)})<br>` +
        `<b>${lname(l)}</b>${l <= L2 ? ` (${lkind(l)})` : ''} reads an arrow of size <span class="red">${c.size.toFixed(2)}</span>, built from ${c.sh.length} pieces. ` +
        `${srcLabel(key, l, i)} ${i === last && !nb ? '(the newest) ' : ''}${srcLabel(key, l, i).startsWith('layers ') ? 'give' : 'gives'} <span class="red">${(c.sh[i] * 100).toFixed(1)}%</span> of it` +
        (key === 'plain' ? '' : `, with weight ${(c.w[i] * 100).toFixed(1)}%`) + '.<br>' +
        `<span class="small">the model's guess for the next token: ${show(D.itos[best]) === '.' ? 'the end' : '"' + show(D.itos[best]) + '"'} at ${Math.round(p[t * V + best] * 100)}%</span>`;
    }
    const pickAt = (e) => {
      if (!cols || !cv._geo) return;
      const [px, py] = evtPos(cv, e), g = cv._geo, j = Math.floor((px - g.Lp) / g.cw);
      if (j < 0 || j >= g.n) return;
      const c = cols[j], v = (g.y0 - py) / g.sc;
      let up = 0, dn = 0, hit = c.sh.length - 1;
      for (let i = 0; i < c.sh.length; i++) {
        const s = c.sh[i] * c.size;
        if (s >= 0) { if (v >= up && v <= up + s) hit = i; up += s; } else { if (-v >= dn && -v <= dn - s) hit = i; dn -= s; }
      }
      hover = { j, i: hit }; draw(); readout();
    };
    cv.addEventListener('pointermove', pickAt); cv.addEventListener('pointerdown', pickAt);
    cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { hover = null; draw(); readout(); } });
    cv.addEventListener('keydown', (e) => {
      if (!cols) return;
      const dj = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0, di = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
      if (!dj && !di) return; e.preventDefault();
      const j = Math.max(0, Math.min(cols.length - 1, (hover ? hover.j : cols.length - 1) + dj));
      const k = cols[j].sh.length, i = Math.max(0, Math.min(k - 1, (hover && hover.j === j && hover.i != null ? hover.i : k - 1) + di));
      hover = { j, i }; draw(); readout();
    });
    el.reset.onclick = () => { key = 'plain'; hover = null; pk.reset(); };
    const mat = matUpdater('stack', () => {
      if (!cols) return '';
      const rows = cols.map((c, j) => [c.size, c.sh[c.sh.length - 1] * 100, c.sh[0] * 100]);
      return mt(`${NAMES[key]}, at ${letterOf(pk)}`, rows, { rows: cols.map((_, j) => (j === cols.length - 1 ? 'out' : 'layer ' + (j + 1))), cols: ['size |h|', 'newest %', 'emb %'], d: 2 });
    });
    const math = mathUpdater('stack', () => {
      if (!cols) return;
      const j = hover ? hover.j : cols.length - 1, c = cols[j], l = j + 1;
      const parts = c.sh.map((s, i) => (s * 100).toFixed(1)).slice(-4);
      tex($('#stack-tex'), `\\text{${lname(l)}: } |h| = ${c.size.toFixed(2)},\\quad \\text{shares} = (\\dots, ${parts.join(',\\ ')})\\%,\\quad \\textstyle\\sum = ${(c.sh.reduce((a, b) => a + b, 0) * 100).toFixed(1)}\\%`);
    });
    PYHOOKS.stack = {
      inject: () => ({ W: pyW(S.models.plain), cfg: { d, L: AR.CFG.L, H: AR.CFG.H }, vocab: D.itos, name: pk.text, type_idx: pk.ti, pos: pk.pos, js_size: cols && key === 'plain' ? cols.map((c) => c.size) : null }),
      apply: (ex) => {
        if (!ex || !Number.isInteger(ex.pos)) return 'export {"pos": n} picks the token to follow (counted from 0, the emoji is 0)';
        const n = pk.ids.length - 1; if (ex.pos < 0 || ex.pos >= n) return `pos must be between 0 and ${n - 1}`;
        pk.pos = ex.pos; key = 'plain'; pk.load(true); return `following token ${ex.pos} in the plain model ↑`;
      },
    };
    onReady(() => { pk = picker(el.pick, INIT, () => { hover = null; compute(); }); pk.load(true); });
    relayouts.push(draw);
    draw();
  })();

  // ================= Demo 2: dilution, averaged over 200 held-out names =================
  (function dilution() {
    const cvA = $('#dil-size'), cvB = $('#dil-ratio');
    if (!cvA) return;
    const el = { steps: $('#dil-steps'), out: $('#dil-out'), reset: $('#dil-reset'), pick: $('#dil-models') };
    let step = null, hover = null, other = 'full';
    const steps = () => Object.keys(S.R.runs.plain.meas).map(Number).sort((a, b) => a - b);
    const M = (k) => S.R.runs[k].meas[step];
    function chips() {
      el.steps.innerHTML = '<span class="lbl">after step</span>';
      for (const s of steps()) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'chip' + (s === step ? ' on' : ''); b.textContent = n0(s);
        b.addEventListener('click', () => { step = s; render(); }); el.steps.appendChild(b);
      }
      el.pick.innerHTML = '<span class="lbl">against</span>';
      for (const k of ['full', 'block']) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'chip' + (k === other ? ' on' : ''); b.textContent = NAMES[k];
        b.addEventListener('click', () => { other = k; render(); }); el.pick.appendChild(b);
      }
    }
    function bars(cv, vals, opt) {
      const w = widthOf(cv), h = w < 520 ? 190 : 220, ctx = setupW(cv, w, h);
      ctx.clearRect(0, 0, w, h);
      const Lp = 40, R = 6, Tp = 22, B = 22, n = vals[0].length, cw = (w - Lp - R) / n, bw = Math.max(3, cw * 0.36);
      const ymax = opt.ymax, y = (v) => Tp + (1 - Math.min(v, ymax) / ymax) * (h - Tp - B);
      ctx.font = '11px JetBrains Mono, monospace'; ctx.strokeStyle = LINE; ctx.fillStyle = MUTED; ctx.lineWidth = 1; ctx.textAlign = 'right';
      for (const t of opt.ticks) { ctx.beginPath(); ctx.moveTo(Lp, y(t)); ctx.lineTo(w - R, y(t)); ctx.stroke(); ctx.fillText(opt.fmt(t), Lp - 5, y(t) + 3.5); }
      ctx.textAlign = 'left'; ctx.fillStyle = FG; ctx.fillText(opt.title, Lp, 12);
      const colors = [fgA(0.55), RED];
      for (let j = 0; j < n; j++) {
        vals.forEach((vs, s) => {
          const x = Lp + j * cw + cw / 2 - bw + s * bw, v = vs[j];
          ctx.fillStyle = hover === j ? (s ? '#a61f33' : FG) : colors[s];
          ctx.fillRect(x, y(v), bw - 1, y(0) - y(v));
        });
        ctx.fillStyle = hover === j ? FG : MUTED; ctx.textAlign = 'center';
        if (n < 12 || j % 2 === 0 || hover === j || w > 600) ctx.fillText(opt.xl(j), Lp + j * cw + cw / 2, h - B + 14);
      }
      cv._geo = { Lp, cw, n };
    }
    function render() {
      if (!S.ready) return;
      chips();
      const a = M('plain'), b = M(other);
      const ymax = Math.max(...a.hIn, ...b.hIn) * 1.08;
      const tk = ymax > 30 ? [0, 10, 20, 30, 40, 50, 60].filter((t) => t < ymax) : ymax > 12 ? [0, 5, 10, 15, 20, 25].filter((t) => t < ymax) : [0, 2, 4, 6, 8, 10].filter((t) => t < ymax);
      bars(cvA, [a.hIn, b.hIn], { ymax, ticks: tk, fmt: String, title: 'size of what each layer reads, |h|', xl: (j) => (j === L2 ? 'out' : String(j + 1)) });
      const rmax = Math.max(...a.ratio, ...b.ratio) * 1.08;
      bars(cvB, [a.ratio, b.ratio], { ymax: rmax, ticks: [0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5].filter((t) => t < rmax), fmt: (t) => t.toFixed(1), title: 'how far each layer moves it, |f| / |h|', xl: (j) => String(j + 1) });
      $('#dil-leg2').textContent = NAMES[other];
      readout(); mat(); math();
    }
    function readout() {
      const a = M('plain'), b = M(other), j = hover;
      if (j == null) {
        el.out.innerHTML = `after step ${n0(step)}, averaged over ${n0(a.tokens)} tokens of 200 held-out names<br>` +
          `plain residual: what layer 1 reads has size <b>${a.hIn[0].toFixed(2)}</b>, what layer 16 reads <b>${a.hIn[L2 - 1].toFixed(2)}</b>; layer 16 moves it by <b>${a.ratio[L2 - 1].toFixed(2)}</b> of its size<br>` +
          `${NAMES[other]}: layer 16 reads size <b>${b.hIn[L2 - 1].toFixed(2)}</b> and moves it by <b>${b.ratio[L2 - 1].toFixed(2)}</b>`;
        return;
      }
      const l = j + 1;
      el.out.innerHTML = `after step ${n0(step)} · <b>${lname(l)}</b>${l <= L2 ? ` (${lkind(l)})` : ''}<br>` +
        `plain residual: reads size <b>${a.hIn[j].toFixed(2)}</b>` + (l <= L2 ? `, writes size <b>${a.fOut[j].toFixed(2)}</b>, ratio <b>${a.ratio[j].toFixed(2)}</b>` : '') + '<br>' +
        `${NAMES[other]}: reads size <b>${b.hIn[j].toFixed(2)}</b>` + (l <= L2 ? `, writes size <b>${b.fOut[j].toFixed(2)}</b>, ratio <b>${b.ratio[j].toFixed(2)}</b>` : '');
    }
    for (const cv of [cvA, cvB]) {
      const pick = (e) => { const g = cv._geo; if (!g) return; const [px] = evtPos(cv, e), j = Math.floor((px - g.Lp) / g.cw); if (j < 0 || j >= g.n) return; hover = j; render(); };
      cv.addEventListener('pointermove', pick); cv.addEventListener('pointerdown', pick);
      cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { hover = null; render(); } });
      cv.addEventListener('keydown', (e) => { const dj = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!dj || !cv._geo) return; e.preventDefault(); hover = Math.max(0, Math.min(cv._geo.n - 1, (hover ?? -1) + dj)); render(); });
    }
    el.reset.onclick = () => { step = steps().at(-1); hover = null; other = 'full'; render(); };
    const mat = matUpdater('dilution', () => {
      const a = M('plain'), b = M(other);
      return mt(`after step ${n0(step)}`, a.hIn.map((_, j) => [a.hIn[j], j < L2 ? a.fOut[j] : NaN, j < L2 ? a.ratio[j] : NaN, b.hIn[j], j < L2 ? b.fOut[j] : NaN, j < L2 ? b.ratio[j] : NaN]),
        { rows: a.hIn.map((_, j) => (j === L2 ? 'out' : 'layer ' + (j + 1))), cols: ['plain |h|', '|f|', 'ratio', NAMES[other] + ' |h|', '|f|', 'ratio'], d: 2 });
    });
    const math = mathUpdater('dilution', () => {
      const a = M('plain');
      tex($('#dil-tex'), `\\text{plain, after step ${step}:}\\quad |h_1| = ${a.hIn[0].toFixed(2)},\\ |h_8| = ${a.hIn[7].toFixed(2)},\\ |h_{16}| = ${a.hIn[L2 - 1].toFixed(2)},\\ |h_{\\text{out}}| = ${a.hIn[L2].toFixed(2)}`);
    });
    PYHOOKS.dilution = {
      inject: () => ({ W: pyW(S.models.plain), cfg: { d, L: AR.CFG.L, H: AR.CFG.H }, vocab: D.itos, names: TG.DATA.val.slice(0, 200).map((r) => r[1]), types: TG.DATA.val.slice(0, 200).map((r) => r[0]), js_size: S.R.runs.plain.meas[steps().at(-1)].hIn }),
    };
    onReady(() => { step = steps().at(-1); render(); });
    relayouts.push(() => S.ready && render());
  })();

  // ================= Demo 3 (signature): be the layer, drag its query over depth =================
  (function spot() {
    const cv = $('#spot-cv');
    if (!cv) return;
    const el = { pick: $('#spot-pick'), strip: $('#spot-strip'), out: $('#spot-out'), mode: $('#spot-mode'), learned: $('#spot-learned'), zero: $('#spot-zero'), reset: $('#spot-reset'), note: $('#spot-note') };
    const INIT = { ti: 3, text: 'slender bush frog', pos: 17, layer: 15 };
    const st = { plain: false, layer: INIT.layer, q: null, base: null, keys: null, info: null, out: null, learnedOut: null };
    let pk = null, W = 0, range = 8, dragging = false;
    const m = () => S.models[st.plain ? 'plain' : 'full'];
    const dot = (a, b) => { let s = 0; for (let e = 0; e < d; e++) s += a[e] * b[e]; return s; };
    // the plane: u1 along the learned query, u2 the direction (orthogonal to u1) in which the keys spread the most
    function basis() {
      const mm = S.models.full, l = st.layer, info = AR.run(mm, pk.ids, null, 1, { keep: true }).info;
      const src = AR.sourcesOf(mm, info, l - 1), g = mm.w[`res.${l - 1}.g`], k = src.v.length, t = pk.pos;
      const keys = src.v.map((V) => { const o = t * d; let ms = 0; for (let e = 0; e < d; e++) ms += V[o + e] * V[o + e]; const ri = 1 / Math.sqrt(ms / d + 1e-6); return Float64Array.from({ length: d }, (_, e) => g[e] * V[o + e] * ri); });
      const wq = mm.w[`res.${l - 1}.w`], wn = Math.sqrt(dot(wq, wq));
      let u1 = wn > 1e-6 ? Float64Array.from(wq, (x) => x / wn) : null;
      const mean = new Float64Array(d); keys.forEach((kk) => kk.forEach((x, e) => (mean[e] += x / k)));
      const cen = keys.map((kk) => Float64Array.from(kk, (x, e) => x - mean[e]));
      const top = (orth) => { // power iteration for the main spread direction, orthogonal to `orth`
        let u = Float64Array.from({ length: d }, (_, e) => Math.sin(e * 1.7 + 1));
        for (let it = 0; it < 60; it++) {
          if (orth) { const p = dot(u, orth); for (let e = 0; e < d; e++) u[e] -= p * orth[e]; }
          const nu = new Float64Array(d);
          for (const c of cen) { const p = dot(c, u); for (let e = 0; e < d; e++) nu[e] += p * c[e]; }
          if (orth) { const p = dot(nu, orth); for (let e = 0; e < d; e++) nu[e] -= p * orth[e]; }
          const n = Math.sqrt(dot(nu, nu)) || 1; u = nu.map((x) => x / n);
        }
        return u;
      };
      if (!u1) u1 = top(null);
      const u2 = top(u1);
      st.base = { u1, u2, wn };
      st.keys = keys.map((kk) => [dot(kk, u1), dot(kk, u2)]);
      st.q = st.q || [wn, 0];
      range = Math.max(...st.keys.map(([x, y]) => Math.hypot(x, y)), Math.hypot(st.q[0], st.q[1]), 1) * 1.15;
    }
    const qVec = () => Float64Array.from({ length: d }, (_, e) => st.q[0] * st.base.u1[e] + st.q[1] * st.base.u2[e]);
    const nameLoss = (o) => o.loss;
    function compute(rebasis) {
      if (!S.ready || !pk || !pk.ids) return;
      if (rebasis && !st.plain) { st.q = null; basis(); }
      const opts = { keep: true, probs: true };
      if (!st.plain) opts.query = { l: st.layer, w: qVec() };
      const o = AR.run(m(), pk.ids, null, 1, opts);
      st.info = o.info; st.out = o;
      if (!st.plain) st.learnedOut = AR.run(m(), pk.ids, null, 1, { probs: true });
      draw(); strip(); readout(); mat(); math();
    }
    // ---- the plane ----
    const toPx = (v) => [W / 2 + (v[0] / range) * (W / 2), W / 2 - (v[1] / range) * (W / 2)];
    const fromPx = (x, y) => [((x - W / 2) / (W / 2)) * range, (-(y - W / 2) / (W / 2)) * range];
    function arrow(ctx, a, b, color, width, head = 9, dash) {
      const dx = b[0] - a[0], dy = b[1] - a[1], Ln = Math.hypot(dx, dy); if (Ln < 1) return;
      const ux = dx / Ln, uy = dy / Ln, h = Math.min(head, Ln * 0.45);
      ctx.save(); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; if (dash) ctx.setLineDash(dash);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0] - ux * h * 0.8, b[1] - uy * h * 0.8); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(b[0], b[1]); ctx.lineTo(b[0] - ux * h - uy * h * 0.45, b[1] - uy * h + ux * h * 0.45); ctx.lineTo(b[0] - ux * h + uy * h * 0.45, b[1] - uy * h - ux * h * 0.45); ctx.closePath(); ctx.fill(); ctx.restore();
    }
    function halo(ctx, txt, x, y, color) { ctx.save(); ctx.lineJoin = 'round'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(251,250,248,0.92)'; ctx.strokeText(txt, x, y); ctx.fillStyle = color; ctx.fillText(txt, x, y); ctx.restore(); }
    function draw() {
      W = Math.min(360, widthOf(cv)); const ctx = setupW(cv, W, W);
      ctx.fillStyle = '#fbfaf8'; ctx.fillRect(0, 0, W, W);
      if (!st.info) return;
      if (st.plain) {
        ctx.fillStyle = MUTED; ctx.font = '13px JetBrains Mono, monospace'; ctx.textAlign = 'center';
        ['A plain residual has no query.', 'Every earlier output gets', 'weight 1, whatever it holds.'].forEach((s, i) => ctx.fillText(s, W / 2, W / 2 - 18 + i * 20));
        return;
      }
      const O = toPx([0, 0]);
      ctx.strokeStyle = 'rgba(34,39,42,0.10)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, O[1]); ctx.lineTo(W, O[1]); ctx.moveTo(O[0], 0); ctx.lineTo(O[0], W); ctx.stroke();
      const A = st.info.alpha[st.layer - 1], k = st.keys.length, t = pk.pos, a = Array.from({ length: k }, (_, i) => A[t * k + i]);
      const qt = toPx(st.q);
      st.keys.forEach((kk, i) => {
        const kt = toPx(kk), dx = kt[0] - qt[0], dy = kt[1] - qt[1], Ln = Math.hypot(dx, dy), w = a[i];
        if (w < 0.004 || Ln < 2) return;
        const half = 2 + w * W * 0.07, nx = -dy / Ln, ny = dx / Ln;
        const g = ctx.createLinearGradient(qt[0], qt[1], kt[0], kt[1]);
        g.addColorStop(0, redA(0.05 + 0.25 * w)); g.addColorStop(1, redA(0.08 + 0.42 * w)); ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(qt[0], qt[1]); ctx.lineTo(kt[0] + nx * half, kt[1] + ny * half);
        ctx.arc(kt[0], kt[1], half, Math.atan2(ny, nx), Math.atan2(-ny, -nx), dx * ny - dy * nx > 0); ctx.closePath(); ctx.fill();
      });
      st.keys.forEach((kk, i) => arrow(ctx, O, toPx(kk), i === 0 ? fgA(0.45) : fgA(0.75), 1.5, 7, i === 0 ? [3, 3] : null));
      if (st.base.wn > 1e-6) { const lt = toPx([st.base.wn, 0]); ctx.strokeStyle = redA(0.6); ctx.lineWidth = 1.2; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.arc(lt[0], lt[1], 6, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
      arrow(ctx, O, qt, RED, 3, 12);
      ctx.font = '600 12px "JetBrains Mono", monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const placed = [];
      st.keys.map((kk, i) => ({ kk, i, w: a[i] })).sort((x, y) => y.w - x.w).forEach(({ kk, i, w }) => {
        const kt = toPx(kk), Ln = Math.hypot(kk[0], kk[1]) || 1, ux = kk[0] / Ln, uy = -kk[1] / Ln, txt = sshort(i);
        let x = kt[0] + ux * 12, y = kt[1] + uy * 12;
        for (let tries = 0; tries < 6 && placed.some((p) => Math.abs(p[0] - x) < 16 && Math.abs(p[1] - y) < 12); tries++) { x += ux * 10; y += uy * 10 + (tries % 2 ? 10 : -10); }
        x = Math.max(12, Math.min(W - 12, x)); y = Math.max(8, Math.min(W - 8, y)); placed.push([x, y]);
        halo(ctx, txt, x, y, w > 0.15 ? RED : FG);
      });
      ctx.textBaseline = 'alphabetic';
      ctx.font = '11px JetBrains Mono, monospace'; ctx.textAlign = 'left'; halo(ctx, `query of layer ${st.layer}`, 6, W - 8, RED);
    }
    function setQ(e) {
      const [x, y] = evtPos(cv, e); st.q = fromPx(x, y);
      const r = Math.hypot(st.q[0], st.q[1]); if (r > range * 0.98) { st.q = st.q.map((v) => v * range * 0.98 / r); }
      compute(false);
    }
    cv.addEventListener('pointerdown', (e) => { if (st.plain || !st.base) return; dragging = true; cv.setPointerCapture(e.pointerId); setQ(e); });
    cv.addEventListener('pointermove', (e) => { if (dragging) setQ(e); });
    cv.addEventListener('pointerup', () => { dragging = false; });
    cv.addEventListener('keydown', (e) => {
      if (st.plain || !st.base) return;
      const s = range * 0.03, mv = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, s], ArrowDown: [0, -s] }[e.key];
      if (!mv) return; e.preventDefault(); st.q = [st.q[0] + mv[0], st.q[1] + mv[1]]; compute(false);
    });
    // ---- the strip of layers ----
    function strip() {
      const l = st.layer, t = pk.pos, A = st.plain ? null : st.info.alpha[l - 1], k = l;
      let html = '';
      for (let i = 0; i <= L2 + 1; i++) {
        const isReader = i === l || (i === L2 + 1 && l === L2 + 1), src = i < l, w = src ? (A ? A[t * k + i] : 1) : 0;
        const bg = src ? (A ? redA(Math.min(0.85, 0.08 + w * 1.4)) : fgA(0.16)) : '#fff';
        const lab = i === 0 ? 'emb' : i === L2 + 1 ? 'out' : String(i);
        const sub = src ? (A ? (w * 100 >= 9.95 ? Math.round(w * 100) : (w * 100).toFixed(1)) + '%' : '×1') : isReader ? 'reads' : '';
        html += `<button type="button" class="lt${isReader ? ' rd' : ''}${!src && !isReader ? ' after' : ''}${i === 0 ? ' emb' : ''}" data-i="${i}" aria-label="${i === 0 ? 'the embedding' : i === L2 + 1 ? 'the output' : 'layer ' + i}${src ? ', weight ' + sub : ''}${i > 0 ? ': pick it as the reader' : ''}" style="background:${bg};${A && w > 0.45 ? 'color:#fff' : ''}"><span>${lab}</span><small>${sub}</small></button>`;
      }
      el.strip.innerHTML = html;
      $$('button', el.strip).forEach((b) => b.addEventListener('click', () => { const i = +b.dataset.i; if (i === 0) return; st.layer = i; compute(true); }));
    }
    function top3(o) {
      const V = AR.CFG.V, t = pk.pos, p = Array.from(o.probs.subarray(t * V, (t + 1) * V)).map((v, c) => [v, c]).sort((a, b) => b[0] - a[0]).slice(0, 3);
      return p.map(([v, c]) => `${c === 0 ? 'end' : '"' + show(D.itos[c]) + '"'} ${Math.round(v * 100)}%`).join(', ');
    }
    function readout() {
      const l = st.layer, t = pk.pos, size = vlen(st.info.h[l - 1], t * d), V = AR.CFG.V, y = pk.ids[t + 1];
      const pr = (o) => (o.probs[t * V + y] * 100).toFixed(1);
      if (st.plain) {
        el.out.innerHTML = `plain residual · ${lname(l)} reads the sum of all ${l} earlier outputs, size <span class="red">${size.toFixed(2)}</span><br>` +
          `next token ${nextOf(pk)}: the model gives it <b>${pr(st.out)}%</b> · its guesses: ${top3(st.out)}<br>loss on this name <b>${nameLoss(st.out).toFixed(3)}</b>`;
        return;
      }
      const lo = st.learnedOut, moved = !(Math.abs(st.q[0] - st.base.wn) + Math.abs(st.q[1]) <= 1e-9); // wn is NaN after a 🐍 export: always 'your' query
      el.out.innerHTML = `AttnRes · ${lname(l)} reads a mix of size <span class="red">${size.toFixed(2)}</span>, weights from its query ${moved ? '(<b>your</b> query)' : '(the <b>learned</b> query)'}<br>` +
        `next token ${nextOf(pk)}: the model gives it <b>${pr(st.out)}%</b>${moved ? ` (learned query: ${pr(lo)}%)` : ''} · its guesses: ${top3(st.out)}<br>` +
        `loss on this name <b>${nameLoss(st.out).toFixed(3)}</b>${moved ? ` (learned query: ${nameLoss(lo).toFixed(3)})` : ''}`;
    }
    function setMode(plain) {
      st.plain = plain; $$('button', el.mode).forEach((b) => b.classList.toggle('on', (b.dataset.m === 'plain') === plain));
      el.learned.disabled = el.zero.disabled = plain; compute(true);
    }
    $$('button', el.mode).forEach((b) => b.addEventListener('click', () => setMode(b.dataset.m === 'plain')));
    el.learned.onclick = () => { st.q = null; basis(); compute(false); };
    el.zero.onclick = () => { st.q = [0, 0]; compute(false); };
    el.reset.onclick = () => { st.layer = INIT.layer; st.plain = false; $$('button', el.mode).forEach((b) => b.classList.toggle('on', b.dataset.m !== 'plain')); el.learned.disabled = el.zero.disabled = false; st.q = null; pk.reset(); };
    const mat = matUpdater('spot', () => {
      if (!st.info) return '';
      const l = st.layer, t = pk.pos;
      if (st.plain) return mt(`plain residual, ${lname(l)}`, [[l, vlen(st.info.h[l - 1], t * d)]], { cols: ['sources', 'size |h|'], d: 2 });
      const A = st.info.alpha[l - 1], k = l;
      return mt(`${lname(l)} at ${letterOf(pk)}: keys in the plane, score, weight`, st.keys.map((kk, i) => [kk[0], kk[1], st.q[0] * kk[0] + st.q[1] * kk[1], A[t * k + i] * 100]),
        { rows: st.keys.map((_, i) => sname(i)), cols: ['k·u₁', 'k·u₂', 'score s', 'weight %'], d: 2 }) +
        mt('the query in the plane', [st.q], { cols: ['along u₁', 'along u₂'], d: 2 });
    });
    const math = mathUpdater('spot', () => {
      if (!st.info || st.plain) { tex($('#spot-tex'), '\\text{plain residual: } h_l = \\textstyle\\sum_{i<l} v_i \\text{ (every weight 1)}'); return; }
      const l = st.layer, t = pk.pos, A = st.info.alpha[l - 1], k = l;
      const order = Array.from({ length: k }, (_, i) => i).sort((a, b) => A[t * k + b] - A[t * k + a]).slice(0, 3);
      const sc = (i) => st.q[0] * st.keys[i][0] + st.q[1] * st.keys[i][1];
      tex($('#spot-tex'), `l = ${l}:\\quad ` + order.map((i) => `s_{${i}\\to ${l}} = ${num(sc(i))},\\ \\alpha_{${i}\\to ${l}} = ${(A[t * k + i]).toFixed(3)}`).join(';\\quad ') + `\\quad |h_{${l}}| = ${vlen(st.info.h[l - 1], t * d).toFixed(2)}`);
    });
    PYHOOKS.spot = {
      inject: () => ({ W: pyW(S.models.full), cfg: { d, L: AR.CFG.L, H: AR.CFG.H }, vocab: D.itos, name: pk.text, type_idx: pk.ti, pos: pk.pos, layer: st.layer - 1, query: Array.from(st.plain ? S.models.full.w[`res.${st.layer - 1}.w`] : qVec()), js_alpha: st.plain ? null : Array.from({ length: st.layer }, (_, i) => st.info.alpha[st.layer - 1][pk.pos * st.layer + i]) }),
      apply: (ex) => {
        const q = ex && ex.query;
        if (!Array.isArray(q) || q.length !== d || !q.every(Number.isFinite)) return `export {"query": [${d} numbers]} to give layer ${st.layer} your own query`;
        if (st.plain) setMode(false);
        // re-aim the plane at the new query: u1 along it
        const qn = Math.sqrt(q.reduce((s, x) => s + x * x, 0));
        st.q = null; basis();
        if (qn > 1e-9) {
          const u1 = Float64Array.from(q, (x) => x / qn), mm = S.models.full, info = AR.run(mm, pk.ids, null, 1, { keep: true }).info;
          const src = AR.sourcesOf(mm, info, st.layer - 1), g = mm.w[`res.${st.layer - 1}.g`], t = pk.pos;
          const keys = src.v.map((V) => { const o = t * d; let ms = 0; for (let e = 0; e < d; e++) ms += V[o + e] * V[o + e]; const ri = 1 / Math.sqrt(ms / d + 1e-6); return Float64Array.from({ length: d }, (_, e) => g[e] * V[o + e] * ri); });
          let u2 = st.base.u2.slice(); const p = dot(u2, u1); for (let e = 0; e < d; e++) u2[e] -= p * u1[e]; const n2 = Math.sqrt(dot(u2, u2)) || 1; u2 = u2.map((x) => x / n2);
          st.base = { u1, u2, wn: st.base.wn };
          st.keys = keys.map((kk) => [dot(kk, u1), dot(kk, u2)]); st.q = [qn, 0];
          range = Math.max(...st.keys.map(([x, y]) => Math.hypot(x, y)), qn, 1) * 1.15;
          st.base.wn = NaN; // the learned query isn't in this plane any more
        } else st.q = [0, 0];
        compute(false); return `layer ${st.layer} now uses your query ↑`;
      },
    };
    onReady(() => { pk = picker(el.pick, INIT, () => compute(true)); pk.load(true); });
    relayouts.push(() => st.info && draw());
  })();

  // ================= Demo 4: training, recorded and live =================
  (function train() {
    const cv = $('#train-cv');
    if (!cv) return;
    const el = { go: $('#train-go'), stop: $('#train-stop'), reset: $('#train-reset'), vars: $('#train-vars'), len: $('#train-len'), zoom: $('#train-zoom'), stats: $('#train-stats'), status: $('#train-status'), seeds: $('#train-seeds'), pydot: $('#train-pydot') };
    const smooth = (a, k = 50) => { const out = new Array(a.length); let s = 0; for (let i = 0; i < a.length; i++) { s += a[i]; if (i >= k) s -= a[i - k]; out[i] = s / Math.min(i + 1, k); } return out; };
    let live = null, worker = null, liveKey = 'full', liveSteps = 200, zoom = false, hover = null, pyPts = null, sm = {};
    const STYLE = { plain: { c: FG, dash: null }, full: { c: RED, dash: null }, block: { c: RED, dash: [6, 4] } };
    function chips() {
      el.vars.innerHTML = '<span class="lbl">train</span>';
      for (const k of KEYS) { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip' + (k === liveKey ? ' on' : ''); b.textContent = NAMES[k]; b.disabled = !!worker; b.onclick = () => { liveKey = k; chips(); }; el.vars.appendChild(b); }
      el.len.innerHTML = '<span class="lbl">for</span>';
      for (const n of [200, S.R.meta.steps]) { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip' + (n === liveSteps ? ' on' : ''); b.textContent = n0(n) + ' steps'; b.disabled = !!worker; b.onclick = () => { liveSteps = n; chips(); }; el.len.appendChild(b); }
    }
    function draw() {
      const w = widthOf(cv), h = w < 520 ? 230 : 280, ctx = setupW(cv, w, h);
      ctx.clearRect(0, 0, w, h);
      if (!S.ready) { ctx.fillStyle = MUTED; ctx.font = '13px JetBrains Mono, monospace'; ctx.textAlign = 'center'; ctx.fillText('loading the recorded runs…', w / 2, h / 2); return; }
      const N = S.R.meta.steps, x0 = zoom ? N / 2 : 0;
      for (const k of KEYS) sm[k] = sm[k] || smooth(S.R.runs[k].loss);
      let lo = Infinity, hi = -Infinity;
      for (const k of KEYS) { const a = sm[k]; for (let i = Math.max(0, x0 + 20); i < N; i++) { lo = Math.min(lo, a[i]); hi = Math.max(hi, a[i]); } }
      for (const k of KEYS) for (const [s, v] of S.R.runs[k].val) if (s >= x0 && s > 0) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
      if (!zoom) { hi = Math.log(38) + 0.05; lo = Math.floor(lo * 10) / 10 - 0.05; } else { const pad = (hi - lo) * 0.08; lo -= pad; hi += pad; }
      const Lp = 44, R = 10, Tp = 10, B = 24;
      const X = (s) => Lp + ((s - x0) / (N - x0)) * (w - Lp - R), Y = (v) => Tp + (1 - (v - lo) / (hi - lo)) * (h - Tp - B);
      ctx.font = '11px JetBrains Mono, monospace'; ctx.strokeStyle = LINE; ctx.fillStyle = MUTED; ctx.lineWidth = 1;
      const span = hi - lo, st = span > 1.5 ? 0.5 : span > 0.6 ? 0.2 : span > 0.25 ? 0.05 : 0.02;
      ctx.textAlign = 'right';
      for (let v = Math.ceil(lo / st) * st; v <= hi; v += st) { ctx.beginPath(); ctx.moveTo(Lp, Y(v)); ctx.lineTo(w - R, Y(v)); ctx.stroke(); ctx.fillText(v.toFixed(st < 0.05 ? 2 : st < 0.5 ? 2 : 1), Lp - 5, Y(v) + 3.5); }
      ctx.textAlign = 'center';
      for (let s = x0; s <= N; s += zoom ? 250 : 500) ctx.fillText(n0(s), Math.min(X(s), w - 18), h - B + 15);
      ctx.save(); ctx.beginPath(); ctx.rect(Lp, Tp, w - Lp - R, h - Tp - B); ctx.clip();
      const line = (a, from, style, lw) => { ctx.strokeStyle = style.c; ctx.lineWidth = lw; ctx.setLineDash(style.dash || []); ctx.beginPath(); let first = true; for (let i = Math.max(0, from); i < a.length; i++) { const px = X(i + 1), py = Y(a[i]); first ? ctx.moveTo(px, py) : ctx.lineTo(px, py); first = false; } ctx.stroke(); ctx.setLineDash([]); };
      for (const k of KEYS) line(sm[k], x0, STYLE[k], k === 'plain' ? 1.8 : 2);
      // held-out (validation) loss of every seed: rings for seed 1, small dots for the others
      for (const k of KEYS) for (const [seed, vals] of Object.entries(S.R.seeds[k])) for (const [s, v] of vals) {
        if (s < x0 || s === 0) continue;
        ctx.fillStyle = ctx.strokeStyle = STYLE[k].c; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(X(s), Y(v), +seed === S.R.runs[k].seed ? 3.4 : 1.8, 0, 7); +seed === S.R.runs[k].seed ? ctx.stroke() : ctx.fill();
      }
      if (live && live.loss.length) { const a = smooth(live.loss); line(a, x0, { c: fgA(0.9), dash: [2, 3] }, 3); ctx.fillStyle = FG; ctx.beginPath(); ctx.arc(X(a.length), Y(a[a.length - 1]), 4, 0, 7); ctx.fill(); }
      if (pyPts) for (const [s, v] of pyPts) { if (s < x0) continue; ctx.strokeStyle = FG; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(X(s), Y(v), 5.5, 0, 7); ctx.stroke(); }
      if (hover != null) { ctx.strokeStyle = fgA(0.35); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(X(hover), Tp); ctx.lineTo(X(hover), h - B); ctx.stroke(); }
      ctx.restore();
      cv._geo = { Lp, R, x0, N, w };
    }
    const valAt = (k, s) => { const v = S.R.runs[k].val; let b = v[0]; for (const p of v) if (Math.abs(p[0] - s) < Math.abs(b[0] - s)) b = p; return b; };
    function stats() {
      if (!S.ready) return;
      const N = S.R.meta.steps, at = hover ?? N;
      el.stats.innerHTML = `<span>step <b>${n0(at)}</b></span>` + KEYS.map((k) => `<span>${NAMES[k]} <b>${sm[k][Math.max(0, at - 1)].toFixed(3)}</b> <span class="small">(held-out ${valAt(k, at)[1].toFixed(3)} at ${n0(valAt(k, at)[0])})</span></span>`).join('');
    }
    function seedsTable() {
      const seeds = S.R.meta.seeds, fin = (k, s) => S.R.seeds[k][s].at(-1)[1], ks = S.R.seeds.avg ? KEYS.concat('avg') : KEYS;
      const head = (k) => (k === 'avg' ? 'AttnRes, queries kept at 0' : NAMES[k]);
      let html = '<table class="seeds"><tr><th>seed</th>' + ks.map((k) => `<th>${head(k)}</th>`).join('') + '<th>AttnRes − plain</th><th>Block − plain</th></tr>';
      for (const s of seeds) html += `<tr><td>${s}</td>` + ks.map((k) => `<td>${fin(k, s).toFixed(3)}</td>`).join('') + `<td>${fmt(fin('full', s) - fin('plain', s), 3)}</td><td>${fmt(fin('block', s) - fin('plain', s), 3)}</td></tr>`;
      const mean = (k) => seeds.reduce((a, s) => a + fin(k, s), 0) / seeds.length;
      html += '<tr class="mean"><td>mean</td>' + ks.map((k) => `<td>${mean(k).toFixed(3)}</td>`).join('') + `<td>${fmt(mean('full') - mean('plain'), 3)}</td><td>${fmt(mean('block') - mean('plain'), 3)}</td></tr></table>`;
      el.seeds.innerHTML = html;
    }
    function status() {
      el.stop.disabled = !worker; el.go.disabled = !!worker; el.reset.disabled = !live && !pyPts;
      if (!S.ready) { el.status.textContent = 'Loading the recorded runs…'; return; }
      if (!live) { el.status.textContent = `Recorded with this page's own model.js, in Node: ${n0(S.R.meta.steps)} steps of 32 names for each model and seed.`; return; }
      const rec = S.R.runs[live.key].loss, n = live.loss.length, secs = ((live.ms || performance.now() - live.t0) / 1000).toFixed(1);
      if (live.failed) { el.status.textContent = `Training stopped with an error: ${live.failed}.`; return; }
      let same = 0; while (same < n && live.loss[same] === rec[same]) same++;
      const agree = same === n ? `all ${n0(n)} losses${live.done ? '' : ' so far'} match the recorded ${NAMES[live.key]} run exactly` : `the first ${n0(same)} losses match the recording, then your browser's math drifts slightly from Node's`;
      el.status.textContent = !live.done ? `Training ${NAMES[live.key]} in your browser… step ${n0(n)} of ${n0(live.steps)} · ${secs} s · ${agree}.`
        : `${live.stopped ? 'Stopped' : 'Done'}: ${NAMES[live.key]}, ${n0(n)} steps in ${secs} s (${(live.ms / n).toFixed(0)} ms a step) · ${agree}.` + (live.val.length > 1 ? ` Held-out loss ${live.val.at(-1)[1].toFixed(3)} at step ${n0(live.val.at(-1)[0])}.` : '');
    }
    function start() {
      if (worker) return;
      try { worker = new Worker('worker.js'); } catch (e) { el.status.textContent = `This browser can't start a background thread here (${e.message}), so it can't train live. The recorded runs stay.`; return; }
      const r = S.R.runs[liveKey];
      live = { key: liveKey, steps: liveSteps, loss: [], val: [], done: false, t0: performance.now() };
      pyPts = null; el.pydot.hidden = true; chips(); draw(); status();
      worker.onmessage = (e) => {
        const m = e.data;
        if (m.type === 'steps') live.loss.push(...m.loss);
        else if (m.type === 'val') live.val.push([m.step, m.loss]);
        else if (m.type === 'done') { live.done = true; live.ms = m.ms; live.stopped = m.stopped; worker.terminate(); worker = null; chips(); }
        draw(); stats(); status();
      };
      worker.onerror = (e) => { live.done = true; live.failed = e.message || 'unknown error'; worker.terminate(); worker = null; chips(); status(); };
      worker.postMessage({ type: 'start', cfg: { seed: r.seed, res: r.res, S: r.S, steps: S.R.meta.steps, stopAt: liveSteps } });
    }
    el.go.onclick = start;
    el.stop.onclick = () => { if (worker) worker.postMessage({ type: 'stop' }); };
    el.reset.onclick = () => { if (worker) { worker.terminate(); worker = null; } live = null; pyPts = null; el.pydot.hidden = true; hover = null; zoom = false; el.zoom.classList.remove('on'); chips(); draw(); stats(); status(); };
    el.zoom.onclick = () => { zoom = !zoom; el.zoom.classList.toggle('on', zoom); draw(); };
    const pick = (e) => { const g = cv._geo; if (!g) return; const [px] = evtPos(cv, e); hover = Math.max(1, Math.min(g.N, Math.round(g.x0 + ((px - g.Lp) / (g.w - g.Lp - g.R)) * (g.N - g.x0)))); draw(); stats(); };
    cv.addEventListener('pointermove', pick); cv.addEventListener('pointerdown', pick);
    cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { hover = null; draw(); stats(); } });
    cv.addEventListener('keydown', (e) => { const dj = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!dj || !S.ready) return; e.preventDefault(); hover = Math.max(1, Math.min(S.R.meta.steps, (hover ?? S.R.meta.steps) + dj * 50)); draw(); stats(); });
    const mat = matUpdater('train', () => {
      const rows = [];
      for (let s = 0; s <= S.R.meta.steps; s += 200) rows.push([s, ...KEYS.map((k) => valAt(k, s)[1])]);
      return mt('held-out loss (all 999 names), seed ' + S.R.runs.plain.seed, rows.map((r) => r.slice(1)), { rows: rows.map((r) => n0(r[0])), cols: KEYS.map((k) => NAMES[k]), d: 3 });
    });
    const math = mathUpdater('train', () => {
      const N = S.R.meta.steps, f = (k) => S.R.runs[k].val.at(-1)[1];
      tex($('#train-tex'), `\\text{step } ${N}:\\quad L_{\\text{plain}} = ${f('plain').toFixed(3)},\\quad L_{\\text{AttnRes}} = ${f('full').toFixed(3)},\\quad L_{\\text{Block}} = ${f('block').toFixed(3)}`);
    });
    PYHOOKS.train = {
      inject: () => ({ W_plain: pyW(S.models.plain), W_attnres: pyW(S.models.full), cfg: { d, L: AR.CFG.L, H: AR.CFG.H }, vocab: D.itos, names: TG.DATA.val.map((r) => r[1]), types: TG.DATA.val.map((r) => r[0]), js_val_loss: { plain: S.R.runs.plain.val.at(-1)[1], attnres: S.R.runs.full.val.at(-1)[1] } }),
      apply: (ex) => {
        const pts = ex && ex.points;
        if (!Array.isArray(pts) || !pts.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))) return 'export {"points": [[step, loss], ...]} to draw them as rings';
        pyPts = pts; el.pydot.hidden = false; draw(); status(); return `${pts.length} points drawn as rings ↑`;
      },
    };
    onReady(() => { chips(); draw(); stats(); status(); seedsTable(); mat(); math(); });
    relayouts.push(draw);
    draw();
  })();

  // a depth map: rows = the reader (layer 1..16, then out), columns = sources (emb, 1..16). cell(l, i) -> {v, span}
  // where span is how many columns a block source covers. Draws on a canvas and returns its geometry.
  function depthMap(cv, cell, opt = {}) {
    const n = L2 + 1, w = Math.min(widthOf(cv), 560), lab = 34, top = 18, cs = Math.floor((w - lab - 4) / n), h = top + cs * n + 22;
    const ctx = setupW(cv, lab + cs * n + 4, h);
    ctx.clearRect(0, 0, lab + cs * n + 4, h);
    ctx.font = `${cs < 22 ? 9 : 10}px JetBrains Mono, monospace`; ctx.textAlign = 'center'; ctx.fillStyle = MUTED;
    for (let i = 0; i < n; i++) ctx.fillText(i === 0 ? 'e' : String(i), lab + i * cs + cs / 2, top - 5);
    ctx.textAlign = 'right';
    for (let l = 1; l <= n; l++) {
      const y = top + (l - 1) * cs;
      ctx.fillStyle = opt.sel && opt.sel.l === l ? FG : MUTED; ctx.fillText(l === n ? 'out' : String(l), lab - 4, y + cs / 2 + 3);
      for (let i = 0; i < l; ) {
        const c = cell(l, i); if (!c) { i++; continue; }
        const x = lab + i * cs, ww = c.span * cs;
        ctx.fillStyle = c.v == null ? fgA(0.12) : redA(Math.min(1, 0.04 + c.v * 1.6));
        ctx.fillRect(x + 0.5, y + 0.5, ww - 1, cs - 1);
        if (c.span > 1) { ctx.strokeStyle = fgA(0.35); ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, ww - 1, cs - 1); }
        if (opt.pct && c.v != null && c.v >= 0.1 && cs >= 20) { ctx.fillStyle = c.v > 0.45 ? '#fff' : FG; ctx.textAlign = 'center'; ctx.fillText(Math.round(c.v * 100), x + ww / 2, y + cs / 2 + 3); ctx.textAlign = 'right'; }
        i += c.span;
      }
    }
    if (opt.sel) { const { l, i, span } = opt.sel; ctx.strokeStyle = FG; ctx.lineWidth = 2; ctx.strokeRect(lab + i * cs + 1, top + (l - 1) * cs + 1, span * cs - 2, cs - 2); }
    ctx.fillStyle = MUTED; ctx.textAlign = 'left'; ctx.fillText(opt.foot || 'rows: the layer that reads · columns: what it reads (e = embedding)', 2, h - 5);
    return { lab, top, cs, n };
  }
  function mapPick(cv, geo, e) {
    const [px, py] = evtPos(cv, e), i = Math.floor((px - geo.lab) / geo.cs), l = Math.floor((py - geo.top) / geo.cs) + 1;
    return l >= 1 && l <= geo.n && i >= 0 && i < l ? { l, i } : null;
  }

  // ================= Demo 5: what the layers learned to read =================
  (function weights() {
    const cv = $('#map-cv');
    if (!cv) return;
    const el = { models: $('#map-models'), out: $('#map-out'), reset: $('#map-reset') };
    let key = 'full', sel = null, geo = null;
    const alpha = () => S.R.runs[key].meas[S.R.meta.steps].alpha;
    // the source column of block-source j for reader l, and how many columns it spans
    function cellOf(l, i) {
      const A = alpha()[l - 1];
      if (key === 'full') return { v: A[i], span: 1, j: i };
      const groups = blockSources(l, S.cfg.block.S);
      for (let j = 0; j < groups.length; j++) if (groups[j][0] === i) return { v: A[j], span: groups[j].length, j };
      return null;
    }
    function render() {
      if (!S.ready) return;
      $$('button', el.models).forEach((b) => b.classList.toggle('on', b.dataset.k === key));
      const s = sel && cellOf(sel.l, sel.i);
      geo = depthMap(cv, cellOf, { pct: true, sel: s ? { l: sel.l, i: sel.i, span: s.span } : null });
      if (!sel || !s) {
        const A = alpha(), emb = A.slice(1, L2).map((a) => a[0]), out = A[L2];
        const prev = A.slice(1, L2).map((a, j) => (key === 'full' ? a[j + 1] : a[a.length - 1]));
        el.out.innerHTML = `${NAMES[key]}, after ${n0(S.R.meta.steps)} steps, averaged over every token of 200 held-out names<br>` +
          `weight on the embedding: from <b>${pct(Math.min(...emb))}</b> to <b>${pct(Math.max(...emb))}</b> across layers 2–16 · the output puts <b>${pct(out[0])}</b> on it<br>` +
          (key === 'full' ? `weight on the layer just before: from <b>${pct(Math.min(...prev))}</b> to <b>${pct(Math.max(...prev))}</b> across layers 2–16 (an even spread over layer l's l sources would give 1/l)` : `the current block's partial sum gets from <b>${pct(Math.min(...prev))}</b> to <b>${pct(Math.max(...prev))}</b>`);
        return;
      }
      el.out.innerHTML = `<b>${lname(sel.l)}</b>${sel.l <= L2 ? ` (${lkind(sel.l)})` : ''} puts <span class="red">${(s.v * 100).toFixed(1)}%</span> of its weight on ${srcLabel(key, sel.l, s.j)}` +
        ` <span class="small">(an even spread over its ${alpha()[sel.l - 1].length} sources would give ${(100 / alpha()[sel.l - 1].length).toFixed(1)}%)</span>`;
    }
    KEYS.slice(1).forEach((k) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.dataset.k = k; b.textContent = NAMES[k] + (k === 'block' ? ' (4 layers a block)' : ''); b.onclick = () => { key = k; sel = null; render(); mat(); }; el.models.appendChild(b); });
    const pick = (e) => { if (!geo) return; const p = mapPick(cv, geo, e); if (!p) return; const c = cellOf(p.l, p.i); if (!c) { for (let i = p.i; i >= 0; i--) { const c2 = cellOf(p.l, i); if (c2 && i + c2.span > p.i) { sel = { l: p.l, i }; break; } } } else sel = p; render(); };
    cv.addEventListener('pointermove', pick); cv.addEventListener('pointerdown', pick);
    cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { sel = null; render(); } });
    cv.addEventListener('keydown', (e) => {
      const mv = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key]; if (!mv) return; e.preventDefault();
      let l = sel ? sel.l : L2 + 1, i = sel ? sel.i : 0; l = Math.max(1, Math.min(L2 + 1, l + mv[0])); i = Math.max(0, Math.min(l - 1, i + mv[1]));
      while (i > 0 && !cellOf(l, i)) i--; sel = { l, i }; render();
    });
    el.reset.onclick = () => { key = 'full'; sel = null; render(); mat(); };
    const mat = matUpdater('map', () => {
      const A = alpha();
      return mt(`mean weights, ${NAMES[key]} (%)`, A.map((a) => a.map((v) => v * 100)), { rows: A.map((_, l) => (l === L2 ? 'out' : 'layer ' + (l + 1))), cols: Array.from({ length: Math.max(...A.map((a) => a.length)) }, (_, i) => (key === 'full' ? (i ? 'f' + i : 'emb') : 'src ' + i)), d: 1 });
    });
    PYHOOKS.map = {
      inject: () => ({ W: pyW(S.models.full), cfg: { d, L: AR.CFG.L, H: AR.CFG.H }, vocab: D.itos, names: TG.DATA.val.slice(0, 200).map((r) => r[1]), types: TG.DATA.val.slice(0, 200).map((r) => r[0]), js_alpha: S.R.runs.full.meas[S.R.meta.steps].alpha }),
    };
    onReady(() => { render(); mat(); });
    relayouts.push(() => S.ready && render());
  })();

  // ================= Demo 6: Block AttnRes, which sources each layer sees =================
  (function blocks() {
    const cv = $('#blk-cv');
    if (!cv) return;
    const el = { sizes: $('#blk-sizes'), out: $('#blk-out'), reset: $('#blk-reset') };
    let Sz = 4, sel = null, geo = null;
    const cellOf = (l, i) => {
      if (Sz === 1) return { v: null, span: 1, j: i };
      const groups = blockSources(l, Sz);
      for (let j = 0; j < groups.length; j++) if (groups[j][0] === i) return { v: null, span: groups[j].length, j, g: groups[j] };
      return null;
    };
    function render() {
      $$('button', el.sizes).forEach((b) => b.classList.toggle('on', +b.dataset.s === Sz));
      const s = sel && cellOf(sel.l, sel.i);
      geo = depthMap(cv, cellOf, { sel: s ? { l: sel.l, i: sel.i, span: s.span } : null, foot: 'a box = one stored source; a wide box = the sum of those layers' });
      const N = Math.ceil(L2 / Sz), maxSrc = Math.max(...Array.from({ length: L2 + 1 }, (_, l) => (Sz === 1 ? l + 1 : blockSources(l + 1, Sz).length)));
      el.out.innerHTML = `${Sz} layer${Sz > 1 ? 's' : ''} a block · <b>${N}</b> block${N > 1 ? 's' : ''} · a layer reads at most <b>${maxSrc}</b> sources; per token the model keeps at most <b>${N + 1}</b> vectors of ${d} numbers` +
        (Sz === 1 ? ' (this is full AttnRes)' : Sz === L2 ? ' (one block: the embedding plus one running sum, almost a plain residual)' : '') +
        (s ? `<br><b>${lname(sel.l)}</b> reads ${s.g ? (s.g[0] === 0 ? 'the embedding' : s.g.length === 1 ? `layer ${s.g[0]} on its own` : `layers ${s.g[0]}–${s.g.at(-1)} as one summed source`) : sname(sel.i)}` : '');
    }
    for (const s of [1, 2, 4, 8, 16]) { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.dataset.s = s; b.textContent = s === 1 ? '1 (full)' : String(s); b.onclick = () => { Sz = s; sel = null; render(); math(); }; el.sizes.appendChild(b); }
    const pick = (e) => { if (!geo) return; const p = mapPick(cv, geo, e); if (!p) return; for (let i = p.i; i >= 0; i--) { const c = cellOf(p.l, i); if (c && i + c.span > p.i) { sel = { l: p.l, i }; break; } } render(); };
    cv.addEventListener('pointermove', pick); cv.addEventListener('pointerdown', pick);
    cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { sel = null; render(); } });
    el.reset.onclick = () => { Sz = 4; sel = null; render(); math(); };
    const math = mathUpdater('blk', () => {
      const N = Math.ceil(L2 / Sz);
      tex($('#blk-tex'), `S = ${Sz},\\ N = ${L2}/${Sz} = ${N}:\\quad b_0 = h_1,\\quad b_n = \\textstyle\\sum_{j \\in B_n} f_j(h_j)\\quad (n = 1 \\dots ${N})`);
    });
    PYHOOKS.blk = {
      inject: () => ({ L: L2, S: Sz }),
      apply: (ex) => { const s = ex && ex.S; if (![1, 2, 4, 8, 16].includes(s)) return 'export {"S": 1, 2, 4, 8 or 16} to pick the block size'; Sz = s; sel = null; render(); math(); return `block size ${s} ↑`; },
    };
    render(); math();
    relayouts.push(render);
  })();

  // ================= Demo 7: several streams, mixed again and again (HC vs mHC) =================
  (function mix() {
    const cv = $('#mix-cv');
    if (!cv) return;
    const el = { spread: $('#mix-spread'), sv: $('#mix-sv'), redraw: $('#mix-redraw'), reset: $('#mix-reset'), out: $('#mix-out') };
    const n = 4, DEPTH = 60, SEED0 = 7;
    let seed = SEED0, res = null;
    // H̃ = small random numbers. HC-like: H = I + H̃ (unconstrained). mHC: Sinkhorn-Knopp on exp(H̃), 20 rounds.
    function sinkhorn(M, it = 20) {
      const A = M.map((r) => r.slice());
      for (let k = 0; k < it; k++) {
        for (const r of A) { const s = r.reduce((a, b) => a + b, 0); for (let j = 0; j < n; j++) r[j] /= s; }
        for (let j = 0; j < n; j++) { let s = 0; for (const r of A) s += r[j]; for (const r of A) r[j] /= s; }
      }
      return A;
    }
    const matmul = (A, B) => A.map((r) => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
    const gain = (P) => Math.max(...P.map((r) => Math.abs(r.reduce((s, v) => s + v, 0))), ...P[0].map((_, j) => Math.abs(P.reduce((s, r) => s + r[j], 0)))); // the mHC paper's Amax Gain Magnitude
    function compute() {
      const r = AR.rng(seed), g = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()), sp = +el.spread.value;
      let P1 = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => +(i === j))), P2 = P1.map((x) => x.slice());
      const g1 = [], g2 = [], noise = []; let lastH = null, lastM = null;
      for (let l = 0; l < DEPTH; l++) {
        const Ht = Array.from({ length: n }, () => Array.from({ length: n }, () => sp * g()));
        noise.push(Ht);
        const H = Ht.map((row, i) => row.map((v, j) => v + (i === j ? 1 : 0)));
        const M = sinkhorn(Ht.map((row, i) => row.map((v, j) => Math.exp(v + (i === j ? 1 : 0)))));
        P1 = matmul(H, P1); P2 = matmul(M, P2); g1.push(gain(P1)); g2.push(gain(P2)); lastH = H; lastM = M;
      }
      res = { g1, g2, lastH, lastM, noise };
      el.sv.textContent = sp.toFixed(2);
      draw(); readout(); mat();
    }
    function draw() {
      const w = widthOf(cv), h = w < 520 ? 200 : 240, ctx = setupW(cv, w, h);
      ctx.clearRect(0, 0, w, h);
      const Lp = 48, R = 10, Tp = 10, B = 24, all = res.g1.concat(res.g2).filter((v) => v > 0);
      const lmax = Math.max(1, Math.ceil(Math.log10(Math.max(...all)))), lmin = Math.min(-1, Math.floor(Math.log10(Math.min(...all))));
      const X = (l) => Lp + (l / DEPTH) * (w - Lp - R), Y = (v) => Tp + (1 - (Math.log10(Math.max(v, 1e-300)) - lmin) / (lmax - lmin)) * (h - Tp - B);
      ctx.font = '11px JetBrains Mono, monospace'; ctx.strokeStyle = LINE; ctx.fillStyle = MUTED; ctx.lineWidth = 1; ctx.textAlign = 'right';
      const stepE = Math.max(1, Math.ceil((lmax - lmin) / 6));
      for (let e = lmin; e <= lmax; e += stepE) { ctx.beginPath(); ctx.moveTo(Lp, Y(10 ** e)); ctx.lineTo(w - R, Y(10 ** e)); ctx.stroke(); ctx.fillText(e >= 0 && e <= 4 ? String(10 ** e) : `1e${e}`, Lp - 5, Y(10 ** e) + 3.5); }
      ctx.textAlign = 'center'; for (let l = 0; l <= DEPTH; l += 10) ctx.fillText(String(l), X(l), h - B + 15);
      ctx.setLineDash([5, 4]); ctx.strokeStyle = MUTED; ctx.beginPath(); ctx.moveTo(Lp, Y(1)); ctx.lineTo(w - R, Y(1)); ctx.stroke(); ctx.setLineDash([]);
      const line = (a, c) => { ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.beginPath(); a.forEach((v, l) => (l ? ctx.lineTo(X(l + 1), Y(v)) : ctx.moveTo(X(l + 1), Y(v)))); ctx.stroke(); };
      line(res.g1, FG); line(res.g2, RED);
    }
    function readout() {
      el.out.innerHTML = `after ${DEPTH} mixings: unconstrained (HC-style) gain <b>${res.g1.at(-1) >= 1e4 || res.g1.at(-1) < 1e-3 ? res.g1.at(-1).toExponential(1) : res.g1.at(-1).toFixed(2)}</b> · doubly stochastic (mHC-style) gain <span class="red">${res.g2.at(-1).toFixed(3)}</span>` +
        `<br><span class="small">largest along the way: ${Math.max(...res.g1).toExponential(1)} vs ${Math.max(...res.g2).toFixed(3)}</span>`;
    }
    el.spread.addEventListener('input', compute);
    el.redraw.onclick = () => { seed = 1 + ((Math.random() * 1e6) | 0); compute(); };
    el.reset.onclick = () => { seed = SEED0; el.spread.value = 0.2; compute(); };
    const mat = matUpdater('mix', () => mt('the last mixing matrix, unconstrained', res.lastH, { d: 2 }) + mt('the last mixing matrix, after Sinkhorn-Knopp (rows and columns sum to 1)', res.lastM, { d: 3 }));
    PYHOOKS.mix = {
      inject: () => ({ n, depth: DEPTH, noise: res.noise, js_gain_hc: res.g1.at(-1), js_gain_mhc: res.g2.at(-1) }),
    };
    compute();
    relayouts.push(draw);
  })();

  loadRecorded().catch((e) => { $$('.demo .loadmsg').forEach((el) => (el.textContent = 'Could not load the recorded runs (' + e.message + '). Reload the page to try again.')); });
})();
