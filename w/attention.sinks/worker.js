// worker.js: measures the slow things (all 999 validation names) off the main thread.
// Same files as the page: tiny.gpt's model code, data and weights, this page's engine and retrained models.
importScripts('../tiny.gpt/kit.js', '../tiny.gpt/tokenizer.js', '../tiny.gpt/safetensors.js', '../tiny.gpt/model.js', '../tiny.gpt/data.js', 'engine.js');

const models = {};
function model(k) {
  if (!models[k]) {
    if (k === 'orig') { importScripts('../tiny.gpt/pretrained.js'); models[k] = AS.load(TG.PRETRAINED_B64); }
    else { if (!AS.MODELS_B64) importScripts('models.js'); models[k] = AS.load(AS.MODELS_B64[k]); }
  }
  return models[k];
}

// loss over every validation name, posting progress every 100 names
function loss(M, o, id) {
  const val = TG.DATA.val;
  let s = 0, n = 0;
  for (let r = 0; r < val.length; r++) {
    const [ti, name] = val[r];
    const out = AS.score(M, AS.encode(M.vocab, ti, name), o);
    for (const v of out.surprise) { s += v; n++; }
    if (r % 100 === 99) postMessage({ id, progress: (r + 1) / val.length });
  }
  return s / n;
}

onmessage = (e) => {
  const { id, job, k, o } = e.data;
  try {
    const M = model(k);
    if (job === 'loss') postMessage({ id, result: loss(M, o, id) });
    else if (job === 'shares') postMessage({ id, result: AS.shares(M, TG.DATA.val) });
    else throw new Error('unknown job ' + job);
  } catch (err) {
    postMessage({ id, error: String(err && err.message || err) });
  }
};
