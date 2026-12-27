// A placement control, independent of Chromium timings. All other actions are
// irrelevant by construction. Use this to see the search bias, not app speed.
import { reduce } from '../src/reduce.mjs'
const samples = {
  early: [0, 1],
  late: [62, 63],
  ends: [0, 63],
  middle: [31, 32],
  sparse: [1, 9, 20, 47, 61],
  dense: Array.from({ length: 64 }, (_, i) => i)
}
const results = []
for (const [placement, required] of Object.entries(samples)) {
  for (const strategy of ['linear', 'chunks', 'tail']) {
    const r = await reduce(
      64,
      (ids) => (required.every((x) => ids.includes(x)) ? 'match' : 'different'),
      { strategy, budget: 10000, repeat: 1 }
    )
    if (r.limited || String(r.kept) !== String(required)) throw Error('Incorrect result')
    results.push({ placement, strategy, trials: r.trials, retained: r.kept.length })
  }
}
console.log(JSON.stringify(results, null, 2))
