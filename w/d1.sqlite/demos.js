// How Cloudflare D1 works: every demo on the page.
// Uses the globals from /lib/ia/figure.js ($, $$, esc, NS, nfmt, fmtCount, PYHOOKS, reduceMotion…) and D1X from core.js.

const svgEl = (tag, attrs = {}, text) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
};
const MONO = 'JetBrains Mono, monospace';
// chip buttons, one on at a time
function chips(host, items, on, change) {
  const paint = k => { for (const b of $$('button.chip', host)) { b.classList.toggle('on', b.dataset.key === k); b.setAttribute('aria-pressed', b.dataset.key === k); } };
  for (const it of items) {
    const b = document.createElement('button');
    b.className = 'chip'; b.textContent = it.label; b.dataset.key = it.key;
    if (it.mark) b.dataset.mark = it.mark;
    b.onclick = () => { paint(it.key); change(it.key); };
    host.appendChild(b);
  }
  paint(on);
  return paint;
}
const barRow = (label, frac, val, hot, mark) => `<div class="bar-row"><span>${label}</span><div class="bar-track"><div class="bar-fill${hot ? ' hot' : ''}" style="width:${(clamp(frac, 0, 1) * 100).toFixed(2)}%"></div>${mark == null ? '' : `<div class="bar-mark" style="left:${(mark * 100).toFixed(2)}%"></div>`}</div><span class="bar-val">${val}</span></div>`;
function rowsTable(res, max = 6) {
  if (!res.columns.length) return '';
  const vals = res.values.slice(0, max);
  return `<table class="rows"><tr>${res.columns.map(c => `<th>${esc(c)}</th>`).join('')}</tr>${vals.map(r => `<tr>${r.map(v => `<td>${v === null ? '<span class="small">null</span>' : esc(v)}</td>`).join('')}</tr>`).join('')}</table>`;
}
// Start `init(SQL)` once SQLite has loaded; on failure offer a retry in the demo's readout.
function withSQL(out, init) {
  const go = () => {
    out.textContent = 'loading SQLite…';
    D1X.load().then(init, e => {
      out.innerHTML = `Could not load SQLite (${esc(e.message)}). It needs an internet connection the first time. `;
      const b = document.createElement('button'); b.textContent = 'try again'; b.onclick = go; out.appendChild(b);
    });
  };
  go();
}
const PEOPLE = ['An', 'Bình', 'Chi', 'Dung', 'Giang', 'Hoa', 'Khánh', 'Lan', 'Minh', 'Ngọc', 'Phúc', 'Quân', 'Sơn', 'Thảo', 'Vy'];
const ITEMS = ['bánh mì thịt', 'bánh mì trứng', 'bánh mì chay', 'cà phê sữa đá'];
const seedOrders = n => 'INSERT INTO orders(customer, item, qty) VALUES ' + Array.from({ length: n }, (_, i) => `('${PEOPLE[(i * 7) % 15]}','${ITEMS[(i * 5 + (i >> 2)) % 4]}',${1 + (i * 3) % 4})`).join(',');

// ---------- Demo 1: round trips ----------
(() => {
  const root = $('#trip'); if (!root) return;
  const n = $('#trip-n'), rtt = $('#trip-rtt'), q = $('#trip-q');
  const ms = v => v >= 1000 ? (v / 1000).toFixed(2) + ' s' : (v < 10 && v % 1 ? v.toFixed(1) : Math.round(v)) + ' ms';
  function draw() {
    const N = +n.value, R = +rtt.value, Q = q.value / 10;
    $('#trip-n-o').textContent = N; $('#trip-rtt-o').textContent = R + ' ms'; $('#trip-q-o').textContent = Q + ' ms';
    const work = N * Q;
    const all = [
      ['SQLite in your process', work],
      ['D1, one await at a time', N * R + work, true],
      ['D1, Promise.all (6 at once)', Math.ceil(N / 6) * R + work],
      ['D1, one batch()', R + work],
    ];
    const max = Math.max(...all.map(a => a[1]));
    $('#trip-bars').innerHTML = all.map(([l, v, hot]) => barRow(l, v / max, ms(v), hot)).join('');
    const x = all[1][1] / all[3][1];
    $('#trip-out').innerHTML = N === 1 ? 'one query, one trip: nothing to save here'
      : `one at a time: <b class="red">${N} trips</b>, ${ms(all[1][1])}. batch: <b class="teal">1 trip</b>, ${ms(all[3][1])}. That's ${x.toFixed(x < 10 ? 1 : 0)}× faster, same SQL.`;
  }
  for (const e of [n, rtt, q]) e.oninput = draw;
  draw();
})();

// ---------- Demo 2: pages and the log ----------
(() => {
  const root = $('#pages'); if (!root) return;
  const out = $('#pages-out'), sql = $('#pages-sql'), grid = $('#pages-grid'), logEl = $('#pages-log');
  const OPS = [
    ['one new order', "INSERT INTO orders(customer, item, qty) VALUES ('Bảo', 'bánh mì thịt', 2)"],
    ['change one order', 'UPDATE orders SET qty = qty + 1 WHERE id = 60'],
    ['change every order', 'UPDATE orders SET qty = qty + 1'],
    ['add an index', 'CREATE INDEX by_customer ON orders(customer)'],
    ['just read', 'SELECT customer, sum(qty) AS total FROM orders GROUP BY customer ORDER BY total DESC LIMIT 5'],
    ['delete all', 'DELETE FROM orders'],
  ];
  let SQL, st, sel = 2, base = 0;
  sql.value = OPS[0][1];
  const btns = OPS.map(([label, q]) => {
    const b = document.createElement('button'); b.textContent = label; b.disabled = true;
    b.onclick = () => { sql.value = q; run(); };
    $('#pages-chips').appendChild(b); return b;
  });
  const runBtn = $('#pages-run'), resetBtn = $('#pages-reset');
  runBtn.disabled = resetBtn.disabled = true;

  function reset() {
    if (st) st.close();
    st = new D1X.Store(SQL);
    st.run('CREATE TABLE orders(id INTEGER PRIMARY KEY, customer TEXT, item TEXT, qty INT)');
    st.run(seedOrders(120));
    base = st.head; sel = 2;
    paint([]);
    out.innerHTML = `120 orders in ${st.file.length / D1X.PAGE} pages. The log is empty: go on, change something.`;
  }
  function paint(hit) {
    const N = st.file.length / D1X.PAGE, H = new Set(hit);
    if (sel > N) sel = N;
    grid.textContent = '';
    for (let i = 1; i <= N; i++) {
      const b = document.createElement('button');
      b.className = 'pg' + (H.has(i) ? ' hit' : '') + (i === sel ? ' sel' : '');
      b.textContent = i; b.setAttribute('aria-label', `page ${i}${H.has(i) ? ', just rewritten' : ''}`);
      b.onclick = () => { sel = i; for (const x of $$('.pg', grid)) x.classList.toggle('sel', x === b); hex(); };
      grid.appendChild(b);
    }
    const ents = st.log.slice(base);
    logEl.innerHTML = ents.length ? ents.map((e, i) => `<div class="logent${i === ents.length - 1 ? ' last' : ''}">${D1X.bm(e.n)}<div class="lp">${e.pages.map(p => `<i>${p.no}</i>`).join('')}</div></div>`).join('') : '<span class="small">empty</span>';
    logEl.scrollLeft = 1e6;
    hex();
  }
  function hex() {
    $('#pages-hex-name').textContent = 'page ' + sel;
    if (!$('#pages-hex-panel').open) return;
    const at = (sel - 1) * D1X.PAGE, lines = [];
    for (let o = 0; o < D1X.PAGE; o += 16) {
      const row = [...st.file.subarray(at + o, at + o + 16)];
      lines.push(`<span class="z">${o.toString(16).padStart(4, '0')}</span>  ${row.map(b => b ? hex2(b) : '<span class="z">00</span>').join(' ')}  <span class="a">${esc(row.map(b => b > 31 && b < 127 ? String.fromCharCode(b) : '·').join(''))}</span>`);
    }
    $('#pages-hex').innerHTML = lines.join('\n');
  }
  function run() {
    let r;
    try { r = st.run(sql.value); }
    catch (e) { out.innerHTML = `<span class="red">SQLite says:</span> ${esc(e.message)}. Nothing was logged.`; return; }
    const { entry, result } = r;
    if (!entry) { paint([]); out.innerHTML = 'no page changed, so nothing goes in the log' + (result.columns.length ? rowsTable(result, 5) : ''); return; }
    paint(entry.pages.map(p => p.no));
    const N = st.file.length / D1X.PAGE, k = entry.pages.length, total = st.log.slice(base).reduce((s, e) => s + e.pages.length, 0);
    out.innerHTML = `<b class="red">${k} of ${N} pages</b> rewritten and logged as ${D1X.bm(entry.n)} (${k} KB). Log so far: ${total} KB, database: ${N} KB.`;
  }
  runBtn.onclick = run; resetBtn.onclick = reset;
  sql.addEventListener('keydown', e => { if (e.key === 'Enter' && st) run(); });
  $('#pages-hex-panel').addEventListener('toggle', () => { if (st) hex(); });
  withSQL(out, S => { SQL = S; for (const b of [...btns, runBtn, resetBtn]) b.disabled = false; reset(); });
})();

// ---------- Demo 3: quorum ----------
(() => {
  const root = $('#quorum'); if (!root) return;
  const svg = $('#quorum-svg'), out = $('#quorum-out'), go = $('#quorum-go');
  const F = [{ x: 60, y: 142, ms: 9 }, { x: 138, y: 76, ms: 4 }, { x: 250, y: 50, ms: 14 }, { x: 362, y: 76, ms: 6 }, { x: 440, y: 142, ms: 26 }].map((f, i) => ({ ...f, name: 'ABCDE'[i], on: true }));
  const DB = { x: 250, y: 222 }, SLOW = 100; // 1 ms on the wire = 100 ms on screen
  let need = 3, raf = 0, orders = 0;

  const lines = svgEl('g', { stroke: '#d8d2cc', 'stroke-width': 1.5 }), dots = svgEl('g'), nodes = svgEl('g');
  svg.append(lines, dots, nodes);
  for (const f of F) {
    f.line = svgEl('line', { x1: DB.x, y1: DB.y, x2: f.x, y2: f.y }); lines.appendChild(f.line);
    f.dot = svgEl('circle', { r: 6, visibility: 'hidden' }); dots.appendChild(f.dot);
    const g = svgEl('g', { class: 'fol', tabindex: 0, role: 'button' });
    f.c = svgEl('circle', { cx: f.x, cy: f.y, r: 24, 'stroke-width': 1.5 });
    f.t = svgEl('text', { x: f.x, y: f.y + 5, 'text-anchor': 'middle', 'font-family': MONO, 'font-size': 14 }, f.name);
    f.l = svgEl('text', { x: f.x, y: f.y - 32, 'text-anchor': 'middle', 'font-family': MONO, 'font-size': 12, fill: MUTED });
    g.append(f.c, f.t, f.l); nodes.appendChild(g); f.g = g;
    const flip = () => { f.on = !f.on; idle(); };
    g.addEventListener('click', flip);
    g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } });
  }
  nodes.appendChild(svgEl('rect', { x: DB.x - 78, y: DB.y - 22, width: 156, height: 44, rx: 8, fill: '#22272a' }));
  nodes.appendChild(svgEl('text', { x: DB.x, y: DB.y + 5, 'text-anchor': 'middle', fill: '#fff', 'font-family': MONO, 'font-size': 13 }, 'the database'));
  const gate = svgEl('text', { x: DB.x, y: DB.y + 46, 'text-anchor': 'middle', 'font-family': MONO, 'font-size': 13 }); nodes.appendChild(gate);

  function paintNode(f, acked) {
    f.c.setAttribute('fill', !f.on ? '#e6e1dc' : acked ? RED : '#fff');
    f.c.setAttribute('stroke', !f.on ? '#cfc8c1' : acked ? RED : FG);
    f.t.setAttribute('fill', !f.on ? '#aaa29a' : acked ? '#fff' : FG);
    f.l.textContent = !f.on ? 'off' : acked ? `got it, ${f.ms} ms` : '';
    f.g.setAttribute('aria-label', `follower ${f.name}, ${f.on ? 'on' : 'off'}`); f.g.setAttribute('aria-pressed', f.on);
  }
  function setGate(open, text) { gate.textContent = text; gate.setAttribute('fill', open ? TEAL : RED); }
  function idle() {
    cancelAnimationFrame(raf); go.disabled = false;
    for (const f of F) { paintNode(f, false); f.dot.setAttribute('visibility', 'hidden'); }
    gate.textContent = '';
    const up = F.filter(f => f.on).length;
    out.innerHTML = `${up} of 5 followers on, ${need} answer${need > 1 ? 's' : ''} needed. ${up >= need ? `You can lose ${up - need} more and still write.` : '<b class="red">Not enough to confirm a write.</b>'}`;
  }
  function write() {
    cancelAnimationFrame(raf); go.disabled = true; orders++;
    const live = F.filter(f => f.on).sort((a, b) => a.ms - b.ms), ok = live.length >= need, done = ok ? live[need - 1].ms : null;
    const last = Math.max(30 * (ok ? 0 : 1), ...live.map(f => f.ms));
    const frame = ms => {
      for (const f of F) {
        const p = ms / f.ms, acked = f.on && p >= 1;
        paintNode(f, acked);
        const show = f.on ? p < 1 : p < 0.5;
        f.dot.setAttribute('visibility', show ? 'visible' : 'hidden');
        if (show) {
          const k = p < 0.5 ? p * 2 : 2 - p * 2;
          f.dot.setAttribute('cx', DB.x + (f.x - DB.x) * k); f.dot.setAttribute('cy', DB.y + (f.y - DB.y) * k);
          f.dot.setAttribute('fill', p < 0.5 ? FG : RED);
        }
      }
      const n = live.filter(f => f.ms <= ms).length;
      if (ok && ms >= done) setGate(true, `gate open: reply sent at ${done} ms`); else setGate(false, `gate closed: ${n} of ${need}`);
    };
    const end = () => {
      go.disabled = false;
      const names = live.map(f => f.name);
      if (!ok) out.innerHTML = `order #${orders}: only ${live.length} of ${need} answers. <b class="red">The reply is never sent.</b> Your Worker gets an error, not a false "ok".`;
      else {
        const by = names.slice(0, need), late = names.slice(need);
        out.innerHTML = `order #${orders}: confirmed in <b class="red">${done} ms</b> by ${by.join(', ')}.` +
          (late.length ? ` ${late.length > 1 ? late.slice(0, -1).join(', ') + ' and ' + late.at(-1) : late[0]} arrived later and nobody waited.` : '') +
          (need === 1 ? ` Quick, but if ${by[0]} and the database die right after, the order may be gone.` : need === 5 ? ' You waited for the slowest one.' : '');
      }
    };
    if (reduceMotion()) { frame(last); end(); return; }
    out.textContent = `order #${orders}: the log entry is on its way…`;
    const t0 = performance.now();
    const tick = t => { const ms = Math.max(0, t - t0) / SLOW; frame(Math.min(ms, last)); if (ms < last) raf = requestAnimationFrame(tick); else end(); };
    raf = requestAnimationFrame(tick);
  }
  chips($('#quorum-need'), [1, 3, 5].map(k => ({ key: String(k), label: `${k} of 5` })), '3', k => { need = +k; idle(); });
  go.onclick = write;
  $('#quorum-reset').onclick = () => { for (const f of F) f.on = true; idle(); };
  idle();
})();

// ---------- Demo 4: Time Travel ----------
(() => {
  const root = $('#tt'); if (!root) return;
  const range = $('#tt-range'), track = $('#tt-track'), out = $('#tt-out');
  const HIST = [
    ['06:30', 'CREATE TABLE orders(id INTEGER PRIMARY KEY, customer TEXT, item TEXT, qty INT)'],
    ['06:31', seedOrders(90), "import this week's 90 orders"],
    ['08:02', "INSERT INTO orders(customer, item, qty) VALUES ('Bảo', 'bánh mì thịt', 2)"],
    ['08:40', "INSERT INTO orders(customer, item, qty) VALUES ('Chi', 'cà phê sữa đá', 1)"],
    ['09:15', 'ALTER TABLE orders ADD COLUMN paid INT'],
    ['09:16', 'UPDATE orders SET paid = 1 WHERE id <= 90'],
    ['10:12', "INSERT INTO orders(customer, item, qty) VALUES ('Dũng', 'bánh mì trứng', 3)"],
    ['11:05', "INSERT INTO orders(customer, item, qty) VALUES ('Linh', 'bánh mì chay', 1)"],
    ['11:20', 'DELETE FROM orders'],
    ['11:25', "INSERT INTO orders(customer, item, qty) VALUES ('Hà', 'bánh mì thịt', 2)"],
  ];
  const NEXT = ['Tùng', 'Mai', 'Đức', 'Yến', 'Kiên', 'Trang'];
  const btn = { restore: $('#tt-restore'), order: $('#tt-order'), reset: $('#tt-reset') };
  let SQL, st, clock, extra;
  const time = () => `${String(Math.floor(clock / 60)).padStart(2, '0')}:${String(clock % 60).padStart(2, '0')}`;
  const count = n => st.queryAt(n, 'SELECT count(*) FROM orders').result.values[0][0];
  range.disabled = true; for (const b of Object.values(btn)) b.disabled = true;

  function reset() {
    if (st) st.close();
    st = new D1X.Store(SQL); clock = 11 * 60 + 25; extra = 0;
    for (const [t, sql, label] of HIST) st.run(sql, { t, label });
    range.max = st.head; range.value = st.head;
    show();
    out.innerHTML = 'It\'s 11:25. The table has <b class="red">1 order</b>. This morning it had 94.';
  }
  function show() {
    const n = +range.value, r = st.queryAt(n, 'SELECT * FROM orders ORDER BY id DESC LIMIT 4'), e = st.log[n - 1], H = st.head;
    const x = i => H === 1 ? 0 : (i - 1) / (H - 1) * 100;
    track.innerHTML = st.snaps.filter(s => s.n).map(s => `<span class="tt-snap${s.n === r.snap ? ' used' : ''}" style="left:${x(s.n)}%" title="snapshot"></span>`).join('') +
      st.log.map(l => `<span class="tt-ev ${l.label.startsWith('DELETE') ? 'bad' : l.n > n ? 'future' : l.kind === 'restore' ? 'restore' : l.n > r.snap ? 'replay' : ''}" style="left:${x(l.n)}%" title="${esc(l.t + ' ' + l.label)}"></span>`).join('');
    const total = count(n);
    range.setAttribute('aria-valuetext', `${e.t}, ${total} orders`);
    $('#tt-now').innerHTML = `<b class="t">${e.t}</b> bookmark ${D1X.bm(n)} · just after: ${esc(e.label)}`;
    $('#tt-how').textContent = `rebuilt from ${r.snap ? `the snapshot at ${st.log[r.snap - 1].t}` : 'an empty file'}${r.entries ? ` + ${r.entries} log ${r.entries > 1 ? 'entries' : 'entry'} (${r.pages} page${r.pages > 1 ? 's' : ''})` : ', no replay needed'}`;
    $('#tt-rows').innerHTML = r.result.columns.length ? rowsTable(r.result, 4) + `<div class="small mono tt-total">${total} order${total > 1 ? 's' : ''} in total, newest first</div>` : '<p class="small mono">the table exists, with 0 orders</p>';
    btn.restore.disabled = n === H;
  }
  range.oninput = show;
  btn.restore.onclick = () => {
    const n = +range.value, undo = st.head, from = st.log[n - 1].t;
    clock += 2;
    const had = st.queryAt(undo, "SELECT count(*) FROM sqlite_master WHERE name = 'orders'").result.values[0][0] ? new Set(st.queryAt(undo, "SELECT customer || '/' || id FROM orders").result.values.map(r => r[0])) : new Set();
    const e = st.restore(n, time());
    if (!e) { out.textContent = 'The database already looks exactly like that: nothing to do.'; clock -= 2; return; }
    range.max = st.head; range.value = st.head; show();
    const now = new Set(st.queryAt(st.head, "SELECT customer || '/' || id FROM orders").result.values.map(r => r[0]));
    const lost = [...had].filter(k => !now.has(k)).map(k => k.split('/')[0]);
    out.innerHTML = `Restored to ${from}: <b class="teal">${now.size} order${now.size === 1 ? '' : 's'}</b>.` + (lost.length ? ` <b class="red">Gone: ${lost.length > 4 ? lost.length + ' newer orders' : lost.map(esc).join(', ')}</b>, not there yet at that moment.` : '') + ` To undo, restore to ${D1X.bm(undo)}: the old history is still there.`;
  };
  btn.order.onclick = () => {
    clock += 3; const who = NEXT[extra++ % NEXT.length];
    try { st.run(`INSERT INTO orders(customer, item, qty) VALUES ('${who}', '${ITEMS[extra % 4]}', 1)`, { t: time() }); }
    catch (e) { out.innerHTML = `<span class="red">SQLite says:</span> ${esc(e.message)}`; return; }
    range.max = st.head; range.value = st.head; show();
    out.innerHTML = `${who} ordered at ${time()}. One more entry in the log.`;
  };
  btn.reset.onclick = reset;
  withSQL(out, S => { SQL = S; range.disabled = false; for (const b of Object.values(btn)) b.disabled = false; reset(); });

  const toHex = a => Array.from(a, hex2).join('');
  PYHOOKS.tt = {
    inject: () => {
      if (!st) return { snapshot: '', log: [], page_size: D1X.PAGE, stop_at: 0 };
      return {
        snapshot: toHex(st.snaps[0].file), page_size: D1X.PAGE, stop_at: +range.value,
        log: st.log.map(e => ({ n: e.n, t: e.t, label: e.label, size: e.size, pages: e.pages.map(p => ({ no: p.no, data: toHex(p.data) })) })),
      };
    },
  };
})();

// ---------- Demo 5: migrations ----------
(() => {
  const root = $('#mig'); if (!root) return;
  const out = $('#mig-out'), fix = $('#mig-fix');
  const FILES = [
    ['0001_customers.sql', 'CREATE TABLE customers(id INTEGER PRIMARY KEY, name TEXT)'],
    ['0002_phone.sql', 'ALTER TABLE customers ADD COLUMN phone TEXT'],
    ['0003_points.sql', 'ALTER TABLE customers ADD COLUMN points INT DEFAULT 0'],
    ['0004_unique_phone.sql', 'CREATE UNIQUE INDEX one_phone ON customers(phone)'],
  ];
  const CLEAN = 'DELETE FROM customers WHERE id NOT IN (SELECT min(id) FROM customers GROUP BY phone)';
  const text = i => i === 3 && fix.checked ? `${CLEAN}; ${FILES[3][1]}` : FILES[i][1];
  // same shape as the table wrangler creates
  const TABLE = 'CREATE TABLE d1_migrations(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)';
  const PEOPLE_IN = {
    local: [['Alice', '0901'], ['Bảo', '0902']],
    prod: [['Bảo', '0935 111'], ['Chi', '0905 222'], ['Hà', '0914 333'], ['Bảo (again)', '0935 111']],
  };
  let SQL, dbs = {}, failed = {};
  const goBtn = { local: $('#mig-local-go'), prod: $('#mig-prod-go') };
  const q = (w, sql) => D1X.rows(dbs[w].db.exec(sql)).values;
  const applied = w => q(w, 'SELECT name FROM d1_migrations ORDER BY id').map(r => r[0]);

  function runOne(w, i) { dbs[w].run(`${text(i)}; INSERT INTO d1_migrations(name) VALUES ('${FILES[i][0]}')`); }
  function reset() {
    for (const s of Object.values(dbs)) s.close();
    dbs = { local: new D1X.Store(SQL), prod: new D1X.Store(SQL) }; failed = {}; fix.checked = false;
    for (const w of ['local', 'prod']) {
      dbs[w].run(TABLE); runOne(w, 0); runOne(w, 1);
      dbs[w].run('INSERT INTO customers(name, phone) VALUES ' + PEOPLE_IN[w].map(([n, p]) => `('${n}','${p}')`).join(','));
    }
    paint();
    out.textContent = 'Both databases are at 0002. Two files are waiting.';
  }
  function paint() {
    $('#mig-files').innerHTML = FILES.map((f, i) => `<div class="mig-file"><b>${f[0]}</b> <span>${esc(text(i))}</span></div>`).join('');
    if (!dbs.local) return;
    for (const w of ['local', 'prod']) {
      const done = applied(w), cols = q(w, "SELECT name FROM pragma_table_info('customers')").map(r => r[0]), n = q(w, 'SELECT count(*) FROM customers')[0][0];
      $('#mig-' + w).innerHTML = `<div class="mig-cols">customers(${cols.join(', ')}) · ${n} rows</div><div class="mig-list">${FILES.map(f => done.includes(f[0]) ? `<div>✓ ${f[0]}</div>` : failed[w] === f[0] ? `<div class="bad">✗ ${f[0]}</div>` : `<div class="todo-m">· ${f[0]}</div>`).join('')}</div>`;
    }
  }
  function apply(w) {
    const where = w === 'local' ? 'local' : 'production', done = applied(w), todo = FILES.map((f, i) => i).filter(i => !done.includes(FILES[i][0]));
    if (!todo.length) { out.textContent = `${where}: nothing to apply. Every name is already in d1_migrations.`; return; }
    failed[w] = null; const ok = [];
    for (const i of todo) {
      try { runOne(w, i); ok.push(FILES[i][0].slice(0, 4)); }
      catch (e) {
        failed[w] = FILES[i][0]; paint();
        out.innerHTML = `${where}: ${ok.length ? `applied ${ok.join(', ')}, then ` : ''}<b class="red">${FILES[i][0].slice(0, 4)} failed: ${esc(e.message)}</b>. It was rolled back; the ones before it stay. ${w === 'prod' ? 'Two rows share a phone number, and only production has them.' : ''}`;
        return;
      }
    }
    paint();
    out.innerHTML = `${where}: applied ${ok.join(', ')}. ` + (w === 'prod' ? '<b class="teal">Production is up to date.</b> One duplicate customer was removed on the way: hopefully on purpose.' : 'All green. Ship it?');
  }
  fix.onchange = () => {
    paint();
    if (dbs.local && fix.checked && applied('local').length === 4) out.textContent = 'You just edited a file that local has already run. Local won\'t run it again: D1 only compares names. Harmless here, since production hasn\'t run it yet. After production has, write 0005 instead.';
  };
  goBtn.local.onclick = () => apply('local'); goBtn.prod.onclick = () => apply('prod'); $('#mig-reset').onclick = reset;
  const all = [goBtn.local, goBtn.prod, $('#mig-reset'), fix];
  for (const b of all) b.disabled = true;
  paint();
  withSQL(out, S => { SQL = S; for (const b of all) b.disabled = false; reset(); });
})();

// ---------- Demo 6: read replicas ----------
(() => {
  const root = $('#rep'); if (!root) return;
  const svg = $('#rep-svg'), lagIn = $('#rep-lag'), out = $('#rep-out');
  const NEAR = 5, FAR = 80, CONFIRM = 8, END = 640; // one-way ms: customer to Paris, Paris to Singapore; time to confirm
  const MODES = {
    primary: { label: 'no session', code: 'await env.DB.prepare("SELECT …").all();' },
    stale: { label: 'forgets', code: '// every request starts from scratch: "any copy will do"\nenv.DB.withSession("first-unconstrained")' },
    carry: { label: 'carries the bookmark', code: '// the bookmark from the write came back with this request\nenv.DB.withSession(request.headers.get("x-d1-bookmark"))' },
    first: { label: 'first-primary', code: '// first query to the primary, later ones may use the replica\nenv.DB.withSession("first-primary")' },
  };
  let mode = 'primary';
  function sim() {
    const lag = +lagIn.value, commit = NEAR + FAR + CONFIRM, log = commit + lag, back = commit + FAR + NEAR, at = back + NEAR;
    if (mode === 'primary' || mode === 'first') return { lag, commit, log, back, at, far: true, fresh: true, wait: 0, end: at + 2 * FAR + NEAR };
    const wait = mode === 'carry' ? Math.max(0, log - at) : 0;
    return { lag, commit, log, back, at, far: false, fresh: at + wait >= log, wait, end: at + wait + NEAR };
  }
  function draw() {
    const s = sim(), W = Math.max(300, svg.parentElement.clientWidth), H = 250, L = 12, R = 12;
    const x = t => L + t / END * (W - L - R), Y = { you: 44, rep: 128, pri: 212 };
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('height', H); svg.textContent = '';
    const txt = (X, y, t, a = {}) => svg.appendChild(svgEl('text', { x: X, y, 'font-family': MONO, 'font-size': 12, fill: MUTED, stroke: '#fff', 'stroke-width': 4, 'paint-order': 'stroke', ...a }, t));
    for (const y of Object.values(Y)) svg.appendChild(svgEl('line', { x1: L, x2: W - R, y1: y, y2: y, stroke: '#d8d2cc', 'stroke-width': 1.5 }));
    // before / after the log entry reaches the replica
    svg.appendChild(svgEl('rect', { x: x(s.log), y: Y.rep - 5, width: Math.max(0, W - R - x(s.log)), height: 10, fill: TEAL, opacity: 0.35 }));
    svg.appendChild(svgEl('rect', { x: x(s.commit), y: Y.pri - 5, width: W - R - x(s.commit), height: 10, fill: TEAL, opacity: 0.35 }));
    const path = (pts, c, dash) => svg.appendChild(svgEl('polyline', { points: pts.map(([t, l]) => `${x(t)},${Y[l]}`).join(' '), fill: 'none', stroke: c, 'stroke-width': 2, 'stroke-linejoin': 'round', ...(dash ? { 'stroke-dasharray': '5 4' } : {}) }));
    const dot = (t, l, c, r = 4.5) => svg.appendChild(svgEl('circle', { cx: x(t), cy: Y[l], r, fill: c }));
    path([[s.commit, 'pri'], [s.log, 'rep']], TEAL, true);
    path([[0, 'you'], [NEAR, 'rep'], [NEAR + FAR, 'pri'], [s.commit, 'pri'], [s.commit + FAR, 'rep'], [s.back, 'you']], FG);
    if (s.far) path([[s.back, 'you'], [s.at, 'rep'], [s.at + FAR, 'pri'], [s.at + 2 * FAR, 'rep'], [s.end, 'you']], RED);
    else path([[s.back, 'you'], [s.at, 'rep'], [s.at + s.wait, 'rep'], [s.end, 'you']], RED);
    dot(0, 'you', FG); dot(s.commit, 'pri', FG); dot(s.log, 'rep', TEAL); dot(s.back, 'you', RED); dot(s.end, 'you', RED);
    for (const [l, name] of [['you', 'Linh, Paris'], ['rep', 'replica, Paris'], ['pri', 'primary, Singapore']]) txt(W - R, Y[l] - 12, name, { 'text-anchor': 'end', fill: FG });
    txt(x(s.commit / 2) + 4, Y.you - 7, 'order', { 'text-anchor': 'middle' });
    txt(x((s.back + s.end) / 2), Y.you - 7, 'read', { 'text-anchor': 'middle', fill: RED });
    txt(x(s.log) + 5, Y.rep + 21, 'log arrives', { fill: TEAL });
    $('#rep-lag-o').textContent = s.lag + ' ms';
    const took = s.end - s.back;
    out.innerHTML = `the read took <b>${took} ms</b> and came from the ${s.far ? 'primary' : 'replica'}${s.wait ? ` (${s.wait} ms of it waiting for the log)` : ''}. ` +
      (s.fresh ? '<b class="teal">✓ Linh sees the order.</b>' : '<b class="red">✗ "You have no orders."</b> The log entry was still on its way.') +
      (mode === 'primary' ? ' Always right, always the long way.' : mode === 'first' ? ' Use it when a page must start from the very latest data.' : mode === 'stale' && s.fresh ? ' This time. The log won the race.' : '');
    $('#rep-code').textContent = MODES[mode].code;
  }
  chips($('#rep-mode'), Object.entries(MODES).map(([key, m]) => ({ key, label: m.label })), mode, k => { mode = k; draw(); });
  lagIn.oninput = draw;
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(draw, 100); });
  draw();
})();

// ---------- Demo 7: will it run on D1? ----------
// `reply` is what D1 answered locally (Miniflare 5.20261127 with workerd, compatibility date 2026-08-01).
(() => {
  const root = $('#compat'); if (!root) return;
  const AUTH = 'not authorized: SQLITE_AUTH';
  const T = [
    { k: 'BEGIN', m: '✗', sql: 'BEGIN;\nUPDATE stock SET qty = qty - 1 WHERE item = \'thịt\';\nCOMMIT;', lite: 'Opens a transaction and holds it until you commit.', reply: 'To execute a transaction, please use the state.storage.transaction() or state.storage.transactionSync() APIs instead of the SQL BEGIN TRANSACTION or SAVEPOINT statements.', do: 'Use batch(), or one UPDATE … WHERE … RETURNING. (The message is written for Durable Objects; those two APIs don\'t exist in D1.)' },
    { k: 'ATTACH', m: '✗', sql: "ATTACH DATABASE 'archive.db' AS archive;", lite: 'Opens a second file, so you can join across both.', reply: AUTH, do: 'Query both databases from the Worker and join in code, or keep the tables together.' },
    { k: 'journal_mode', m: '✗', sql: 'PRAGMA journal_mode = DELETE;', lite: 'Switches off write-ahead logging.', reply: AUTH, do: 'Nothing: the log is what D1 is made of. The same goes for synchronous, cache_size, busy_timeout and page_size.' },
    { k: 'user_version', m: '✗', sql: 'PRAGMA user_version = 3;', lite: 'Stores one integer in the file header. Many apps count migrations with it.', reply: AUTH, do: 'Use D1 migrations, or a small table of your own.' },
    { k: 'foreign_keys', m: '~', sql: 'PRAGMA foreign_keys = off;', lite: 'Stops checking foreign keys on this connection.', reply: 'ok (no error)', do: 'Accepted and ignored: D1 runs every query inside a transaction, where SQLite doesn\'t let this setting change. Use PRAGMA defer_foreign_keys = on to postpone the check to the end of a batch or migration.' },
    { k: 'FTS5', m: '✓', sql: 'CREATE VIRTUAL TABLE menu_search USING fts5(name, description);', lite: 'Full-text search, if compiled in.', reply: 'ok', do: 'Go ahead. Remember that a database with an FTS5 table can\'t be exported.' },
    { k: 'R*Tree', m: '~', sql: 'CREATE VIRTUAL TABLE shops USING rtree(id, minX, maxX, minY, maxY);', lite: 'Fast "what\'s inside this box" searches, if compiled in.', reply: 'ok', do: 'It works locally, but D1\'s docs don\'t list it, and older local versions refused it. Try it on a deployed database before you count on it. The safe choice is a geohash or grid cell in a normal indexed column.' },
    { k: 'load_extension', m: '✗', sql: "SELECT load_extension('vec0');", lite: 'Loads native code, once your program allows it.', reply: 'not authorized: SQLITE_ERROR', do: 'For vectors, Cloudflare has a separate product, Vectorize.' },
    { k: 'JSON', m: '✓', sql: "SELECT json_extract('{\"qty\": 2}', '$.qty');", lite: 'Reads inside JSON text.', reply: '2', do: 'Go ahead. Add a generated column and an index if you filter on it often.' },
    { k: 'TEMP TABLE', m: '✗', sql: 'CREATE TEMP TABLE picked(id INT);', lite: 'A scratch table that disappears with the connection.', reply: AUTH, do: 'Use a WITH clause. There\'s no connection for it to live in.' },
    { k: 'VACUUM', m: '✗', sql: 'VACUUM;', lite: 'Rebuilds the file and gives back the free space.', reply: 'cannot VACUUM from within a transaction: SQLITE_ERROR', do: 'Leave it. SQLite reuses the free pages for new rows.' },
    { k: 'big integers', m: '~', sql: 'SELECT 9007199254740993;', lite: '9007199254740993', reply: '9007199254740992', do: 'The value passes through a JavaScript number, which rounds it. Store big IDs as TEXT.' },
    { k: '101 columns', m: '✗', sql: 'CREATE TABLE wide(c1, c2, c3, … c101);', lite: 'Fine: the default limit is 2,000.', reply: 'too many columns on wide: SQLITE_ERROR', do: 'The limit is 100. Put the rarely used ones in a JSON column.' },
    { k: 'long LIKE', m: '✗', sql: "SELECT * FROM menu WHERE name LIKE '%…more than 50 bytes…%';", lite: 'Fine: the default limit is 50,000 bytes.', reply: 'LIKE or GLOB pattern too complex: SQLITE_ERROR', do: 'Check the length first, or use FTS5. Vietnamese letters take 2 or 3 bytes each, so 50 bytes comes sooner than you think.' },
    { k: 'recursive WITH', m: '✓', sql: 'WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM c WHERE x < 5)\nSELECT sum(x) FROM c;', lite: '15', reply: '15', do: 'Go ahead. Window functions, triggers, views and STRICT tables work too.' },
  ];
  const show = k => {
    const t = T.find(x => x.k === k);
    $('#compat-card').innerHTML = `<div class="cp"><pre><code>${esc(t.sql)}</code></pre><dl><dt>plain SQLite</dt><dd>${esc(t.lite)}</dd><dt>D1 replied</dt><dd class="reply${t.m === '✗' ? ' no' : ''}">${esc(t.reply)}</dd><dt>so</dt><dd>${esc(t.do)}</dd></dl></div>`;
  };
  chips($('#compat-chips'), T.map(t => ({ key: t.k, label: t.k, mark: t.m })), 'BEGIN', show);
  show('BEGIN');
})();

// ---------- Demo 8: the meter ----------
(() => {
  const root = $('#meter'); if (!root) return;
  const rowsIn = $('#meter-rows'), qIn = $('#meter-q');
  const FREE = 5e6, INCL = 25e9, PER_M = 0.001; // free rows read per day; paid: included per month, $ per extra million
  let ix = 'off';
  const nice = v => +(10 ** v).toPrecision(2);
  const usd = v => v < 1 ? '$' + v.toFixed(2) : '$' + nfmt(v);
  function draw() {
    const rows = nice(+rowsIn.value), q = nice(+qIn.value);
    $('#meter-rows-o').textContent = fmtCount(rows); $('#meter-q-o').textContent = fmtCount(q);
    const cost = per => { const day = per * q, over = Math.max(0, day * 30 - INCL); return { per, day, usd: over / 1e6 * PER_M }; };
    const scan = cost(rows), seek = cost(2), c = ix === 'on' ? seek : scan;
    const lg = v => Math.log10(Math.max(1, v)) / 14;
    $('#meter-bars').innerHTML = barRow('rows read per lookup', lg(c.per), fmtCount(c.per), ix === 'off') + barRow('rows read per day', lg(c.day), fmtCount(c.day), c.day > FREE, lg(FREE));
    const fit = Math.floor(FREE / c.per);
    $('#meter-out').innerHTML = `free plan (dashed line, 5M rows a day): room for <b>${fmtCount(fit)}</b> lookups, ` +
      (c.day > FREE ? `<b class="red">you need ${fmtCount(q)}</b>` : '<b class="teal">you\'re fine</b>') +
      `<br>paid plan, extra for reads: <b class="${c.usd ? 'red' : 'teal'}">${usd(c.usd)}</b> a month${c.usd ? '' : ' (within the 25B included)'}` +
      (ix === 'off' && scan.usd > 0 ? `, or ${usd(seek.usd)} with an index` : '');
  }
  chips($('#meter-ix'), [{ key: 'off', label: 'no index' }, { key: 'on', label: 'index on phone' }], ix, k => { ix = k; draw(); });
  rowsIn.oninput = draw; qIn.oninput = draw;
  draw();
})();
