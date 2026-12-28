// The "Build attention" workshop: scores, softmax, the causal mask, values, one head, many heads, then the learner's
// attention runs inside the pretrained frog-namer from ../tiny.gpt/. Companion to the article ../attention/.
// Loaded after /lib/ia/workshop/core.js (uses R, CHALLENGES, PROBES). ws.js (loaded later) adds the frog helpers
// below to every run, the attention-map renderers, the reference entries and the atws: storage prefix.
// Never use a backtick or "${" inside these strings.

const WS = {
  name: 'attention workshop',
  hook: '<p class="hook">Have you read that attention is "just softmax(QK<sup>T</sup>/√d<sub>k</sub>)V", nodded along, and still couldn\'t write it from a blank file? Let\'s fix that. You\'ll build it in Python, one small step at a time: the scores, a softmax that never overflows, the mask that stops a letter from peeking ahead, the mix of values, one head, then four. At the end, your code replaces the attention inside a real pretrained GPT, the frog-namer from <a href="../tiny.gpt/">Train a tiny GPT</a>. If it\'s right, the model keeps naming frogs. Then you take the mask away and watch what happens.</p>'
    + '<p class="small">Every step checks your code, explains what went wrong in plain words, and draws your own numbers. <a href="../attention/">The attention article</a> has the pictures and the intuition; this is where you build it. New to NumPy and <code>@</code>? Start with the <a href="../nn.workshop/">neural network workshop</a>.</p>',
};

// ---------------------------------------------------------------- given helpers (Python), added to every run by ws.js
const FROG_PY = R`
import base64 as _b64, json as _json
_FROG = {}

def frog_weights():
    """the pretrained frog-namer's weights (from ../tiny.gpt/), by GPT-2 tensor name, as float64 arrays"""
    if "W" not in _FROG:
        import js
        raw = _b64.b64decode(str(js.TG.PRETRAINED_B64))
        n = int.from_bytes(raw[:8], "little")
        head = _json.loads(raw[8:8 + n].decode("utf-8"))
        body = raw[8 + n:]
        W = {}
        for name, t in head.items():
            if name == "__metadata__":
                continue
            a, b = t["data_offsets"]
            W[name] = np.frombuffer(body[a:b], dtype="<f2").astype(np.float64).reshape(t["shape"])
        _FROG["W"] = W
        _FROG["vocab"] = _json.loads(head["__metadata__"]["vocab"])
    return _FROG["W"]

def frog_vocab():
    """the 38 tokens: "." (end), the 8 emoji, then space, ' - and a to z"""
    frog_weights()
    return _FROG["vocab"]

def frog_ids(name, emoji="🐸"):
    """token ids for a name: the emoji first, then one id per character"""
    voc = frog_vocab()
    stoi = {c: i for i, c in enumerate(voc)}
    for c in name:
        if c not in stoi or stoi[c] < 9:
            raise ValueError("the frog-namer doesn't know the character %r (it knows a-z, space, ' and -)" % c)
    return [stoi[emoji]] + [stoi[c] for c in name]

def frog_labels(ids):
    voc = frog_vocab()
    return ["␣" if voc[i] == " " else voc[i] for i in ids]

def _ln(x, w, b):
    mu, var = x.mean(-1, keepdims=True), x.var(-1, keepdims=True)
    return (x - mu) / np.sqrt(var + 1e-5) * w + b

def _gelu(x):
    return 0.5 * x * (1 + np.tanh(np.sqrt(2 / np.pi) * (x + 0.044715 * x ** 3)))

def _sm(z):
    z = np.asarray(z, float)
    m = np.max(z, axis=-1, keepdims=True)
    e = np.exp(z - np.where(np.isfinite(m), m, 0))
    return e / e.sum(axis=-1, keepdims=True)

def ref_weights(q, k, mask="causal"):
    """reference attention weights. mask: "causal", "none" or "flipped" (np.triu: only itself and the future)"""
    s = q @ k.T / np.sqrt(q.shape[-1])
    n, m = s.shape
    if mask == "causal":
        s = np.where(np.tril(np.ones((n, m), bool)), s, -np.inf)
    elif mask == "flipped":
        s = np.where(np.triu(np.ones((n, m), bool)), s, -np.inf)
    return _sm(s)

def ref_attention(q, k, v, causal=True):
    return ref_weights(q, k, "causal" if causal else "none") @ v

def ref_multi_head(X, W_qkv, b_qkv, W_O, b_O, H, causal=True, mask=None):
    mask = mask or ("causal" if causal else "none")
    q, k, v = np.split(X @ W_qkv + b_qkv, 3, axis=1)
    hs = X.shape[1] // H
    out = [ref_weights(q[:, i * hs:(i + 1) * hs], k[:, i * hs:(i + 1) * hs], mask) @ v[:, i * hs:(i + 1) * hs] for i in range(H)]
    return np.concatenate(out, axis=1) @ W_O + b_O

def ref_frog_attention(h, layer, causal=True, mask=None):
    W, p = frog_weights(), "h.%d.attn." % layer
    return ref_multi_head(h, W[p + "c_attn.weight"], W[p + "c_attn.bias"], W[p + "c_proj.weight"], W[p + "c_proj.bias"], 4, causal, mask)

def frog_forward(ids, attn=None, upto=None):
    """the whole frog-namer. attn(h, layer) is its attention sublayer (default: the original).
    Returns the logits (n, 38): row i scores every token as the one after token i.
    With upto=layer, returns h, what that layer's attention reads (after layer norm), instead."""
    W = frog_weights()
    attn = attn or ref_frog_attention
    x = W["wte.weight"][ids] + W["wpe.weight"][:len(ids)]
    for l in range(2):
        p = "h.%d." % l
        h = _ln(x, W[p + "ln_1.weight"], W[p + "ln_1.bias"])
        if upto == l:
            return h
        x = x + attn(h, l)
        h = _ln(x, W[p + "ln_2.weight"], W[p + "ln_2.bias"])
        x = x + _gelu(h @ W[p + "mlp.c_fc.weight"] + W[p + "mlp.c_fc.bias"]) @ W[p + "mlp.c_proj.weight"] + W[p + "mlp.c_proj.bias"]
    return _ln(x, W["ln_f.weight"], W["ln_f.bias"]) @ W["lm_head.weight"] + W["lm_head.bias"]

def frog_input(name, layer=0, emoji="🐸"):
    """what attention reads for this name in layer=0 (layer 1) or layer=1 (layer 2): h (n, 64), and the token labels"""
    ids = frog_ids(name, emoji)
    return frog_forward(ids, upto=layer), frog_labels(ids)

def frog_head(layer, head):
    """one head's columns of the layer's c_attn: (Wq, bq, Wk, bk, Wv, bv), each W (64, 16), each b (16,).
    layer and head count from 0, like the tensor names: frog_head(0, 2) is head 3 of layer 1."""
    W, p = frog_weights(), "h.%d.attn." % layer
    Wa, ba = W[p + "c_attn.weight"], W[p + "c_attn.bias"]
    out = []
    for part in range(3):
        c = slice(part * 64 + head * 16, part * 64 + (head + 1) * 16)
        out += [Wa[:, c], ba[c]]
    return tuple(out)

def frog_qkv(name, layer=0, head=2):
    """one head's queries, keys and values for a name, (n, 16) each, and the token labels"""
    h, labels = frog_input(name, layer)
    Wq, bq, Wk, bk, Wv, bv = frog_head(layer, head)
    return h @ Wq + bq, h @ Wk + bk, h @ Wv + bv, labels

def _next_probs(logits):
    z = np.array(logits, float)
    z[..., 1:9] = -np.inf        # the model never writes an emoji
    return _sm(z)

def frog_names(attn=None, n=8, seed=0, emoji="🐸", temp=0.8):
    """n names written by the model with attention attn(h, layer). Name i uses its own dice
    (np.random.default_rng([seed, i])), so two models get the same rolls. Every new letter re-reads the whole name."""
    voc, out = frog_vocab(), []
    for i in range(n):
        r = np.random.default_rng([seed, i])
        ids = frog_ids("", emoji)
        while len(ids) < 26:
            p = _next_probs(frog_forward(ids, attn)[-1] / temp)
            if not np.all(np.isfinite(p)):
                raise ValueError("the model's next-letter odds came out as nan: does your attention give nan somewhere?")
            j = min(int(np.searchsorted(np.cumsum(p), r.random(), side="right")), len(p) - 1)
            if j == 0:
                break
            ids.append(j)
        out.append("".join(voc[t] for t in ids[1:]))
    return out

def frog_val(n=40):
    """the first n real frog names the model never trained on (tiny.gpt's validation set)"""
    import js
    rows = _json.loads(js.JSON.stringify(js.TG.DATA.val))
    return [nm for t, nm in rows if t == 3][:n]

def frog_known():
    """every frog name in tiny.gpt's data (training and validation)"""
    import js
    d = js.TG.DATA
    rows = _json.loads(js.JSON.stringify(d.train)) + _json.loads(js.JSON.stringify(d.val))
    return set(nm for t, nm in rows if t == 3)

def frog_read(name, attn=None):
    """read a real name the way training does, all at once: for each position, the probability the model
    gave the true next letter, and its own top guess. Returns (true next tokens, probs, guesses)."""
    ids = frog_ids(name) + [0]
    p = _next_probs(frog_forward(ids[:-1], attn))
    voc = frog_vocab()
    lab = lambda t: "." if t == 0 else ("␣" if voc[t] == " " else voc[t])
    return [lab(t) for t in ids[1:]], p[np.arange(len(ids) - 1), ids[1:]], [lab(t) for t in p.argmax(-1)]

def frog_score(attn=None, n=30):
    """over n real frog names: the share of next letters the model guesses right, and its average loss"""
    right = total = 0
    loss = 0.0
    for nm in frog_val(n):
        ids = frog_ids(nm) + [0]
        p = _next_probs(frog_forward(ids[:-1], attn))
        tgt = np.array(ids[1:])
        right += int((p.argmax(-1) == tgt).sum())
        loss -= float(np.log(np.maximum(p[np.arange(len(tgt)), tgt], 1e-12)).sum())
        total += len(tgt)
    return right / total, loss / total

def attn_panel(title, M, rows, cols, signed=False, caption="", nums=None, vmax=None, small=False):
    """a picture of a table: row = the token asking, column = the token looked at (-inf shows as a hidden cell)"""
    d = {"type": "attn", "title": title, "values": np.asarray(M, float), "rows": list(rows), "cols": list(cols),
         "signed": signed, "caption": caption, "small": small}
    if nums is not None: d["nums"] = nums
    if vmax is not None: d["vmax"] = vmax
    return d

# the probe tables: show -inf as -inf (not nan)
def _cell(x):
    x = float(x)
    if x != x: return None
    if x == float("inf"): return "inf"
    if x == float("-inf"): return "-inf"
    return x

def _items(name, v, out, group, rows=None, cols=None):
    if len(out) >= 40: return
    if isinstance(v, str):
        out.append({"g": group, "name": name, "text": v}); return
    if _isnum(v):
        out.append({"g": group, "name": name, "scalar": float(v)}); return
    if v is None:
        out.append({"g": group, "name": name, "none": True}); return
    if isinstance(v, dict):
        if len(v) > 8:
            out.append({"g": group, "name": name, "text": "a dict of %d entries" % len(v)}); return
        for k, x in v.items(): _items('%s["%s"]' % (name, k), x, out, group)
        return
    if isinstance(v, (list, tuple)):
        if len(v) and all(_isnum(x) for x in v):
            v = np.array(v, float)
        elif len(v) and all(isinstance(x, str) for x in v):
            out.append({"g": group, "name": name, "text": " ".join(v)}); return
        else:
            for i, x in enumerate(v[:6]): _items("%s[%d]" % (name, i), x, out, group)
            if len(v) > 6: out.append({"g": group, "name": name, "more": len(v) - 6})
            return
    if isinstance(v, np.ndarray) and v.dtype.kind in "biuf":
        a = v.astype(float)
        if a.ndim == 0:
            out.append({"g": group, "name": name, "scalar": float(a)}); return
        if a.ndim > 2:
            out.append({"g": group, "name": name, "shape": list(a.shape), "toobig": True}); return
        fin = a[np.isfinite(a)]
        it = {"g": group, "name": name, "shape": list(a.shape), "absmax": float(np.max(np.abs(fin))) if fin.size else 0.0}
        if a.ndim == 1:
            c = _cut(a.shape[0], 10, 6); it["cols"] = c; it["data"] = [[_cell(a[j]) for j in c]]
        else:
            r, c = _cut(a.shape[0], 8, 5), _cut(a.shape[1], 8, 5)
            it["rows"] = r; it["cols"] = c
            it["data"] = [[_cell(a[i, j]) for j in c] for i in r]
        if rows: it["rlabels"] = [str(rows[i]) for i in it.get("rows", [0])] if a.ndim == 2 else None
        if cols: it["clabels"] = [str(cols[j]) for j in it["cols"]]
        out.append(it)
`;

// ---------------------------------------------------------------- the challenge
const ATTN = {
  id: 'attn', title: 'Build attention', level: 'intermediate', time: '45–60 min', icon: '🔦',
  tagline: 'Write attention from scratch in NumPy, then swap it into a real pretrained GPT and watch it keep naming frogs, or fall apart when the mask goes missing.',
  goal: R`Build the attention of a GPT, one function per step: the scores, a softmax that never overflows, the causal mask, the weighted sum of values, one head with its three matrices, and four heads at once. Then plug your code into the frog-namer from <a href="../tiny.gpt/">Train a tiny GPT</a>, a real model trained on thousands of names, and check that it still writes the very same frogs.`,
  build: ['<code>scores(q, k)</code>: every query against every key', '<code>softmax(z)</code> that survives a score of 1000 and a score of −∞', '<code>causal_mask(s)</code>: no peeking at later letters', '<code>attention(q, k, v)</code>: the weighted sum of values', '<code>one_head</code> and <code>multi_head</code>: W<sub>Q</sub>, W<sub>K</sub>, W<sub>V</sub>, split, merge, W<sub>O</sub>', '<code>frog_attention</code>: your code inside a pretrained GPT'],
  learn: ['why the dot product measures a match, and why we divide by √d<sub>k</sub>', 'why subtracting the max makes softmax safe and changes nothing', 'what the mask is for, and what a model does without it', 'how one big matrix becomes four heads and back', 'that attention in a real GPT is exactly these few lines'],
  prereq: 'Comfortable with NumPy arrays, shapes and <code>@</code>. It helps to have seen the attention explorer in <a href="../tiny.gpt/">Train a tiny GPT</a>, but each step explains what it needs.',
  steps: [
    // ------------------------------------------------------------------ 1
    {
      title: 'Who matches whom: dot-product scores',
      goal: R`Write <code>scores(q, k)</code>: compare every query with every key. Row <i>i</i>, column <i>j</i> says how well token <i>i</i>'s question matches token <i>j</i>'s label.`,
      explain: R`<p>Each token makes two short arrows with the same number of numbers, \(d_k\) (16 in the frog-namer): a <b>query</b> ("what am I looking for?") and a <b>key</b> ("what do I have?"). Their dot product, multiply the matching numbers and add them up, is big when the two arrows point the same way, near 0 when they're unrelated, and negative when they point apart.</p>
        <p>One matrix multiply does every pair at once. The queries are the rows of <code>q</code>, the keys the rows of <code>k</code>, so <code>k</code> has to be turned on its side first: <code>q @ k.T</code>. Then divide by \(\sqrt{d_k}\). With more numbers per arrow, dot products grow, and the softmax in step 2 would turn into a hard pick of one token. Dividing by \(\sqrt{d_k}\) keeps them at a size softmax handles well, whatever \(d_k\) is. (The frog-namer divides by \(\sqrt{16} = 4\).)</p>`,
      math: R`$$S = \frac{Q K^\top}{\sqrt{d_k}}, \qquad s_{ij} = \frac{q_i \cdot k_j}{\sqrt{d_k}} = \frac{1}{\sqrt{d_k}}\sum_{c=1}^{d_k} q_{ic}\, k_{jc}$$`,
      starter: R`import numpy as np

def scores(q, k):
    """q: (n, d_k) queries, k: (m, d_k) keys. Returns (n, m): row i, column j = q_i . k_j / sqrt(d_k)"""
    d_k = q.shape[-1]                  # numbers per query and key
    # TODO: every query against every key in one matrix multiply, then divide by sqrt(d_k)
    ...
`,
      hints: [R`Row <i>i</i> of <code>q</code> against row <i>j</i> of <code>k</code>: that's <code>q @ k.T</code>. The transpose turns the keys into columns.`, R`<code>return q @ k.T / np.sqrt(d_k)</code>`],
      solution: R`import numpy as np

def scores(q, k):
    d_k = q.shape[-1]
    return q @ k.T / np.sqrt(d_k)
`,
      tests: R`
_r = np.random.default_rng(1)
qt, kt = _r.normal(size=(3, 4)), _r.normal(size=(5, 4))
def _get(q, k):
    try:
        return need(scores(q, k), "scores"), ""
    except ValueError as e:
        if "matmul" in str(e) or "align" in str(e) or "shape" in str(e):
            return None, "q @ k failed: q is %s and k is %s, so the inner sizes don't line up. Did you forget to transpose k?" % (q.shape, k.shape)
        raise
def t():
    o, msg = _get(qt, kt)
    if o is None: return False, msg
    if np.shape(o) == (5, 3): return False, "expected shape (3, 5), got (5, 3): that's k @ q.T. The queries are the rows: q @ k.T"
    return np.shape(o) == (3, 5), "expected shape (3, 5), one row per query and one column per key, got %s" % (np.shape(o),)
T.check("3 queries, 5 keys: a (3, 5) table", t)
qs, ks = _r.normal(size=(4, 4)), _r.normal(size=(4, 4))
def t():
    o, msg = _get(qs, ks)
    if o is None: return False, msg
    want = qs @ ks.T / 2.0
    if np.shape(o) != (4, 4): return False, "expected shape (4, 4), got %s" % (np.shape(o),)
    if np.allclose(o, qs @ ks / 2.0) or np.allclose(o, qs @ ks): return False, "these are q @ k: with square arrays it runs, but it pairs q's rows with k's columns. Did you forget to transpose k?"
    if np.allclose(o, want.T): return False, "the table is flipped: row i should be query i, so q @ k.T, not k @ q.T"
    if np.allclose(o, qs @ ks.T): return False, "the numbers are exactly sqrt(d_k) = 2 times too big: divide by np.sqrt(d_k)"
    if np.allclose(o, qs @ ks.T / 4.0): return False, "the numbers are 2 times too small: you divided by d_k = 4, divide by its square root"
    return np.allclose(o, want), "got %s, want %s" % (np.round(o, 3).tolist()[0], np.round(want, 3).tolist()[0])
T.check("each entry is q_i . k_j / sqrt(d_k)", t)
def t():
    q1, k1 = np.array([[1.0, 0.0]]), np.array([[2.0, 0.0], [0.0, 2.0], [-2.0, 0.0]])
    o, msg = _get(q1, k1)
    if o is None: return False, msg
    o = np.ravel(o)
    return np.allclose(o, [2 / np.sqrt(2), 0, -2 / np.sqrt(2)]), "same way: %.2f, at right angles: %.2f, opposite: %.2f (want 1.41, 0, -1.41)" % tuple(o)
T.check("same direction scores high, opposite scores low", t)
`,
      viz: R`
if CASE == "toy":
    keys = np.array([[0.9, 0.3], [0.2, 1.0], [-0.8, 0.4], [-0.3, -0.9]])
    q = np.array([[0.8, 0.5]])
    S = scores(q, keys)
    best = int(np.argmax(S))
    VIZ = [plane("one query (dashed) and four keys", ext=1.25, arrows=[[[0, 0], kk.tolist()] for kk in keys],
                 lines=[{"pts": [[0, 0], q[0].tolist()], "color": "red", "width": 2.4, "dash": True}],
                 caption="key %s points most the query's way" % "abcd"[best]),
           attn_panel("scores(q, keys)", S, ["q"], list("abcd"), signed=True, nums=True,
                      caption="best match: key %s (%.2f). The key pointing the other way scores below 0" % ("abcd"[best], S[0, best]))]
else:
    hd = {"head3": 2, "head1": 0}[CASE]
    q, k, v, lab = frog_qkv("tree frog", 0, hd)
    S = scores(q, k)
    top = [lab[j] for j in S.argmax(1)]
    VIZ = [attn_panel("scores: layer 1, head %d, on 🐸 tree frog" % (hd + 1), S, lab, lab, signed=True,
                      caption="row = the letter asking, column = the token it compares with. The best match of each row: " + " ".join("%s→%s" % (a, b) for a, b in zip(lab, top)))]
`,
      cases: [{ id: 'head3', label: 'a real head' }, { id: 'head1', label: 'another head' }, { id: 'toy', label: '2-D arrows' }],
      watch: ['<b>2-D arrows</b>: the key that points the query\'s way scores highest; the one pointing away scores below 0.', '<b>a real head</b>: these are the frog-namer\'s own queries and keys (layer 1, head 3). Look at the 🐸 column: teal for the first letters, mostly red from the space on. That is the head we found looking back at the prompt in <a href="../tiny.gpt/#looking-back-attention">Train a tiny GPT</a>.', 'Every row also scores the letters <em>after</em> it. Nothing stops that yet: step 3 will.'],
      failures: [{ symptom: 'shapes don\'t line up', cause: '<code>q @ k</code> without the transpose.', fix: '<code>q @ k.T</code>' }, { symptom: '2× too big (for d<sub>k</sub> = 4)', cause: 'Forgot to scale.', fix: 'Divide by <code>np.sqrt(d_k)</code>, not by <code>d_k</code>.' }],
    },
    // ------------------------------------------------------------------ 2
    {
      title: 'The spotlight: a softmax that never overflows',
      goal: R`Write <code>softmax(z)</code>: turn each row of scores into weights between 0 and 1 that add up to 1. It must survive a score of 1000 and a score of −∞.`,
      explain: R`<p>\(e^s\) makes every score positive and makes the big ones much bigger. Divide by the row's total and the weights add up to 1. That's the spotlight: the best match gets most of the light, the rest share what's left.</p>
        <p>The catch: <code>np.exp(1000)</code> is <code>inf</code>, and <code>inf / inf</code> is <code>nan</code>. The fix is to subtract the row's largest score \(m\) first. The weights don't change at all (an \(e^{-m}\) appears on the top and on the bottom, and cancels), but now the biggest exponent is \(e^0 = 1\). It also handles −∞, which step 3 uses: \(e^{-\infty} = 0\), a token nobody looks at.</p>
        <p>Work along the <b>last axis</b> (<code>axis=-1</code>) with <code>keepdims=True</code>, so the same code works on one row or on a whole table.</p>`,
      math: R`$$\operatorname{softmax}(s)_j = \frac{e^{s_j}}{\sum_{j'} e^{s_{j'}}} = \frac{e^{s_j - m}}{\sum_{j'} e^{s_{j'} - m}}, \qquad m = \max_{j} s_{j}$$`,
      starter: R`def softmax(z):
    """softmax along the last axis: every row of a table becomes weights that add up to 1.
    Works for one row (1-D) and for tables (2-D)."""
    # TODO 1: the largest value of each row: np.max(z, axis=-1, keepdims=True)
    # TODO 2: e = np.exp(z - that max)
    # TODO 3: return e divided by its row sums (keepdims=True again, so the shapes line up)
    ...
`,
      hints: [R`<code>m = np.max(z, axis=-1, keepdims=True)</code>, then <code>e = np.exp(z - m)</code>.`, R`<code>return e / e.sum(axis=-1, keepdims=True)</code>`],
      solution: R`def softmax(z):
    m = np.max(z, axis=-1, keepdims=True)
    e = np.exp(z - m)
    return e / e.sum(axis=-1, keepdims=True)
`,
      tests: R`
import warnings
warnings.filterwarnings("ignore")
def _ref(z):
    e = np.exp(z - z.max(-1, keepdims=True)); return e / e.sum(-1, keepdims=True)
def t():
    o = need(softmax(np.array([1.0, 2.0, 3.0])), "softmax")
    want = _ref(np.array([1.0, 2.0, 3.0]))
    return np.allclose(o, want), "softmax([1, 2, 3]) gave %s, want %s" % (np.round(o, 4).tolist(), np.round(want, 4).tolist())
T.check("one row: softmax([1, 2, 3]) = [0.09, 0.245, 0.665]", t)
Zt = np.random.default_rng(2).normal(size=(4, 6))
def t():
    try:
        o = need(softmax(Zt), "softmax")
    except ValueError as e:
        if "broadcast" in str(e): return False, "the max or the sum has shape (4,), not (4, 1), so it can't line up with the (4, 6) table: add keepdims=True"
        raise
    if np.shape(o) != (4, 6): return False, "expected shape (4, 6), got %s" % (np.shape(o),)
    if np.allclose(o.sum(0), 1) and not np.allclose(o.sum(1), 1): return False, "each column adds up to 1, not each row: use axis=-1 (the last axis), not axis=0"
    if not np.allclose(o.sum(1), 1): return False, "rows add up to %s, want all 1" % np.round(o.sum(1), 3).tolist()
    return np.allclose(o, _ref(Zt)), "rows add up to 1 but the values are off: subtract each row's own max (keepdims=True), and sum each row"
T.check("a (4, 6) table: every row adds up to 1", t)
def t():
    o = need(softmax(np.array([1000.0, 1001.0, 1002.0])), "softmax")
    if not np.all(np.isfinite(o)): return False, "got %s: np.exp(1000) overflows to inf, and inf / inf = nan. Subtract the largest value first" % np.round(o, 3).tolist()
    return np.allclose(o, _ref(np.array([0.0, 1.0, 2.0]))), "softmax([1000, 1001, 1002]) should equal softmax([0, 1, 2]), got %s" % np.round(o, 4).tolist()
T.check("huge scores: softmax([1000, 1001, 1002]) still works", t)
def t():
    o = need(softmax(np.array([[0.0, -np.inf, 1.0], [2.0, 2.0, -np.inf]])), "softmax")
    if not np.all(np.isfinite(o)): return False, "got %s: a -inf score should give a weight of exactly 0" % o.tolist()
    return np.allclose(o, [[1 / (1 + np.e), 0, np.e / (1 + np.e)], [0.5, 0.5, 0]]), "got %s" % np.round(o, 3).tolist()
T.check("a score of -inf gets a weight of exactly 0", t)
`,
      viz: R`
q, k, v, lab = frog_qkv("tree frog", 0, 2)
S = scores(q, k)
if CASE == "table":
    Wt = softmax(S)
    fut = np.triu(Wt, 1).sum(1)
    VIZ = [attn_panel("softmax of every row, no mask yet (layer 1, head 3)", Wt, lab, lab,
                      caption="the letters t, r, e, e put %d%% to %d%% of their attention on letters after them. When the model writes, those letters don't exist yet" % (round(100 * fut[1:5].min()), round(100 * fut[1:5].max())))]
else:
    i = len(lab) - 1
    scale, shift = {"row": (1, 0), "sharp": (4, 0), "flat": (0.25, 0), "big": (1, 1000)}[CASE]
    row = S[i] * scale + shift
    w = softmax(row)
    same = np.max(np.abs(w - _sm(S[i] * scale)))
    note = {"row": "the last letter, g, compares itself with every token of the name",
            "sharp": "scores times 4: the spotlight narrows onto the best match",
            "flat": "scores divided by 4: the light spreads out evenly",
            "big": "every score plus 1000: np.exp alone would overflow. Your weights differ from the plain ones by %.0e" % same}[CASE]
    VIZ = [attn_panel("the scores of g%s" % ("" if CASE == "row" else ", changed"), row[None, :], ["g"], lab, signed=(CASE != "big"), nums=True, caption=note),
           attn_panel("softmax: the weights", w[None, :], ["g"], lab, nums=True,
                      caption="they add up to %.3f. The biggest, %.0f%%, goes to %s" % (w.sum(), 100 * w.max(), lab[int(w.argmax())]))]
`,
      cases: [{ id: 'row', label: 'one row' }, { id: 'sharp', label: 'scores × 4' }, { id: 'flat', label: 'scores ÷ 4' }, { id: 'big', label: 'scores + 1000' }, { id: 'table', label: 'the whole table' }],
      watch: ['<b>scores × 4</b> and <b>÷ 4</b>: the same ranking, a sharper or a softer spotlight. That\'s why step 1 divides by √d<sub>k</sub>: without it, bigger arrows would make every head a hard pick.', '<b>scores + 1000</b>: the weights don\'t move. Only differences between scores matter.', '<b>the whole table</b>: the early letters spend most of their attention on letters that come after them. When the model writes a name, those letters don\'t exist yet. Step 3 fixes that.'],
      failures: [{ symptom: 'nan for big scores', cause: '<code>np.exp</code> of a big number is <code>inf</code>.', fix: 'Subtract the row\'s max first.' }, { symptom: 'columns add up to 1', cause: '<code>axis=0</code>.', fix: '<code>axis=-1</code>: the last axis is "along a row".' }, { symptom: 'operands could not be broadcast', cause: 'The max or sum lost its axis: shape (4,) instead of (4, 1).', fix: '<code>keepdims=True</code>' }],
    },
    // ------------------------------------------------------------------ 3
    {
      title: 'No peeking: the causal mask',
      goal: R`Write <code>causal_mask(s)</code>: return a copy of the scores where every token <em>after</em> the row's own position is −∞, so softmax gives it a weight of 0.`,
      explain: R`<p>The frog-namer writes names one letter at a time. While it writes letter 5, letters 6, 7 and 8 don't exist yet. But in training the whole name is there at once, every position predicting its next letter in parallel, and the last table of step 2 showed what attention does with that: letters look ahead. A model trained like that learns to copy the next letter from the answer, and is useless when it has to write.</p>
        <p>So we hide the future. Row \(i\) may look at columns \(0 \ldots i\): the letters before it and itself, the <b>lower triangle</b> including the diagonal. Everything above the diagonal becomes −∞. <code>np.tril</code> builds the triangle and <code>np.where</code> picks, entry by entry, between the score and −∞.</p>`,
      math: R`$$a_{ij} = \frac{e^{\,s_{ij}}}{\sum_{j' \le i} e^{\,s_{ij'}}} \;\text{ for } j \le i, \qquad a_{ij} = 0 \;\text{ for } j > i$$<p>In code: set \(s_{ij} = -\infty\) for every \(j > i\), and the plain softmax gives exactly that, since \(e^{-\infty} = 0\).</p>`,
      starter: R`def causal_mask(s):
    """s: (n, n) scores. Returns a new (n, n) array: s where j <= i (the past and the token itself),
    -inf where j > i (the future). Don't change s itself."""
    n = s.shape[0]
    # TODO 1: keep = a bool table, True on and below the diagonal: np.tril(np.ones((n, n), dtype=bool))
    # TODO 2: return np.where(keep, s, -np.inf)
    ...
`,
      hints: [R`<code>keep = np.tril(np.ones((n, n), dtype=bool))</code> is True where <code>j &lt;= i</code>.`, R`<code>return np.where(keep, s, -np.inf)</code> makes a new array, so <code>s</code> stays as it was.`],
      solution: R`def causal_mask(s):
    n = s.shape[0]
    keep = np.tril(np.ones((n, n), dtype=bool))
    return np.where(keep, s, -np.inf)
`,
      tests: R`
St = np.arange(1.0, 17.0).reshape(4, 4)
_orig = St.copy()
_m = need(causal_mask(St), "causal_mask")
_m = np.asarray(_m, float)
_up, _lo = np.triu_indices(4, 1), np.tril_indices(4)
def t():
    return np.shape(_m) == (4, 4), "expected shape (4, 4), got %s" % (np.shape(_m),)
T.check("same shape as the scores", t)
def t():
    return np.array_equal(St, _orig), "you changed the scores you were given (now %s). Build a new array with np.where, or copy first: s = s.copy()" % St.tolist()
T.check("the scores passed in are left as they were", t)
def t():
    if np.all(_m[_lo] < -1e8) and np.allclose(_m[_up], _orig[_up]): return False, "you hid the past and kept the future: np.triu is the upper triangle. Use np.tril"
    if np.all(np.diag(_m) < -1e8): return False, "the diagonal is hidden too: a token must be allowed to look at itself (the first token has nothing else, and a row of only -inf gives nan)"
    if not np.all(_m[_up] < -1e8): return False, "above the diagonal, want -inf, got %s" % _m[_up].tolist()
    return np.allclose(_m[_lo], _orig[_lo]), "on and below the diagonal the scores must stay: got %s" % _m.tolist()
T.check("above the diagonal -inf, the rest unchanged", t)
def t():
    a = softmax(causal_mask(np.random.default_rng(3).normal(size=(5, 5))))
    if not np.all(np.isfinite(a)): return False, "softmax of your masked scores has nan: is a whole row hidden?"
    return np.allclose(np.triu(a, 1), 0) and np.allclose(a[0], [1, 0, 0, 0, 0]), "after softmax, no weight may go to the future, and the first token can only look at itself: row 0 is %s" % np.round(a[0], 3).tolist()
T.check("after softmax: zero weight on the future", t)
`,
      viz: R`
name = "spotted tree frog" if CASE == "long" else "tree frog"
q, k, v, lab = frog_qkv(name, 0, 2)
S = scores(q, k)
if CASE == "before":
    VIZ = [attn_panel("no mask: softmax(scores)", softmax(S), lab, lab, caption="the step-2 table: plenty of weight above the diagonal, on letters that come later")]
else:
    M = causal_mask(S)
    Wt = softmax(M)
    VIZ = [attn_panel("causal_mask(scores): hatched = -inf", M, lab, lab, signed=True, caption="the future of every row is hidden"),
           attn_panel("softmax(causal_mask(scores))", Wt, lab, lab,
                      caption="weight on the future: %.0f%%. From the space on, the letters put %.0f%% of their attention on the 🐸 on average" % (100 * np.triu(Wt, 1).sum() / len(lab), 100 * Wt[lab.index("␣"):, 0].mean()))]
`,
      cases: [{ id: 'after', label: 'masked' }, { id: 'before', label: 'no mask' }, { id: 'long', label: 'a longer name' }],
      watch: ['Each row\'s weight now goes only to the past. The first row has a single choice, the 🐸, so it gives it 100%.', 'This is the 🐸 head: from the space on, letters keep looking back at the emoji. That\'s how the prompt keeps steering a name to the end.', 'The future isn\'t made small. It\'s <em>exactly</em> 0: e<sup>−∞</sup> = 0.'],
      failures: [{ symptom: 'the past is hidden instead', cause: '<code>np.triu</code> keeps the upper triangle.', fix: '<code>np.tril</code>' }, { symptom: 'nan in the first row', cause: 'The diagonal is masked too (<code>k=-1</code>).', fix: 'Keep the diagonal: a token may look at itself.' }, { symptom: '"you changed the scores"', cause: 'Writing <code>s[...] = -np.inf</code> into the caller\'s array.', fix: '<code>np.where</code> makes a new array.' }],
    },
    // ------------------------------------------------------------------ 4
    {
      title: 'Pass it on: the weighted sum of values',
      goal: R`Write <code>attention(q, k, v, causal=True)</code>: scores, the mask (when <code>causal</code>), softmax, then every token takes its mix of the values.`,
      explain: R`<p>The weights say <em>how much</em> to listen to each token. The <b>values</b> say <em>what</em> each token hands over: a third arrow per token. Token \(i\) receives \(y_i = \sum_{j \le i} a_{ij}\,v_j\), a blend of the values, mostly of the tokens it looks at. For the whole table at once, that's one matrix multiply: <code>a @ v</code>.</p>
        <p>The values may be a different size than the queries and keys: <code>v</code> is \((n, d_v)\), and so is the output. And <code>causal=False</code> must switch the mask off. Some models want that (a translator reading a whole sentence), and you'll use it in the last step to break the frog-namer on purpose.</p>`,
      math: R`$$\operatorname{Attention}(Q, K, V) = \operatorname{softmax}\!\Big(\operatorname{mask}\Big(\frac{QK^\top}{\sqrt{d_k}}\Big)\Big)\,V, \qquad y_i = \sum_{j \le i} a_{ij}\,v_j$$`,
      starter: R`def attention(q, k, v, causal=True):
    """q, k: (n, d_k), v: (n, d_v). Returns (n, d_v): row i is token i's weighted mix of the rows of v."""
    s = scores(q, k)
    # TODO 1: if causal, hide the future with causal_mask
    # TODO 2: a = the weights (softmax)
    # TODO 3: return the weighted sum of the values: one matrix multiply
    ...
`,
      hints: [R`<code>if causal: s = causal_mask(s)</code>, then <code>a = softmax(s)</code>.`, R`<code>return a @ v</code>: \((n, n) @ (n, d_v) \to (n, d_v)\).`],
      solution: R`def attention(q, k, v, causal=True):
    s = scores(q, k)
    if causal:
        s = causal_mask(s)
    a = softmax(s)
    return a @ v
`,
      tests: R`
_r = np.random.default_rng(4)
qt, kt, vt = _r.normal(size=(4, 3)), _r.normal(size=(4, 3)), _r.normal(size=(4, 5))
_o = need(attention(qt, kt, vt), "attention")
def t():
    if np.shape(_o) == (4, 4): return False, "expected shape (4, 5), got (4, 4): that's the weights. Multiply them by v"
    if np.shape(_o) == (5, 4): return False, "expected shape (4, 5), got (5, 4): use a @ v, not v.T @ a"
    return np.shape(_o) == (4, 5), "expected shape (4, 5): one row per token, as wide as v. Got %s" % (np.shape(_o),)
T.check("output shape (n, d_v): 4 tokens, values of 5 numbers", t)
def t():
    if np.allclose(_o, ref_attention(qt, kt, vt, False)): return False, "these are the unmasked results: with causal=True, apply causal_mask before softmax"
    return np.allclose(_o, ref_attention(qt, kt, vt)), "row 1 is %s, want %s" % (np.round(_o[1], 3).tolist(), np.round(ref_attention(qt, kt, vt)[1], 3).tolist())
T.check("causal: each row is the masked mix of the values", t)
def t():
    return np.allclose(_o[0], vt[0]), "the first token can only see itself, so its output must be exactly v[0]: got %s" % np.round(_o[0], 3).tolist()
T.check("the first token gets its own value", t)
def t():
    o = attention(qt, kt, vt, causal=False)
    if np.allclose(o, _o): return False, "causal=False gives the same as causal=True: only mask when causal is True"
    return np.allclose(o, ref_attention(qt, kt, vt, False)), "with causal=False, every token sees every token"
T.check("causal=False switches the mask off", t)
def t():
    v2 = vt.copy(); v2[3] += 10
    o2 = attention(qt, kt, v2)
    return np.allclose(o2[:3], _o[:3]), "changing the last token's value changed the earlier outputs: they must not see it"
T.check("the past can't see the future", t)
`,
      viz: R`
q, k, v, lab = frog_qkv("slender bush frog", 0, 2)
n = len(lab)
if CASE == "onehot":
    O = attention(q, k, np.eye(n))
    VIZ = [attn_panel("attention(q, k, v = one-hot tags)", O, lab, lab,
                      caption="each value is a tag saying 'I am token j', so the mix each row receives is its attention map, read off directly")]
elif CASE == "where":
    pos = np.arange(n, dtype=float)
    O = attention(q, k, pos[:, None])[:, 0]
    VIZ = [{"type": "lines", "title": "v = each token's position: the mix is where a letter looks, on average", "xs": pos.tolist(),
            "series": [{"name": "average position it reads from", "ys": O.tolist(), "color": "red"},
                       {"name": "its own position", "ys": pos.tolist(), "color": "gray", "dash": True}],
            "points": [[0, 0, "red"]], "xlabel": "position of the letter (0 = 🐸)", "ylabel": "position",
            "caption": "the red line stays well under the grey one: head 3 keeps reading far back, toward the 🐸 at 0"}]
else:
    O = attention(q, k, v)
    VIZ = [attn_panel("attention(q, k, v): what each letter receives, 16 numbers", O, lab, [str(c) for c in range(16)], signed=True,
                      caption="layer 1, head 3 of the frog-namer, with your code: the input to the rest of the model")]
`,
      cases: [{ id: 'onehot', label: 'one-hot values' }, { id: 'where', label: 'v = position' }, { id: 'real', label: 'the real values' }],
      watch: ['<b>one-hot values</b>: when each value just says "I am token j", the output <em>is</em> the attention map. A weighted sum of values is a weighted vote of the tokens.', '<b>v = position</b>: the head reads, on average, from much earlier than the letter itself. That\'s the 🐸 pulling.', 'The first row is always exactly the first value: it can only see itself.'],
      failures: [{ symptom: 'shape (n, n)', cause: 'Returned the weights.', fix: '<code>return a @ v</code>' }, { symptom: 'causal=False changes nothing', cause: 'Masking every time.', fix: '<code>if causal: s = causal_mask(s)</code>' }],
    },
    // ------------------------------------------------------------------ 5
    {
      title: 'Asking, labelling, answering: one head',
      goal: R`Write <code>one_head(X, Wq, Wk, Wv, causal=True)</code>: make the queries, keys and values from the same tokens with three matrices, then attend.`,
      explain: R`<p>Where do <code>q</code>, <code>k</code> and <code>v</code> come from? Each token has one arrow, a row of <code>X</code> (in the frog-namer, 64 numbers). Three learned matrices give it three roles: <code>X @ Wq</code> is what it looks for, <code>X @ Wk</code> how it advertises itself, <code>X @ Wv</code> what it hands over when someone listens. The same token, three different jobs. Training finds the matrices; nobody writes them by hand.</p>
        <p>The real heads also add a bias to each. The picture folds it in with a classic trick: an extra column of 1s on <code>X</code> and the bias as an extra row of each matrix, so <code>X @ W</code> adds it for free.</p>`,
      math: R`$$Q = XW_Q, \qquad K = XW_K, \qquad V = XW_V, \qquad \operatorname{head}(X) = \operatorname{Attention}(Q, K, V)$$<p>Row by row, with the frog-namer's biases, as in <a href="../tiny.gpt/#looking-back-attention">Train a tiny GPT</a>: \(q_i = h_i W_Q + b_Q\), \(k_j = h_j W_K + b_K\).</p>`,
      starter: R`def one_head(X, Wq, Wk, Wv, causal=True):
    """X: (n, d) one row per token. Wq, Wk: (d, d_k), Wv: (d, d_v). Returns (n, d_v)."""
    # TODO 1: q, k, v: one matrix multiply each
    # TODO 2: return your attention of them (pass causal on)
    ...
`,
      hints: [R`<code>q, k, v = X @ Wq, X @ Wk, X @ Wv</code>`, R`<code>return attention(q, k, v, causal)</code>`],
      solution: R`def one_head(X, Wq, Wk, Wv, causal=True):
    q, k, v = X @ Wq, X @ Wk, X @ Wv
    return attention(q, k, v, causal)
`,
      tests: R`
_r = np.random.default_rng(5)
Xt = _r.normal(size=(5, 8)); Wqt, Wkt, Wvt = _r.normal(size=(8, 3)), _r.normal(size=(8, 3)), _r.normal(size=(8, 4))
def t():
    try:
        o = need(one_head(Xt, Wqt, Wkt, Wvt), "one_head")
    except ValueError as e:
        if "matmul" in str(e) or "align" in str(e): return False, "a matrix multiply didn't fit: X is (5, 8) and each W is (8, ...), so it's X @ W (not W @ X or X.T @ W)"
        raise
    return np.shape(o) == (5, 4), "expected shape (5, 4): one row per token, as wide as Wv. Got %s" % (np.shape(o),)
T.check("5 tokens in, 5 rows of 4 numbers out", t)
def t():
    o = need(one_head(Xt, Wqt, Wkt, Wvt), "one_head")
    want = ref_attention(Xt @ Wqt, Xt @ Wkt, Xt @ Wvt)
    if np.allclose(o, ref_attention(Xt @ Wkt, Xt @ Wqt, Xt @ Wvt)): return False, "queries and keys are swapped: q comes from Wq, k from Wk"
    if np.allclose(o, ref_attention(Xt @ Wqt, Xt @ Wkt, Xt @ Wvt, False)): return False, "this is unmasked: pass causal on to attention"
    return np.allclose(o, want), "row 2 is %s, want %s" % (np.round(o[2], 3).tolist(), np.round(want[2], 3).tolist())
T.check("matches attention(X Wq, X Wk, X Wv)", t)
def t():
    h, lab = frog_input("slender bush frog", 0)
    Wq, bq, Wk, bk, Wv, bv = frog_head(0, 2)
    one = np.ones((len(h), 1))
    o = need(one_head(np.hstack([h, one]), np.vstack([Wq, bq]), np.vstack([Wk, bk]), np.vstack([Wv, bv])), "one_head")
    want = ref_attention(h @ Wq + bq, h @ Wk + bk, h @ Wv + bv)
    return np.allclose(o, want), "on the frog-namer's head 3: largest difference %.1e" % np.max(np.abs(o - want))
T.check("the frog-namer's real head 3 gives the same result as the original", t)
`,
      viz: R`
hd = int(CASE)
h, lab = frog_input("slender bush frog", 0)
Wq, bq, Wk, bk, Wv, bv = frog_head(0, hd)
Xa = np.hstack([h, np.ones((len(h), 1))])
Wqa, Wka, Wva = np.vstack([Wq, bq]), np.vstack([Wk, bk]), np.vstack([Wv, bv])
Y = one_head(Xa, Wqa, Wka, Wva)
A = softmax(causal_mask(scores(Xa @ Wqa, Xa @ Wka)))
s0 = lab.index("␣")
even = np.mean([1 / (i + 1) for i in range(s0, len(lab))])
VIZ = [attn_panel("layer 1, head %d: who looks at whom" % (hd + 1), A, lab, lab,
                  caption="from the first space on, letters put %.0f%% of their attention on the 🐸 (an even spread would give %.0f%%)" % (100 * A[s0:, 0].mean(), 100 * even)),
       attn_panel("one_head(X, Wq, Wk, Wv): what each letter receives", Y, lab, [str(c) for c in range(16)], signed=True,
                  caption="16 numbers per letter, handed to the rest of the model")]
`,
      cases: [{ id: '2', label: 'head 3' }, { id: '0', label: 'head 1' }, { id: '1', label: 'head 2' }, { id: '3', label: 'head 4' }],
      watch: ['Same tokens, same code, different matrices: every head looks for something else. Click through the 4 heads of layer 1.', 'Head 3 is the 🐸 head from <a href="../tiny.gpt/">Train a tiny GPT</a>: a big share of every later letter\'s attention goes to the emoji. Over 20 frog names the model never trained on, heads 1, 2 and 4 each put about two-thirds of a letter\'s attention on itself and the two letters before it. Head 2 almost ignores the 🐸 (4% for the letters of "frog"); head 1 gives it 31%.', 'Nothing in your code knows about frogs. Everything the head does lives in its three matrices.'],
      failures: [{ symptom: 'shapes don\'t line up', cause: '<code>W @ X</code> or <code>X.T @ W</code>.', fix: 'Tokens are rows: <code>X @ W</code>.' }, { symptom: '"queries and keys are swapped"', cause: 'q from Wk.', fix: 'q = X @ Wq, k = X @ Wk.' }],
    },
    // ------------------------------------------------------------------ 6
    {
      title: 'Several questions at once: multi-head',
      goal: R`Write <code>multi_head(X, W_qkv, b_qkv, W_O, b_O, H, causal=True)</code>: one big projection, split into H heads, attention in each, merge them back, and mix with <code>W_O</code>.`,
      explain: R`<p>One head asks one kind of question. The frog-namer has 4 heads per layer, each 16 numbers wide (64 / 4), so the 4 together cost the same as one head of 64. Real code makes all queries, keys and values with <b>one</b> matrix: <code>X @ W_qkv + b_qkv</code> has 3 × 64 = 192 columns, the queries, then the keys, then the values.</p>
        <p><b>Split</b>: cut those in three, then give head \(h\) its own 16 columns of each. <b>Attend</b> in every head with your <code>attention</code>. <b>Merge</b>: put the 4 outputs side by side again (64 columns), and let one last matrix <code>W_O</code> mix what the heads found. In GPT-2's names, <code>W_qkv</code> is <code>c_attn</code> and <code>W_O</code> is <code>c_proj</code>. Big libraries do the split with a <code>reshape</code> instead of a loop; the numbers are the same.</p>`,
      math: R`$$[\,Q \mid K \mid V\,] = XW_{qkv} + b_{qkv}, \qquad \operatorname{head}_h = \operatorname{Attention}(Q_h, K_h, V_h), \qquad Y = [\operatorname{head}_1 \mid \cdots \mid \operatorname{head}_H]\,W_O + \mathbf b_O$$`,
      starter: R`def multi_head(X, W_qkv, b_qkv, W_O, b_O, H, causal=True):
    """X: (n, d). W_qkv: (d, 3d), b_qkv: (3d,), W_O: (d, d), b_O: (d,). H heads of d_k = d // H numbers. Returns (n, d)."""
    d = X.shape[1]
    d_k = d // H                                        # numbers per head
    q, k, v = np.split(X @ W_qkv + b_qkv, 3, axis=1)    # each (n, d)
    heads = []
    for h in range(H):
        cols = slice(h * d_k, (h + 1) * d_k)            # this head's columns
        # TODO 1: your attention on this head's columns of q, k and v (pass causal on); append the result to heads
        ...
    # TODO 2: merge: the heads side by side (np.concatenate(heads, axis=1)), then @ W_O + b_O
    ...
`,
      hints: [R`<code>heads.append(attention(q[:, cols], k[:, cols], v[:, cols], causal))</code>`, R`<code>return np.concatenate(heads, axis=1) @ W_O + b_O</code>`],
      solution: R`def multi_head(X, W_qkv, b_qkv, W_O, b_O, H, causal=True):
    d = X.shape[1]
    d_k = d // H
    q, k, v = np.split(X @ W_qkv + b_qkv, 3, axis=1)
    heads = []
    for h in range(H):
        cols = slice(h * d_k, (h + 1) * d_k)
        heads.append(attention(q[:, cols], k[:, cols], v[:, cols], causal))
    return np.concatenate(heads, axis=1) @ W_O + b_O
`,
      tests: R`
_r = np.random.default_rng(6)
n, d, H = 5, 8, 2
Xt = _r.normal(size=(n, d)); Wa, ba = _r.normal(size=(d, 3 * d)) * 0.5, _r.normal(size=3 * d) * 0.3
Wo, bo = _r.normal(size=(d, d)) * 0.5, _r.normal(size=d) * 0.3
_o = need(multi_head(Xt, Wa, ba, Wo, bo, H), "multi_head")
_want = ref_multi_head(Xt, Wa, ba, Wo, bo, H)
def t():
    if np.shape(_o) == (n, d // H): return False, "expected shape (5, 8), got (5, 4): that's one head. Merge all of them: np.concatenate(heads, axis=1)"
    if np.shape(_o) == (H, n, d // H) or np.shape(_o) == (n * H, d // H): return False, "expected shape (5, 8), got %s: concatenate along axis=1, side by side" % (np.shape(_o),)
    return np.shape(_o) == (n, d), "expected shape (5, 8), got %s" % (np.shape(_o),)
T.check("(n, d) in, (n, d) out", t)
def t():
    q, k, v = np.split(Xt @ Wa + ba, 3, axis=1)
    merged = np.concatenate([ref_attention(q[:, i * 4:(i + 1) * 4], k[:, i * 4:(i + 1) * 4], v[:, i * 4:(i + 1) * 4]) for i in range(H)], axis=1)
    if np.allclose(_o, merged): return False, "this is the merged heads before the last mix: multiply by W_O and add b_O"
    if np.allclose(_o, merged @ Wo): return False, "almost: add the bias b_O at the end"
    if np.allclose(_o, ref_multi_head(Xt, Wa, ba, Wo, bo, H, False)): return False, "this is unmasked: pass causal on to attention"
    one = ref_attention(q, k, v) @ Wo + bo
    if np.allclose(_o, one): return False, "this is one big head of 8 numbers: each head must get only its own d // H columns"
    return np.allclose(_o, _want), "row 1 is %s, want %s" % (np.round(_o[1], 3).tolist(), np.round(_want[1], 3).tolist())
T.check("split, attend in each head, merge, mix: matches the reference", t)
def t():
    o = multi_head(Xt, Wa, ba, Wo, bo, H, causal=False)
    if np.allclose(o, _o): return False, "causal=False gives the same as causal=True: pass causal on to attention"
    return np.allclose(o, ref_multi_head(Xt, Wa, ba, Wo, bo, H, False)), "with causal=False the result is off too: fix the check above first"
T.check("causal=False reaches every head", t)
def t():
    W = frog_weights()
    h, lab = frog_input("slender bush frog", 0)
    o = multi_head(h, W["h.0.attn.c_attn.weight"], W["h.0.attn.c_attn.bias"], W["h.0.attn.c_proj.weight"], W["h.0.attn.c_proj.bias"], 4)
    want = ref_frog_attention(h, 0)
    return np.allclose(o, want), "the frog-namer's layer 1, all 4 heads: largest difference %.1e" % np.max(np.abs(o - want))
T.check("the frog-namer's layer 1 gives the same result as the original", t)
`,
      viz: R`
layer = int(CASE)
W = frog_weights()
p = "h.%d.attn." % layer
h, lab = frog_input("slender bush frog", layer)
Y = multi_head(h, W[p + "c_attn.weight"], W[p + "c_attn.bias"], W[p + "c_proj.weight"], W[p + "c_proj.bias"], 4)
q, k, v = np.split(h @ W[p + "c_attn.weight"] + W[p + "c_attn.bias"], 3, axis=1)
s0 = lab.index("␣")
panels, share = [], []
for i in range(4):
    c = slice(16 * i, 16 * (i + 1))
    A = softmax(causal_mask(scores(q[:, c], k[:, c])))
    share.append(A[s0:, 0].mean())
    panels.append(attn_panel("layer %d, head %d" % (layer + 1, i + 1), A, lab, lab, small=True, caption="%.0f%% on the 🐸" % (100 * share[-1])))
even = np.mean([1 / (i + 1) for i in range(s0, len(lab))])
panels.append({"type": "bars", "title": "attention on the 🐸, letters from the first space on", "labels": ["head %d" % (i + 1) for i in range(4)],
               "series": [{"name": "share on the 🐸", "values": [float(x) for x in share], "color": "red"},
                          {"name": "an even spread", "values": [float(even)] * 4, "color": "gray"}]})
panels.append(attn_panel("multi_head(...): the layer's output, 64 numbers per letter", Y, lab, ["" for _ in range(64)], signed=True, small=True,
                         caption="this is what gets added back into the model's residual stream"))
VIZ = panels
`,
      cases: [{ id: '0', label: 'layer 1' }, { id: '1', label: 'layer 2' }],
      watch: ['Four heads, four different maps from the same tokens: head 3 leans hardest on the 🐸, the others mostly read the last few letters.', 'Switch to <b>layer 2</b>: no head there leans on the 🐸 nearly as much. Layer 1 already gathered it into each letter, and layer 2 reads that.', 'The last table is all 4 heads merged and mixed by W<sub>O</sub>: exactly what the frog-namer computes.'],
      failures: [{ symptom: 'shape (n, d / H)', cause: 'Returned one head.', fix: 'Concatenate all heads with <code>axis=1</code>.' }, { symptom: '"one big head"', cause: 'Every head used all the columns.', fix: 'Slice with <code>cols</code>.' }, { symptom: 'off by a constant row', cause: 'Forgot <code>b_O</code>.', fix: '<code>... @ W_O + b_O</code>' }],
    },
    // ------------------------------------------------------------------ 7
    {
      title: 'Plug it in: your attention names frogs',
      goal: R`Write <code>frog_attention(h, layer, causal=True)</code>: the frog-namer's attention, built from your <code>multi_head</code> and the model's own weights. Then the real model runs on your code. Then you break it.`,
      explain: R`<p>In <a href="../tiny.gpt/">Train a tiny GPT</a> we trained a small GPT that invents names of frogs, trees and dogs from an emoji. Its attention is exactly what you just built: in the code's layer <code>l</code> (counted from 0, like the tensor names), <code>W_qkv</code> is the tensor <code>h.l.attn.c_attn</code>, <code>W_O</code> is <code>h.l.attn.c_proj</code>, 4 heads of 16 numbers. <code>frog_weights()</code> loads its trained weights from that page.</p>
        <p>The given <code>frog_forward</code> runs the whole model (the embeddings, layer norm, the MLP, the last layer that scores every possible next letter) and calls <b>your</b> <code>frog_attention</code> wherever the model needs attention. Every other part stays as it was. If your attention is right, the model can't tell: with the same dice rolls, it writes the same names, letter for letter.</p>
        <p>Then break it on purpose with the buttons under <b>See it</b>: <b>no mask</b> calls your code with <code>causal=False</code>; <b>mask flipped</b> uses your scores and softmax with <code>np.triu</code> instead of <code>np.tril</code>, the mistake step 3 warned about.</p>`,
      math: R`$$x' = x + \operatorname{MultiHead}(\operatorname{LN}_1(x)), \qquad x'' = x' + \operatorname{MLP}(\operatorname{LN}_2(x')) \qquad \text{(layer 1, then layer 2)}$$`,
      starter: R`def frog_attention(h, layer, causal=True):
    """the frog-namer's attention. layer counts from 0, like the tensor names: 0 is layer 1, 1 is layer 2.
    h: (n, 64), the tokens after layer norm. Returns (n, 64)."""
    W = frog_weights()                 # the pretrained weights, by GPT-2 tensor name
    p = "h.%d.attn." % layer           # "h.0.attn." or "h.1.attn."
    # TODO: return your multi_head with W[p + "c_attn.weight"], W[p + "c_attn.bias"],
    #       W[p + "c_proj.weight"], W[p + "c_proj.bias"], 4 heads, and causal
    ...
`,
      hints: [R`<code>return multi_head(h, W[p + "c_attn.weight"], W[p + "c_attn.bias"], W[p + "c_proj.weight"], W[p + "c_proj.bias"], 4, causal)</code>`],
      solution: R`def frog_attention(h, layer, causal=True):
    W = frog_weights()
    p = "h.%d.attn." % layer
    return multi_head(h, W[p + "c_attn.weight"], W[p + "c_attn.bias"], W[p + "c_proj.weight"], W[p + "c_proj.bias"], 4, causal)
`,
      tests: R`
_h0, _lab = frog_input("tree frog", 0)
_h1, _ = frog_input("tree frog", 1)
_o = need(frog_attention(_h0, 0), "frog_attention")
def t():
    if np.shape(_o) == (10, 16): return False, "expected shape (10, 64), got (10, 16): that's one head. Use multi_head with all 4"
    return np.shape(_o) == (10, 64), "expected shape (10, 64) for the 10 tokens the model reads for '🐸 tree frog' (the 🐸 and 9 characters), got %s" % (np.shape(_o),)
T.check("10 tokens in, 10 rows of 64 out", t)
def t():
    if not np.allclose(_o, ref_frog_attention(_h0, 0)): return False, "layer 1 (layer=0) differs from the original by up to %.2g" % np.max(np.abs(_o - ref_frog_attention(_h0, 0)))
    o1 = frog_attention(_h1, 1)
    if np.allclose(o1, ref_multi_head(_h1, *[frog_weights()["h.0.attn." + s] for s in ("c_attn.weight", "c_attn.bias", "c_proj.weight", "c_proj.bias")], 4)):
        return False, "layer 2 (layer=1) uses layer 1's weights: build the tensor name from layer (h.0 for layer=0, h.1 for layer=1)"
    return np.allclose(o1, ref_frog_attention(_h1, 1)), "layer 2 (layer=1) differs from the original by up to %.2g" % np.max(np.abs(o1 - ref_frog_attention(_h1, 1)))
T.check("both layers match the original attention", t)
def t():
    ids = frog_ids("spotted tree frog")
    a, b = _next_probs(frog_forward(ids, frog_attention)), _next_probs(frog_forward(ids))
    return np.allclose(a, b, atol=1e-9), "the whole model's next-letter odds differ from the original by up to %.1e" % np.max(np.abs(a - b))
T.check("the whole model, running on your attention, gives the original's next-letter odds", t)
def t():
    o = frog_attention(_h0, 0, causal=False)
    return not np.allclose(o, _o), "frog_attention(h, 0, causal=False) gives the same as causal=True: pass causal on to multi_head"
T.check("causal=False reaches your attention (for the experiments)", t)
def t():
    mine, orig = frog_names(frog_attention, n=4), frog_names(None, n=4)
    return mine == orig, "yours: %s; the original: %s" % (", ".join(mine), ", ".join(orig))
T.check("same dice, same frogs: your model names the same 4 frogs as the original", t)
`,
      viz: R`
def _flipped(h, layer):
    W, p = frog_weights(), "h.%d.attn." % layer
    q, k, v = np.split(h @ W[p + "c_attn.weight"] + W[p + "c_attn.bias"], 3, axis=1)
    heads = []
    for i in range(4):
        c = slice(16 * i, 16 * (i + 1))
        s = scores(q[:, c], k[:, c])
        s = np.where(np.triu(np.ones(s.shape, bool)), s, -np.inf)
        heads.append(softmax(s) @ v[:, c])
    return np.concatenate(heads, axis=1) @ W[p + "c_proj.weight"] + W[p + "c_proj.bias"]
mine = {"yours": lambda h, l: frog_attention(h, l, True),
        "nomask": lambda h, l: frog_attention(h, l, False),
        "flipped": _flipped}[CASE]
what = {"yours": "your attention", "nomask": "no mask", "flipped": "mask flipped"}[CASE]
orig_names, my_names = frog_names(None, 8), frog_names(mine, 8)
known = frog_known()
same = sum(a == b for a, b in zip(orig_names, my_names))
VIZ = [{"type": "frogs", "title": "8 frogs, the same dice rolls", "heads": ["the original model", what],
        "rows": [[a, b, a in known, b in known] for a, b in zip(orig_names, my_names)],
        "caption": ("%d of 8 identical, letter for letter" % same) + (". ★ marks a real name from the training data" if any(a in known or b in known for a, b in zip(orig_names, my_names)) else "")}]
NAME = "banded tree frog"
tg, p0, g0 = frog_read(NAME, None)
_, p1, g1 = frog_read(NAME, mine)
acc0, loss0 = frog_score(None, 30)
acc1, loss1 = frog_score(mine, 30)
VIZ.append({"type": "reading", "title": "reading a real frog name all at once, as in training: how sure was it of each next letter?",
            "text": tg, "strips": [{"name": "the original", "p": p0.tolist(), "guess": g0, "acc": acc0},
                                   {"name": what, "p": p1.tolist(), "guess": g1, "acc": acc1}],
            "caption": "darker = more sure of the true next letter; a small letter underneath is its own top guess when that was wrong. Over 30 real frog names it never trained on, it guesses %.0f%% of next letters right (the original: %.0f%%)" % (100 * acc1, 100 * acc0)})
h, lab = frog_input(NAME, 0)
q, k, v, _ = frog_qkv(NAME, 0, 2)
S = scores(q, k)
if CASE == "yours": A = softmax(causal_mask(S))
elif CASE == "nomask": A = softmax(S)
else: A = softmax(np.where(np.triu(np.ones(S.shape, bool)), S, -np.inf))
VIZ.append(attn_panel("layer 1, head 3 (the 🐸 head), with %s" % what, A, lab, lab,
                      caption="weight on later letters: %.0f%% of the total" % (100 * np.triu(A, 1).sum() / len(lab))))
`,
      cases: [{ id: 'yours', label: 'your attention' }, { id: 'nomask', label: 'no mask' }, { id: 'flipped', label: 'mask flipped' }],
      watch: ['<b>your attention</b>: 8 of 8 names identical. Your few lines of NumPy are, number for number, the attention of a trained GPT.', '<b>no mask</b>: reading a real name, every letter now sees the letters after it, which it never did in training, and the guesses fall apart. Yet the written names mostly still look like frogs: when the model writes, the newest letter has nothing after it to peek at. Only the earlier letters, re-read with the future in view, are off, so the names come out a bit stranger.', '<b>mask flipped</b>: every letter sees only itself and what comes after. While writing, the newest letter is alone with itself, cut off from the 🐸 and the name so far. Look at the names.', 'Honest note: <code>frog_forward</code> re-reads the whole name for every new letter. Real samplers, like tiny.gpt\'s, keep a cache of the keys and values and only add one row per letter; there, a missing mask wouldn\'t even show while writing. It shows in training, where the whole name is read at once.'],
      failures: [{ symptom: 'only layer 1 matches', cause: 'The tensor name is fixed to <code>h.0</code>.', fix: '<code>"h.%d.attn." % layer</code>' }, { symptom: 'names differ with your attention', cause: 'An earlier step\'s function differs slightly from the reference (all checks there pass?).', fix: 'Go back to the first step whose probe looks off.' }],
    },
  ],
};

CHALLENGES.push(ATTN);
PROBES.attn = [
  { fn: 'scores', note: '3 queries and 3 keys of 2 numbers', code: R`q = np.array([[1.0, 0.0], [0.0, 1.0], [1.0, 1.0]])
k = np.array([[2.0, 0.0], [0.0, 2.0], [-1.0, 1.0]])
scores(q, k)` },
  { fn: 'softmax', note: 'three rows: plain, huge, and one with -inf', code: R`softmax(np.array([[1.0, 2.0, 3.0], [1000.0, 1001.0, 1002.0], [0.0, -np.inf, 1.0]]))` },
  { fn: 'causal_mask', note: 'a 4 × 4 table of scores 1 to 16', code: R`causal_mask(np.arange(1.0, 17.0).reshape(4, 4))` },
  { fn: 'attention', note: '3 tokens, queries and keys of 2 numbers, one-hot values (so the output is the weights)', code: R`q = np.array([[1.0, 0.0], [0.0, 1.0], [1.0, 1.0]])
k = np.array([[2.0, 0.0], [0.0, 2.0], [-1.0, 1.0]])
attention(q, k, np.eye(3))` },
  { fn: 'one_head', note: '4 tokens of 3 numbers, a head of 2', code: R`X = np.array([[1.0, 0.0, 0.5], [0.0, 1.0, 0.5], [1.0, 1.0, 0.0], [0.5, -1.0, 1.0]])
Wq = np.array([[1.0, 0.0], [0.0, 1.0], [0.5, 0.5]])
one_head(X, Wq, Wq[::-1], np.eye(3))` },
  { fn: 'multi_head', note: '3 tokens of 4 numbers, 2 heads of 2, W_O = identity', code: R`r = np.random.default_rng(0)
multi_head(r.normal(size=(3, 4)), r.normal(size=(4, 12)), np.zeros(12), np.eye(4), np.zeros(4), 2)` },
  { fn: 'frog_attention', note: 'the frog-namer\'s layer 1 on "🐸 frog" (the 5 tokens it reads, 64 numbers each)', code: R`h, labels = frog_input("frog", 0)
frog_attention(h, 0)` },
];
ATTN.steps.forEach((s, i) => { s.probe = PROBES.attn[i]; });
