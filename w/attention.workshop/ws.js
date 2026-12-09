// attention.workshop extras on top of the shared engine (loaded after engine.js and docs.js, before app.js):
// its own storage prefix, the frog helpers in every Python run, three picture types (attention maps, names, reading),
// and its reference entries. Nothing here changes the shared files.
(() => {
  // ---- progress under atws: (the other workshops use nnws:)
  Store.key = (ch, k) => `atws:${ch}:${k}`;

  // ---- the frog helpers (FROG_PY in challenges.js) run before the earlier steps' code in every run
  const STUB = 'exec(compile(' + JSON.stringify(FROG_PY) + ', "<frog helpers>", "exec"), globals())';
  const run0 = Py.run, snip0 = Py.snippet;
  Py.run = o => run0({ ...o, prior: [[0, STUB], ...o.prior] });
  Py.snippet = o => snip0({ ...o, prior: [[0, STUB], ...o.prior] });

  // ---- probe tables: -inf arrives as the string "-inf" (see _items in FROG_PY)
  const fmt0 = fmtNum, shade0 = shade;
  fmtNum = v => (v === '-inf' ? '−∞' : v === 'inf' ? '∞' : fmt0(v));
  shade = (v, m) => (typeof v === 'string' ? '' : shade0(v, m));

  // ---- pictures
  const RED = [204, 42, 65], TEAL = [86, 124, 119];
  const nfmt = v => (Math.abs(v) >= 9.95 ? v.toFixed(0) : Math.abs(v) >= 0.995 ? v.toFixed(1) : v.toFixed(2).replace(/^(-?)0\./, '$1.'));
  // a table as a heatmap: row = the token asking, column = the token looked at; null (−∞) cells are hatched
  Viz.attn = p => {
    const vals = p.values, R = vals.length, C = vals[0].length;
    const fin = vals.flat().filter(v => v !== null && isFinite(v));
    const m = p.vmax || Math.max(1e-12, ...fin.map(Math.abs));
    const nums = p.nums !== undefined ? p.nums : C <= 7;
    const box = document.createElement('div');
    box.className = 'atmap' + (p.small ? ' small' : '') + (nums ? ' nums' : '') + (C > 24 ? ' dense' : '');
    const showCols = p.cols.some(c => c !== '');
    let h = `<div class="atgrid" style="grid-template-columns:auto repeat(${C}, minmax(0, 1fr))">`;
    if (showCols) h += '<span></span>' + p.cols.map(c => `<span class="atc">${esc(c)}</span>`).join('');
    vals.forEach((row, i) => {
      h += `<span class="atr">${esc(p.rows[i])}</span>`;
      row.forEach((v, j) => {
        const tip = `${p.rows[i]} → ${p.cols[j] || j}: `;
        if (v === null || !isFinite(v)) { h += `<span class="atx masked" title="${esc(tip)}−∞ (hidden)"></span>`; return; }
        const t = Math.max(-1, Math.min(1, v / m)), a = Math.abs(t) * (p.signed ? 0.75 : 0.9), c = t >= 0 ? RED : TEAL;
        const dark = a > 0.55;
        h += `<span class="atx${dark ? ' dark' : ''}" style="background:rgba(${c},${a.toFixed(3)})" title="${esc(tip)}${v}">${nums ? nfmt(v) : ''}</span>`;
      });
    });
    box.innerHTML = h + '</div>';
    return [box, ''];
  };
  // names from two models, side by side; letters that differ are marked
  Viz.frogs = p => {
    const box = document.createElement('div'); box.className = 'atfrogs';
    const star = k => (k ? ' <span class="known" title="a real name from the training data">★</span>' : '');
    const diff = (a, b) => { // the shared beginning plain, the rest (where the two models part ways) marked
      let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
      return esc(b.slice(0, i)) + (i < b.length ? `<mark>${esc(b.slice(i))}</mark>` : '');
    };
    box.innerHTML = `<table><tr><th>${esc(p.heads[0])}</th><th>${esc(p.heads[1])}</th><th></th></tr>` + p.rows.map(([a, b, ka, kb]) =>
      `<tr><td>🐸 ${esc(a)}${star(ka)}</td><td>🐸 ${a === b ? esc(b) : diff(a, b)}${star(kb)}</td><td>${a === b ? '<b class="ok">✓</b>' : '<b class="no">≠</b>'}</td></tr>`).join('') + '</table>';
    return [box, ''];
  };
  // the true next letter at every position, shaded by the probability the model gave it
  Viz.reading = p => {
    const box = document.createElement('div'); box.className = 'atread';
    box.innerHTML = p.strips.map(s => `<div class="rs"><div class="rsh"><span>${esc(s.name)}</span><b>${Math.round(100 * s.acc)}% right</b></div><div class="rsl">` +
      p.text.map((c, i) => {
        const pr = s.p[i] === null ? 0 : s.p[i], g = s.guess[i];
        return `<span class="rl${pr > 0.5 ? ' dark' : ''}" style="background:rgba(${RED},${(pr * 0.9).toFixed(3)})" title="${esc(c === '.' ? 'end of name' : c)}: ${(100 * pr).toFixed(1)}%${g !== c ? `, it guessed ${esc(g)}` : ''}">${esc(c)}<small>${g !== c ? esc(g) : ''}</small></span>`;
      }).join('') + '</div></div>').join('');
    return [box, ''];
  };

  // ---- reference: NumPy entries this workshop needs, the given frog helpers, the functions you write
  Object.assign(DOCS, {
    'np.tril': { kind: 'numpy', name: 'np.tril / np.triu', sig: 'np.tril(A)    np.triu(A, 1)', url: NP + 'numpy.tril.html',
      desc: '<code>np.tril</code> keeps the lower triangle, diagonal included, and zeroes the rest; <code>np.triu</code> keeps the upper one. On a table of True values, <code>np.tril</code> marks every j ≤ i: the past and the token itself.',
      ex: DR`print(np.tril(np.ones((4, 4), dtype=bool)))
print(np.triu(np.arange(1, 10).reshape(3, 3), 1))` },
    'np.where': { kind: 'numpy', name: 'np.where', sig: 'np.where(cond, a, b)', url: NP + 'numpy.where.html',
      desc: 'A new array that takes <code>a</code> where <code>cond</code> is True and <code>b</code> elsewhere, entry by entry. The original arrays don\'t change.',
      ex: DR`s = np.array([[1.0, 2.0], [3.0, 4.0]])
keep = np.array([[True, False], [True, True]])
print(np.where(keep, s, -np.inf))` },
    'inf': { kind: 'numpy', name: 'np.inf (∞)', sig: '-np.inf    np.exp(-np.inf)', url: 'https://numpy.org/doc/stable/reference/constants.html',
      desc: 'Infinity as a float. <code>np.exp(-np.inf)</code> is exactly 0, which is how a hidden score gets a weight of 0. But <code>np.exp(1000)</code> overflows to <code>inf</code>, and <code>inf / inf</code> is <code>nan</code>.',
      ex: DR`print(np.exp(-np.inf), np.exp(np.array([1000.0])), np.array([np.inf]) / np.inf)` },
    'keepdims': { kind: 'numpy', name: 'max / sum along an axis', sig: 'np.max(z, axis=-1, keepdims=True)', url: NP + 'numpy.amax.html',
      desc: '<code>axis=-1</code> works along the last axis: one result per row. <code>keepdims=True</code> keeps that axis with size 1, so a <code>(4, 6)</code> table gives <code>(4, 1)</code>, which lines up with the table for <code>z - m</code> or <code>e / total</code>.',
      ex: DR`z = np.array([[1.0, 5.0, 2.0], [7.0, 0.0, 3.0]])
print(np.max(z, axis=-1), np.max(z, axis=-1, keepdims=True).shape)
print(z - np.max(z, axis=-1, keepdims=True))` },
    'np.split': { kind: 'numpy', name: 'np.split / column slices', sig: 'np.split(A, 3, axis=1)    A[:, 2:4]', url: NP + 'numpy.split.html',
      desc: '<code>np.split(A, 3, axis=1)</code> cuts a table into 3 equal blocks of columns. <code>A[:, a:b]</code> takes columns a to b − 1; <code>slice(a, b)</code> stores that range in a variable.',
      ex: DR`A = np.arange(12).reshape(2, 6)
q, k, v = np.split(A, 3, axis=1)
print(q, k, v, sep="\n")
cols = slice(2, 4)
print(A[:, cols])` },
    'np.concatenate': { kind: 'numpy', name: 'np.concatenate', sig: 'np.concatenate([A, B], axis=1)', url: NP + 'numpy.concatenate.html',
      desc: 'Joins arrays along an axis. With <code>axis=1</code>, tables with the same number of rows go side by side: that\'s how the heads are merged.',
      ex: DR`A, B = np.ones((2, 2)), np.zeros((2, 3))
print(np.concatenate([A, B], axis=1))` },
    'frog_weights': { kind: 'given', name: 'frog_weights', sig: 'frog_weights()', returns: 'dict: tensor name → array',
      desc: 'The pretrained frog-namer from <a href="../tiny.gpt/">Train a tiny GPT</a> (64 numbers per token, 2 layers, 4 heads, 38 tokens), by GPT-2 tensor name. Attention in layer l + 1 (code counts from 0) uses <code>h.l.attn.c_attn</code> (W_qkv, 64 × 192) and <code>h.l.attn.c_proj</code> (W_O, 64 × 64).',
      ex: DR`W = frog_weights()
for name in ["wte.weight", "h.0.attn.c_attn.weight", "h.0.attn.c_attn.bias", "h.0.attn.c_proj.weight"]:
    print(name, W[name].shape)` },
    'frog_input': { kind: 'given', name: 'frog_input', sig: 'frog_input(name, layer=0)', returns: '(h: (n, 64), labels)',
      desc: 'What attention reads (layer=0 is layer 1, layer=1 is layer 2) for "🐸 + name": one row per token, after layer norm. The labels show a space as ␣.',
      ex: DR`h, labels = frog_input("tree frog", 0)
print(h.shape, labels)` },
    'frog_qkv': { kind: 'given', name: 'frog_qkv / frog_head', sig: 'frog_qkv(name, layer=0, head=2)    frog_head(layer, head)', returns: '(q, k, v, labels) / (Wq, bq, Wk, bk, Wv, bv)',
      desc: 'One head of the frog-namer: its queries, keys and values for a name (16 numbers each), or its slices of <code>c_attn</code>. Layers and heads count from 0: <code>head=2</code> is head 3, the 🐸 head of layer 1.',
      ex: DR`q, k, v, labels = frog_qkv("frog", 0, 2)
print(q.shape, k.shape, v.shape, labels)
show("q . k / 4", q @ k.T / 4, rows=labels, cols=labels)` },
    'frog_forward': { kind: 'given', name: 'frog_forward', sig: 'frog_forward(ids, attn=None)', returns: 'logits (n, 38)',
      desc: 'The whole frog-namer on token ids (<code>frog_ids(name)</code>). <code>attn(h, layer)</code> is its attention sublayer; without it, the original. Row i scores every token as the one after token i.',
      ex: DR`ids = frog_ids("tree fro")
z = frog_forward(ids)[-1]
print("after 'tree fro' it expects:", frog_vocab()[int(np.argmax(z))])` },
    'frog_names': { kind: 'given', name: 'frog_names', sig: 'frog_names(attn=None, n=8, seed=0, emoji="🐸", temp=0.8)', returns: 'list of names',
      desc: 'Names written by the model with attention <code>attn</code>, one letter at a time. Name i uses its own seeded dice, so two models get the same rolls. Try another emoji: 🐕 🐦 🐟 🐍 🌳 🌸 🌾.',
      ex: DR`print(frog_names(n=4))
print(frog_names(n=4, emoji="🌳"))` },
    'frog_read': { kind: 'given', name: 'frog_read / frog_score', sig: 'frog_read(name, attn=None)    frog_score(attn=None, n=30)', returns: '(next letters, probs, guesses) / (share right, loss)',
      desc: 'Read a real name all at once, the way training does: the probability the model gave each true next letter, and its own top guess. <code>frog_score</code> does it over n real frog names the model never trained on.',
      ex: DR`letters, p, guess = frog_read("banded tree frog")
print(" ".join("%s %.2f" % (c, x) for c, x in zip(letters, p)))
print(frog_score(n=10))` },
  });
  API.attn = {
    1: [{ name: 'scores', sig: 'scores(q, k)', returns: '(n, m)', desc: 'Every query against every key: <code>q @ k.T / sqrt(d_k)</code>.', ex: DR`print(scores(np.array([[1.0, 0.0]]), np.array([[2.0, 0.0], [0.0, 2.0], [-2.0, 0.0]])))` }],
    2: [{ name: 'softmax', sig: 'softmax(z)', returns: 'same shape, each row adds up to 1', desc: 'Softmax along the last axis, safe for huge scores and −∞.', ex: DR`print(softmax(np.array([1000.0, 1001.0, -np.inf])))` }],
    3: [{ name: 'causal_mask', sig: 'causal_mask(s)', returns: '(n, n)', desc: 'A copy of the scores with −∞ above the diagonal.', ex: DR`print(causal_mask(np.ones((3, 3))))` }],
    4: [{ name: 'attention', sig: 'attention(q, k, v, causal=True)', returns: '(n, d_v)', desc: 'Scores, mask, softmax, then the weighted sum of the values.', ex: DR`q = k = np.eye(3)
print(attention(q, k, np.arange(3.0)[:, None]))` }],
    5: [{ name: 'one_head', sig: 'one_head(X, Wq, Wk, Wv, causal=True)', returns: '(n, d_v)', desc: 'One head: q, k, v from X with three matrices, then attention.', ex: DR`X = np.eye(3)
print(one_head(X, np.eye(3), np.eye(3), np.arange(9.0).reshape(3, 3)))` }],
    6: [{ name: 'multi_head', sig: 'multi_head(X, W_qkv, b_qkv, W_O, b_O, H, causal=True)', returns: '(n, d)', desc: 'Project, split into H heads, attend, merge, mix with W_O.', ex: DR`W = frog_weights()
h, labels = frog_input("frog", 0)
y = multi_head(h, W["h.0.attn.c_attn.weight"], W["h.0.attn.c_attn.bias"], W["h.0.attn.c_proj.weight"], W["h.0.attn.c_proj.bias"], 4)
print(y.shape)` }],
    7: [{ name: 'frog_attention', sig: 'frog_attention(h, layer, causal=True)', returns: '(n, 64)', desc: 'The frog-namer\'s attention (layer=0 is layer 1, layer=1 is layer 2), from your <code>multi_head</code>.', ex: DR`print(frog_names(frog_attention, n=3))
print(frog_names(lambda h, l: frog_attention(h, l, False), n=3))` }],
  };
  STEP_DOCS.attn = [
    ['matmul', '.T', 'np.sqrt', '.shape', 'frog_qkv'],
    ['np.exp', 'keepdims', 'inf', 'np.sum', 'np.array'],
    ['np.tril', 'np.where', 'inf', 'np.zeros'],
    ['matmul', '.shape', 'frog_qkv'],
    ['matmul', 'frog_input', 'frog_qkv'],
    ['np.split', 'np.concatenate', 'range', 'append', 'frog_weights', 'frog_input'],
    ['frog_weights', 'frog_forward', 'frog_names', 'frog_read', 'dict'],
  ];

  // ---- the playground: its own tabs (PG is defined by app.js, which runs after this file)
  document.addEventListener('DOMContentLoaded', () => {
    PG.key = 'atws:playground';
    PG.blank = n => ({ name: `scratch ${n}`, ctx: 'attn', code: `import numpy as np

# Anything goes: Python + NumPy, with your functions from the workshop ("with" above).
# show(name, value) draws a value as a matrix table.
q, k, v, labels = frog_qkv("tree frog", 0, 2)     # layer 1, head 3 of the frog-namer
a = softmax(causal_mask(scores(q, k)))
show("weights", a, rows=labels, cols=labels)
print(frog_names(frog_attention, n=3))
` });
    if (/^#\/playground/.test(location.hash)) route();
  });
})();
