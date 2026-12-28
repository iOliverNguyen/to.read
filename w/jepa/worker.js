// worker.js: trains one JEPA off the main thread, with the same core.js the page draws with.
// in:  { type: 'start', id, cfg, max, pace, resume, w, step } | { type: 'stop' }     pace: start slowly, so the first steps can be watched
// resume: carry on with the paused model, so Adam, the EMA teacher and the random movies continue where they were
// out: { type: 'snap', id, step, pl, sr, w: Float32Array, done }    all the weights, about 30 times a second
importScripts('core.js');
let run = 0, S = null;
self.onmessage = (e) => {
  const msg = e.data, me = ++run;
  if (msg.type !== 'start') return;
  if (!msg.resume || !S) {
    S = JP.model(msg.cfg);
    if (msg.w) JP.load(S, msg.w);
    S.step = msg.step || 0;
  }
  const slice = () => {
    if (me !== run) return;
    const t0 = performance.now(), want = msg.pace ? 1 + Math.floor(S.step / 40) : 1e9;
    for (let k = 0; k < want && S.step < msg.max && performance.now() - t0 < 28; k++) S.train(1);
    const w = JP.dump(S), done = S.step >= msg.max;
    self.postMessage({ type: 'snap', id: msg.id, step: S.step, pl: S.pl, sr: S.sr, w, done }, [w.buffer]);
    if (!done) setTimeout(slice, msg.pace ? Math.max(0, 33 - (performance.now() - t0)) : 0);
  };
  slice();
};
