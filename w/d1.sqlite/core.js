// A tiny version of D1's storage idea: real SQLite, plus a log of the pages each commit changed.
// SQLite is sql.js (the official C code compiled to WebAssembly). Everything around it is this file.
const D1X = (() => {
  const CDN = 'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.13.0/';
  const PAGE = 1024; // bytes; SQLite's default is 4096, smaller pages make the pictures more interesting

  let loading = null;
  function load() {
    if (!loading) {
      loading = new Promise((ok, fail) => {
        const s = document.createElement('script');
        s.src = CDN + 'sql-wasm.js';
        s.onload = () => window.initSqlJs({ locateFile: f => CDN + f }).then(ok, fail);
        s.onerror = () => fail(new Error('could not download SQLite'));
        document.head.appendChild(s);
      });
      loading.catch(() => { loading = null; }); // so the next call tries again
    }
    return loading;
  }

  // Bytes of the header (page 1) that a rollback-journal database bumps on every commit and a WAL database doesn't.
  const counter = i => (i >= 24 && i < 28) || (i >= 92 && i < 100);
  // The pages of `next` that differ from `prev`: what a write-ahead log would record for this commit.
  function changedPages(prev, next) {
    const out = [];
    for (let at = 0, no = 1; at < next.length; at += PAGE, no++) {
      let diff = at >= prev.length;
      for (let i = at; !diff && i < at + PAGE; i++) if (next[i] !== prev[i] && !counter(i)) diff = true;
      if (diff) out.push({ no, data: next.slice(at, at + PAGE) });
    }
    return out;
  }

  const bm = n => '000000' + n.toString(16).padStart(2, '0'); // sorts as text, like a real bookmark
  const rows = res => res.length ? res[res.length - 1] : { columns: [], values: [] };

  class Store {
    constructor(SQL) {
      this.SQL = SQL;
      this.db = new SQL.Database();
      this.db.run(`PRAGMA page_size=${PAGE}`);
      this.db.run('VACUUM');
      this.file = this.db.export();
      this.log = [];                                  // one entry per commit: { n, label, t, pages, size }
      this.snaps = [{ n: 0, file: this.file }];       // full copies of the file
      this.sinceSnap = 0;                             // bytes logged since the last snapshot
    }
    get head() { return this.log.length; }
    // Run SQL as one transaction. Returns { result, entry }; entry is null when nothing changed.
    run(sql, { label = sql, t = '' } = {}) {
      let result;
      this.db.run('BEGIN');
      try { result = rows(this.db.exec(sql)); this.db.run('COMMIT'); }
      catch (e) { try { this.db.run('ROLLBACK'); } catch (e2) { /* already rolled back */ } throw e; }
      return { result, entry: this.commit(this.db.export(), label, t) };
    }
    commit(next, label, t, kind = 'sql') {
      const pages = changedPages(this.file, next);
      if (!pages.length && next.length === this.file.length) return null;
      this.file = next;
      const entry = { n: this.log.length + 1, label, t, pages, size: next.length, kind };
      this.log.push(entry);
      this.sinceSnap += pages.length * PAGE;
      // the Storage Relay Service rule: snapshot once the log since the last one outgrows the database
      if (this.sinceSnap > next.length) { this.snaps.push({ n: entry.n, file: next }); this.sinceSnap = 0; }
      return entry;
    }
    // The database file as it was right after commit n: nearest snapshot, then replay the log and stop at n.
    rebuild(n) {
      const snap = this.snaps.filter(s => s.n <= n).pop();
      let file = snap.file.slice(), pages = 0;
      for (const e of this.log.slice(snap.n, n)) {
        const next = new Uint8Array(e.size);
        next.set(file.subarray(0, Math.min(file.length, e.size)));
        for (const p of e.pages) next.set(p.data, (p.no - 1) * PAGE);
        file = next; pages += e.pages.length;
      }
      return { file, snap: snap.n, entries: n - snap.n, pages };
    }
    // Query the database as of commit n, by opening the rebuilt file with SQLite.
    queryAt(n, sql) {
      const r = this.rebuild(n), db = new this.SQL.Database(r.file);
      try { return { ...r, result: rows(db.exec(sql)) }; } finally { db.close(); }
    }
    // Overwrite the live database with an old state. History isn't erased: the restore is one more commit.
    restore(n, t) {
      const { file } = this.rebuild(n);
      this.db.close();
      this.db = new this.SQL.Database(file);
      return this.commit(this.db.export(), `restore to ${bm(n)}`, t, 'restore');
    }
    close() { this.db.close(); }
  }
  return { load, Store, PAGE, bm, rows };
})();
if (typeof module !== 'undefined') module.exports = D1X;
