// worker.js: trains the model off the main thread, with the same model.js that recorded the runs.
// in:  {type: 'start', cfg} | {type: 'stop'}   cfg.steps sets the learning-rate schedule (as recorded); cfg.stopAt ends early
// out: {type: 'steps', from, loss: number[]}   after every slice of steps
//      {type: 'val', step, loss}              validation loss every 100 steps (on all 999 held-out names)
//      {type: 'done', ms, stopped, step, w: Float64Array}
importScripts('../tiny.gpt/data.js', 'model.js');
let stop = false;
self.onmessage = (e) => {
  const msg = e.data;
  if (msg.type === 'stop') { stop = true; return; }
  if (msg.type !== 'start') return;
  stop = false;
  const cfg = Object.assign({}, AR.CFG, msg.cfg), stopAt = Math.min(cfg.steps, cfg.stopAt || cfg.steps), data = AR.data(TG.DATA), tr = AR.trainer(cfg, data), t0 = performance.now();
  const r3 = (v) => Math.round(v * 1000) / 1000;
  self.postMessage({ type: 'val', step: 0, loss: AR.evalLoss(tr.m, data.val) });
  const slice = () => {
    const end = Math.min(stopAt, tr.step + 10), loss = [], from = tr.step + 1;
    while (tr.step < end) loss.push(r3(tr.step1().loss));
    self.postMessage({ type: 'steps', from, loss });
    if (tr.step % 100 === 0) self.postMessage({ type: 'val', step: tr.step, loss: AR.evalLoss(tr.m, data.val) });
    if (stop || tr.step >= stopAt) {
      const w = Float64Array.from(tr.m.buf);
      self.postMessage({ type: 'done', ms: performance.now() - t0, stopped: stop && tr.step < stopAt, step: tr.step, w }, [w.buffer]);
    } else setTimeout(slice, 0);
  };
  setTimeout(slice, 0);
};
