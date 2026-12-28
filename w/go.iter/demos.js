// How Go iterators work: every demo on the page. Each one replays the Go program it shows, in the order of
// events Go 1.27 produced for it (outputs and panic messages copied from real runs).
// Uses the globals from /lib/ia/figure.js ($, $$, esc, goHTML, highlightGo, reduceMotion); defines none.

(() => {
  // ---------- shared: code panes ----------
  // A code listing is an array of lines; a line may end in «id», the name the trace uses for it.
  function listing(lines) {
    const ids = {}, text = [];
    lines.forEach((l, i) => {
      const m = l.match(/«(\w+)»$/);
      if (m) ids[m[1]] = i;
      text.push(l.replace(/«\w+»$/, '').replace(/\t/g, '  '));
    });
    return { ids, html: text.map(t => goHTML(t) || ' ') };
  }
  function paintCode(pre, lst, cur, wait, cls = () => '') {
    pre.innerHTML = lst.html.map((h, i) =>
      `<span class="ln${i === cur ? ' cur' : i === wait ? ' wait' : ''}${cls(i)}">${h}</span>`).join('');
  }
  // one chip group: exclusive (radio) or a set of toggles
  function chips(root, onChange, exclusive = true) {
    root.addEventListener('click', e => {
      const b = e.target.closest('button.chip');
      if (!b) return;
      if (exclusive) { for (const c of $$('button.chip', root)) c.classList.toggle('on', c === b); }
      else b.classList.toggle('on');
      onChange(b);
    });
  }
  const onOf = root => $$('button.chip.on', root).map(b => b.dataset.v);
  // the body chips: continue at 1 is a toggle; break and return at 2 exclude each other
  function bodyChips(root, onChange) {
    chips(root, b => {
      if (b.classList.contains('on') && (b.dataset.v === 'brk' || b.dataset.v === 'ret')) {
        const other = $(`button.chip[data-v="${b.dataset.v === 'brk' ? 'ret' : 'brk'}"]`, root);
        other.classList.remove('on');
      }
      onChange();
    }, false);
    return () => { const on = onOf(root); return { cont: on.includes('cont'), brk: on.includes('brk'), ret: on.includes('ret') }; };
  }

  // a stepper over a precomputed trace: back / step / play / reset and a scrubber
  function stepper({ pos, prev, next, play, reset, render, start }) {
    let trace = [], k = 0, timer = null;
    const out = pos.parentElement.querySelector('output');
    const show = () => {
      pos.value = k; out.textContent = `${k + 1}/${trace.length}`;
      prev.disabled = k === 0; next.disabled = k === trace.length - 1;
      render(trace[k], k);
    };
    const stop = () => { clearInterval(timer); timer = null; play.textContent = '▶ play'; play.classList.remove('on'); };
    const go = j => { k = Math.max(0, Math.min(trace.length - 1, j)); show(); };
    prev.addEventListener('click', () => { stop(); go(k - 1); });
    next.addEventListener('click', () => { stop(); go(k + 1); });
    pos.addEventListener('input', () => { stop(); go(+pos.value); });
    play.addEventListener('click', () => {
      if (timer) return stop();
      if (k >= trace.length - 1) k = 0;
      if (reduceMotion()) { go(trace.length - 1); return; }
      play.textContent = '❚❚ pause'; play.classList.add('on');
      show();
      timer = setInterval(() => { if (k >= trace.length - 1) return stop(); go(k + 1); }, 650);
    });
    reset.addEventListener('click', () => { stop(); reset.dispatchEvent(new CustomEvent('gi-reset')); });
    return {
      load(t, at) { stop(); trace = t; pos.max = t.length - 1; go(at == null ? start(t) : at); },
      get k() { return k; },
    };
  }

  const stackHTML = frames => frames.length ? frames.slice().reverse().map((f, i) => {
    const vars = Object.entries(f.vars || {}).map(([n, v]) => `${n} = ${v}`).join(', ');
    return `<li class="${i === 0 ? 'top' : ''}${f.body ? ' body' : ''}"><code>${esc(f.fn)}</code>${vars ? `<span class="vars">${vars}</span>` : ''}${f.note ? `<span class="fn-note">${f.note}</span>` : ''}</li>`;
  }).join('') : '<li class="empty">(empty: the program has ended)</li>';
  const outHTML = lines => lines.map(l => l.panic ? `<span class="panic">${esc(l.panic)}</span>` : esc(l)).join('\n') || '<span class="muted">(nothing yet)</span>';

  // ---------- Demo 1: who's driving ----------
  const ITERS = {
    count: { name: 'Count', lines: [
      'func Count(n int) iter.Seq[int] {',
      '\treturn func(yield func(int) bool) {«start»',
      '\t\tfor i := 0; i < n; i++ {«for»',
      '\t\t\tif !yield(i) {«yield»',
      '\t\t\t\treturn«return»',
      '\t\t\t}',
      '\t\t}',
      '\t}«end»',
      '}'] },
    open: { name: 'Open', lines: [
      'func Open(n int) iter.Seq[int] {',
      '\treturn func(yield func(int) bool) {«start»',
      '\t\tfmt.Println("open")«open»',
      '\t\tdefer fmt.Println("close")«defer»',
      '\t\tfor i := 0; i < n; i++ {«for»',
      '\t\t\tif !yield(i) {«yield»',
      '\t\t\t\treturn«return»',
      '\t\t\t}',
      '\t\t}',
      '\t}«end»',
      '}'] },
    bad: { name: 'Bad', lines: [
      'func Bad(n int) iter.Seq[int] {',
      '\treturn func(yield func(int) bool) {«start»',
      '\t\tfor i := 0; i < n; i++ {«for»',
      '\t\t\tyield(i) // 👉 ignores the bool«yield»',
      '\t\t}',
      '\t}«end»',
      '}'] },
  };
  function loopLines(cfg, name) {
    const L = ['func main() {«main»', `\tfor x := range ${name}(4) {«for»`];
    if (cfg.cont) L.push('\t\tif x == 1 {«if1»', '\t\t\tcontinue«cont»', '\t\t}');
    if (cfg.brk || cfg.ret) L.push('\t\tif x == 2 {«if2»', `\t\t\t${cfg.brk ? 'break«brk»' : 'return«ret»'}`, '\t\t}');
    L.push('\t\tfmt.Println(x)«print»', '\t}«endbody»', '\tfmt.Println("done")«done»', '}«endmain»');
    return L;
  }

  // Run the program in JS, recording one snapshot per step.
  function traceRun(cfg, iterKey) {
    const it = ITERS[iterKey], N = 4, S = [], stack = [], out = [], log = [];
    const pos = { loop: 'main', iter: null };
    const snap = (pane, id, note) => {
      pos[pane] = id;
      S.push({ pos: { ...pos }, active: pane, note, stack: stack.map(f => ({ ...f, vars: { ...f.vars } })), out: out.slice(), log: log.slice() });
    };
    const top = () => stack[stack.length - 1];
    const PANIC = {};
    let state = 'READY', pendingReturn = false;

    const body = x => {
      stack.push({ fn: 'main.main-range1', vars: { x }, body: true, note: 'your loop body' });
      if (state !== 'READY') {
        const msg = state === 'DONE' ? 'range function continued iteration after function for loop body returned false'
          : 'range function continued iteration after whole loop exit';
        out.push({ panic: 'panic: runtime error: ' + msg });
        log.push(`yield(${x}) → panic`);
        snap('loop', 'for', `<code>Bad</code> called the body again, after it had returned <b>false</b>. Go's check sees the loop is already done and panics. The program crashes here.`);
        throw PANIC;
      }
      state = 'RUNNING';
      snap('loop', 'for', `<code>yield(${x})</code> runs your loop body, with <code>x = ${x}</code>. Look at the stack: the body sits <b>on top of</b> the iterator.`);
      if (cfg.cont) {
        snap('loop', 'if1', `<code>x == 1</code>? ${x === 1 ? '<b>yes</b>' : 'no'}.`);
        if (x === 1) {
          state = 'READY'; stack.pop(); log.push(`yield(${x}) → true  (continue)`);
          snap('loop', 'cont', '<code>continue</code> is <code>return true</code>: the body ends early and says "next one, please".');
          return true;
        }
      }
      if (cfg.brk || cfg.ret) {
        snap('loop', 'if2', `<code>x == 2</code>? ${x === 2 ? '<b>yes</b>' : 'no'}.`);
        if (x === 2) {
          state = 'DONE'; stack.pop();
          if (cfg.ret) {
            pendingReturn = true; log.push(`yield(${x}) → false (return pending)`);
            snap('loop', 'ret', `<code>return</code> can't leave <code>main</code> yet: the iterator's frame is still under us. Go notes "return pending", and the body returns <b>false</b>.`);
          } else {
            log.push(`yield(${x}) → false (break)`);
            snap('loop', 'brk', '<code>break</code> is <code>return false</code>: the body says "stop".');
          }
          return false;
        }
      }
      out.push(String(x));
      snap('loop', 'print', `prints <code>${x}</code>.`);
      state = 'READY'; stack.pop(); log.push(`yield(${x}) → true`);
      snap('loop', 'endbody', 'the end of the body: it returns <b>true</b>, "keep going". Back to the iterator.');
      return true;
    };

    stack.push({ fn: 'main.main', vars: {} });
    snap('loop', 'main', '<code>main</code> starts.');
    snap('loop', 'for', `<code>main</code> reaches the loop. <code>${it.name}(4)</code> returns a function: the sequence. Go calls it, with your loop body as the argument.`);
    log.push(`main.main → ${it.name}(4)(yield)`);
    try {
      stack.push({ fn: `main.${it.name}.func1`, vars: { n: N }, note: 'the iterator' });
      snap('iter', 'start', 'The iterator starts. Your loop body came in as <code>yield</code>. From now on <b>the iterator is in charge</b>.');
      let deferred = false;
      if (iterKey === 'open') {
        out.push('open');
        snap('iter', 'open', 'prints <code>open</code>. Think: open a file.');
        deferred = true;
        snap('iter', 'defer', 'schedules <code>close</code> for whenever this function returns, however it returns.');
      }
      for (let i = 0; ; i++) {
        top().vars.i = i;
        snap('iter', 'for', i < N ? `<code>i = ${i}</code>, and ${i} &lt; 4: one more value.` : '<code>i = 4</code>: the iterator has no more values.');
        if (i >= N) break;
        snap('iter', 'yield', `calls <code>yield(${i})</code>: control jumps over to your loop body.`);
        const r = body(i);
        if (iterKey === 'bad') {
          snap('iter', 'yield', r ? '<code>yield</code> returned <b>true</b>.' : '<code>yield</code> returned <b>false</b>, and <code>Bad</code> ignores it and keeps looping. Uh-oh.');
          continue;
        }
        snap('iter', 'yield', r ? '<code>yield</code> returned <b>true</b>: on to the next value.' : '<code>yield</code> returned <b>false</b>: the loop wants to stop.');
        if (!r) { snap('iter', 'return', 'so the iterator returns.'); break; }
      }
      if (deferred) {
        out.push('close');
        snap('iter', 'defer', 'on its way out, the deferred call runs: prints <code>close</code>. It runs on <code>break</code> and <code>return</code> too.');
      }
      stack.pop(); state = 'EXHAUSTED'; log.push(`${it.name}(4)(yield) returns`);
      snap('iter', 'end', 'The iterator function returns. Control goes back to <code>main</code>, for good.');
      if (pendingReturn) {
        snap('loop', 'ret', 'Back in <code>main</code>, the pending <code>return</code> finally runs. <code>done</code> is never printed.');
        stack.pop();
        snap('loop', 'endmain', 'The program ends.');
        return S;
      }
      out.push('done');
      snap('loop', 'done', 'The loop is over: <code>main</code> carries on and prints <code>done</code>.');
      stack.pop();
      snap('loop', 'endmain', 'The program ends.');
    } catch (e) { if (e !== PANIC) throw e; }
    return S;
  }

  function demoRun() {
    const root = $('#d-run');
    if (!root) return;
    const loopPre = $('#r-loop pre'), itPre = $('#r-it pre');
    let cfg, iterKey, loopL, itL;
    const getBody = bodyChips($('#r-body'), () => load());
    chips($('#r-iter'), () => load());
    const st = stepper({
      pos: $('#r-pos'), prev: $('#r-prev'), next: $('#r-next'), play: $('#r-play'), reset: $('#r-reset'),
      // start on the first step where the loop body is running inside yield(1)
      start: t => Math.max(0, t.findIndex(s => s.stack.some(f => f.body && f.vars.x === 1))),
      render: s => {
        const a = s.active;
        paintCode(loopPre, loopL, a === 'loop' ? loopL.ids[s.pos.loop] : -1, a === 'loop' ? -1 : loopL.ids[s.pos.loop]);
        paintCode(itPre, itL, a === 'iter' ? itL.ids[s.pos.iter] : -1, a === 'iter' || s.pos.iter == null ? -1 : itL.ids[s.pos.iter]);
        $('#r-loop').classList.toggle('active', a === 'loop');
        $('#r-it').classList.toggle('active', a === 'iter');
        $('#r-note').innerHTML = s.note;
        $('#r-stack').innerHTML = stackHTML(s.stack);
        $('#r-out').innerHTML = outHTML(s.out);
        if ($('#r-calls').open) paintLog(s);
      },
    });
    function paintLog(s) { $('#r-log').innerHTML = s.log.map(l => `<li><code>${esc(l)}</code></li>`).join('') || '<li>(no calls yet)</li>'; }
    $('#r-calls').addEventListener('toggle', () => { if ($('#r-calls').open) paintLog(trace[st.k]); });
    let trace;
    function load(at) {
      cfg = getBody(); iterKey = onOf($('#r-iter'))[0];
      loopL = listing(loopLines(cfg, ITERS[iterKey].name));
      itL = listing(ITERS[iterKey].lines);
      trace = traceRun(cfg, iterKey);
      st.load(trace, at);
    }
    $('#r-reset').addEventListener('gi-reset', () => {
      for (const b of $$('#r-iter button.chip')) b.classList.toggle('on', b.dataset.v === 'count');
      for (const b of $$('#r-body button.chip')) b.classList.toggle('on', b.dataset.v === 'brk');
      load();
    });
    load();
  }

  // ---------- Demo 2: the rewrite ----------
  function rewriteLines(cfg, checks) {
    const L = []; // [text, kind]: kind '' | 'mk' (your statement) | 'chk' (safety check)
    const p = (t, k = '') => L.push([t, k]);
    p('func main() {');
    if (checks) p('\tstate := READY', 'chk');
    if (cfg.ret) p('\tnext := 0', 'mk');
    p('\tCount(4)(func(x int) bool {');
    if (checks) {
      p('\t\tif state != READY {', 'chk');
      p('\t\t\tpanic("range function continued iteration …")', 'chk');
      p('\t\t}', 'chk');
      p('\t\tstate = RUNNING', 'chk');
    }
    if (cfg.cont) {
      p('\t\tif x == 1 {');
      if (checks) p('\t\t\tstate = READY', 'chk');
      p('\t\t\treturn true // 👉 was: continue', 'mk');
      p('\t\t}');
    }
    if (cfg.brk) {
      p('\t\tif x == 2 {');
      if (checks) p('\t\t\tstate = DONE', 'chk');
      p('\t\t\treturn false // 👉 was: break', 'mk');
      p('\t\t}');
    }
    if (cfg.ret) {
      p('\t\tif x == 2 {');
      p('\t\t\tnext = -1 // 👉 was: return', 'mk');
      if (checks) p('\t\t\tstate = DONE', 'chk');
      p('\t\t\treturn false', 'mk');
      p('\t\t}');
    }
    p('\t\tfmt.Println(x)');
    if (checks) p('\t\tstate = READY', 'chk');
    p('\t\treturn true');
    p('\t})');
    if (checks) {
      p('\tif state == RUNNING { // the body never returned', 'chk');
      p('\t\tpanic("range function recovered a loop body panic …")', 'chk');
      p('\t}', 'chk');
      p('\tstate = EXHAUSTED', 'chk');
    }
    if (cfg.ret) {
      p('\tif next == -1 {', 'mk');
      p('\t\treturn // 👉 the return, at last', 'mk');
      p('\t}', 'mk');
    }
    p('\tfmt.Println("done")');
    p('}');
    return L;
  }
  function demoRewrite() {
    const root = $('#d-rw');
    if (!root) return;
    const checks = $('#w-checks');
    const getBody = bodyChips($('#w-body'), () => paint());
    checks.addEventListener('change', () => paint());
    function paint() {
      const cfg = getBody();
      const src = listing(loopLines(cfg, 'Count'));
      paintCode($('#w-src'), src, -1, -1, i => {
        const t = src.html[i];
        return /continue|break|return/.test(t) && !/func/.test(t) ? ' mk' : '';
      });
      const rw = rewriteLines(cfg, checks.checked);
      const lst = listing(rw.map(r => r[0]));
      paintCode($('#w-out'), lst, -1, -1, i => rw[i][1] ? ' ' + rw[i][1] : '');
    }
    paint();
  }

  // ---------- Demo 3: iter.Pull ----------
  function demoPull() {
    const root = $('#d-pull');
    if (!root) return;
    const itL = listing(ITERS.open.lines);
    let gen, state, out, calls, line, note, i;
    // the iterator, as a JS generator: it pauses exactly where Go's coroutine parks, inside yield
    function* openIter(n) {
      out.push('open');
      for (let k = 0; k < n; k++) {
        i = k;
        const ok = yield k;
        if (!ok) { line = 'return'; out.push('close'); return; }
      }
      i = n; line = 'end'; out.push('close');
    }
    function reset() {
      gen = null; state = 'fresh'; out = []; i = null; line = null;
      calls = ['next, stop := iter.Pull(Open(3))'];
      note = '<code>iter.Pull</code> has made a coroutine for the iterator, but nothing has run yet: no <code>open</code>.';
    }
    function next() {
      if (state === 'done') {
        calls.push(`v, ok ${calls.length === 1 ? ':=' : '='} next() // 0 false`);
        note = 'The iterator is finished. <code>next()</code> keeps returning <code>0, false</code>, safely.';
        return paint();
      }
      let r;
      if (state === 'fresh') { gen = openIter(3); r = gen.next(); } else r = gen.next(true);
      if (r.done) {
        state = 'done'; calls.push(`v, ok ${calls.length === 1 ? ':=' : '='} next() // 0 false`);
        note = 'Resumed: <code>yield</code> returned <b>true</b>, the loop ran out (<code>i = 3</code>), the <code>defer</code> printed <code>close</code>, and the iterator returned. <code>next()</code> says <code>0, false</code>: the end.';
      } else {
        const first = state === 'fresh';
        state = 'parked'; line = 'yield';
        calls.push(`v, ok ${calls.length === 1 ? ':=' : '='} next() // ${r.value} true`);
        note = first
          ? `First <code>next()</code>: the runtime switches to the iterator's stack. It prints <code>open</code>, runs to <code>yield(0)</code>, and parks there. <code>next()</code> returns <code>0, true</code>.`
          : `<code>next()</code> switches back in: the parked <code>yield</code> returns <b>true</b>, the loop goes on to <code>yield(${r.value})</code>, and parks again.`;
      }
      paint();
    }
    function stop() {
      calls.push('stop()');
      if (state === 'fresh') {
        state = 'done';
        note = '<code>stop()</code> before any <code>next()</code>: the iterator never runs at all. No <code>open</code>, no <code>close</code>.';
      } else if (state === 'parked') {
        gen.next(false); state = 'done';
        note = '<code>stop()</code> resumes the parked iterator with <b>false</b>: its <code>yield</code> returns false, it takes the <code>return</code>, and its <code>defer</code> prints <code>close</code>. Nothing is left parked.';
      } else {
        note = 'Already finished, so <code>stop()</code> does nothing. It is safe to call twice, which is why <code>defer stop()</code> is always fine.';
      }
      paint();
    }
    function paint() {
      const src = listing(calls);
      paintCode($('#p-src'), src, calls.length - 1, -1);
      const cur = line == null ? -1 : itL.ids[line];
      paintCode($('#p-code'), itL, -1, cur, k => (state === 'parked' && k === cur) ? ' park' : '');
      $('#p-it').classList.toggle('parked', state === 'parked');
      $('#p-note').innerHTML = note;
      const co = state === 'fresh' ? { fn: 'main.Open.func1', note: 'not started' }
        : state === 'parked' ? { fn: 'main.Open.func1', vars: { n: 3, i }, note: '⏸ parked in yield' }
        : { fn: '(coroutine finished)', note: 'its stack is gone' };
      $('#p-stacks').innerHTML =
        `<li class="top"><span class="lab">your goroutine</span><code>main.main</code><span class="fn-note">running</span></li>` +
        `<li class="co${state === 'parked' ? ' body' : ''}"><span class="lab">coroutine</span><code>${esc(co.fn)}</code>${co.vars ? `<span class="vars">n = 3, i = ${co.vars.i}</span>` : ''}<span class="fn-note">${co.note}</span></li>`;
      $('#p-out').innerHTML = outHTML(out);
      $('#p-stop').disabled = false;
    }
    $('#p-next').addEventListener('click', next);
    $('#p-stop').addEventListener('click', stop);
    $('#p-reset').addEventListener('click', () => { reset(); paint(); });
    reset(); next(); // start parked at yield(0)
  }

  // ---------- Demo 4: a lazy pipeline ----------
  const FILTERS = { even: ['even', x => x % 2 === 0], three: ['x%3 == 0', x => x % 3 === 0], all: ['keep all', () => true] };
  const MAPS = { sq: ['x*x', x => x * x], inc: ['x+1', x => x + 1], id: ['x', x => x] };
  function tracePipe(fk, mk, n) {
    const keep = FILTERS[fk][1], f = MAPS[mk][1];
    const S = [], seen = [0, 0, 0, 0, 0], val = [null, null, null, null, null], out = [];
    let back = -1, dropped = -1;
    const snap = (at, note, kind = 'pass') =>
      S.push({ at, kind, note, seen: seen.slice(), val: val.slice(), out: out.slice(), back, dropped });
    let taken = 0;
    const body = v => { seen[4]++; val[4] = v; out.push(v); snap(4, `the loop body prints <code>${v}</code> and returns <b>true</b>.`); return true; };
    const take = v => {
      seen[3]++; val[3] = v;
      snap(3, `<b>Take</b> passes <code>${v}</code> on: value ${taken + 1} of ${n}.`);
      if (!body(v)) return false;
      taken++;
      if (taken === n) { back = 3; snap(3, `<b>Take</b> has its ${n}. Its <code>return</code> inside <code>range</code> makes its body return <b>false</b> to <b>Map</b>.`, 'back'); return false; }
      return true;
    };
    const map = v => {
      seen[2]++; const w = f(v); val[2] = w;
      snap(2, `<b>Map</b> turns <code>${v}</code> into <code>${w}</code> and yields it.`);
      const r = take(w);
      if (!r) { back = 2; snap(2, '<b>Map</b>\'s <code>yield</code> returned <b>false</b>, so <b>Map</b> returns: <b>false</b> to <b>Filter</b>.', 'back'); }
      return r;
    };
    const filter = v => {
      seen[1]++; val[1] = v;
      if (!keep(v)) { dropped = 1; snap(1, `<b>Filter</b> drops <code>${v}</code> and returns <b>true</b>: "next one".`, 'drop'); dropped = -1; return true; }
      snap(1, `<b>Filter</b> keeps <code>${v}</code> and yields it.`);
      const r = map(v);
      if (!r) { back = 1; snap(1, '<b>Filter</b>\'s <code>yield</code> returned <b>false</b>, so <b>Filter</b> returns: <b>false</b> to <b>Naturals</b>.', 'back'); }
      return r;
    };
    for (let i = 0; i < 1000; i++) {
      seen[0]++; val[0] = i;
      snap(0, `<b>Naturals</b> yields <code>${i}</code>.`);
      if (!filter(i)) { back = 0; snap(0, `<b>Naturals</b>' <code>yield</code> returned <b>false</b>: the endless loop returns. It made ${seen[0]} values in all.`, 'back'); break; }
    }
    back = -1; for (let k = 0; k < 5; k++) val[k] = null;
    snap(-1, `The <code>range</code> loop is over: printed ${out.length} values, and <b>Naturals</b> made only ${seen[0]}.`, 'done');
    return S;
  }
  function demoPipe() {
    const root = $('#d-pipe');
    if (!root) return;
    const pipe = $('#q-pipe'), nIn = $('#q-n');
    const labels = () => ['Naturals()', `Filter(${FILTERS[onOf($('#q-filter'))[0]][0]})`, `Map(${MAPS[onOf($('#q-map'))[0]][0]})`, `Take(${nIn.value})`, 'loop body'];
    function build() {
      pipe.innerHTML = labels().map((l, k) =>
        `<div class="st" data-k="${k}"><code class="nm">${esc(l)}</code><span class="v"></span><span class="cnt"></span></div>` +
        (k < 4 ? '<span class="arr" aria-hidden="true"><i class="fw">→</i><i class="bk">false</i></span>' : '')).join('');
    }
    const st = stepper({
      pos: $('#q-pos'), prev: $('#q-prev'), next: $('#q-step'), play: $('#q-play'), reset: $('#q-reset'),
      start: t => Math.max(0, t.findIndex(s => s.at === 4 && s.out.length === 2)), // the second value reaching the loop body
      render: s => {
        $$('.st', pipe).forEach((el, k) => {
          el.classList.toggle('on', s.at === k);
          el.classList.toggle('drop', s.kind === 'drop' && s.at === k);
          el.classList.toggle('stopped', s.back >= 0 && k > s.back && k < 4 || s.kind === 'done' && k < 4);
          $('.v', el).textContent = s.val[k] == null ? '' : s.val[k];
          $('.cnt', el).textContent = k === 4 ? `printed ${s.out.length}` : `saw ${s.seen[k]}`;
        });
        $$('.arr', pipe).forEach((el, k) => el.classList.toggle('back', s.kind === 'back' && s.back === k));
        $('#q-note').innerHTML = s.note;
        $('#q-stats').innerHTML = `<span>output <b>${s.out.join(' ') || '–'}</b></span><span>Naturals made <b>${s.seen[0]}</b></span>`;
      },
    });
    function load() { nIn.nextElementSibling.textContent = nIn.value; build(); st.load(tracePipe(onOf($('#q-filter'))[0], onOf($('#q-map'))[0], +nIn.value)); }
    chips($('#q-filter'), load); chips($('#q-map'), load);
    nIn.addEventListener('input', load);
    $('#q-reset').addEventListener('gi-reset', () => {
      for (const b of $$('#q-filter button.chip')) b.classList.toggle('on', b.dataset.v === 'even');
      for (const b of $$('#q-map button.chip')) b.classList.toggle('on', b.dataset.v === 'sq');
      nIn.value = 3; load();
    });
    load();
  }

  function go() {
    highlightGo();
    demoRun();
    demoRewrite();
    demoPull();
    demoPipe();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
