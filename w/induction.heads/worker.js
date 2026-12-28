// worker.js: trains the model off the main thread, with the same model.js the recorded run used.
// in:  {type: 'start', seed, steps} | {type: 'stop'}
// out: {type: 'steps', from, loss: number[], copy: number[]}  every few steps
//      {type: 'snap', step, w: Float32Array, m: {prev, ind, fresh, copyLoss, acc}}  every 20 steps (and step 0)
//      {type: 'done', ms, stopped}
importScripts('model.js');
let stop = false;
self.onmessage = (e) => {
  const msg = e.data;
  if (msg.type === 'stop') { stop = true; return; }
  if (msg.type !== 'start') return;
  stop = false;
  const cfg = Object.assign({}, IH.CFG, { seed: msg.seed, steps: msg.steps });
  const tr = IH.trainer(cfg), probes = IH.probeSet(cfg), EVERY = 20, t0 = performance.now();
  const snap = () => {
    const M = IH.measure(tr.m, probes), r3 = (v) => Math.round(v * 1000) / 1000;
    const w = Float32Array.from(tr.m.buf);
    self.postMessage({ type: 'snap', step: tr.step, w, m: { prev: r3(M.prev[0][0]), ind: r3(M.ind[1][0]), fresh: r3(M.lossFresh), copyLoss: r3(M.lossCopy), acc: r3(M.copyAcc) } }, [w.buffer]);
  };
  snap();
  let loss = [], copy = [], from = 1;
  const flush = () => { if (loss.length) self.postMessage({ type: 'steps', from, loss, copy }); from += loss.length; loss = []; copy = []; };
  // train in slices so a 'stop' message can get in between
  const slice = () => {
    const end = Math.min(cfg.steps, tr.step + EVERY);
    while (tr.step < end) {
      const o = tr.step1();
      loss.push(Math.round(o.loss * 1000) / 1000); copy.push(Math.round(o.copy * 1000) / 1000);
    }
    flush(); snap();
    if (stop || tr.step >= cfg.steps) self.postMessage({ type: 'done', ms: performance.now() - t0, stopped: stop && tr.step < cfg.steps });
    else setTimeout(slice, 0);
  };
  setTimeout(slice, 0);
};
