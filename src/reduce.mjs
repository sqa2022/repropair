// Keep positions, not action values. Two identical clicks can have different effects.
export async function reduce(
  length,
  probe,
  { strategy = 'chunks', budget = 200, repeat = 2, onTrial } = {}
) {
  if (!Number.isInteger(length) || length < 0 || length > 500) throw Error('Expected 0–500 steps')
  if (!['chunks', 'linear', 'tail'].includes(strategy)) throw Error('Use chunks, tail or linear')
  if (!Number.isInteger(budget) || budget < 1 || !Number.isInteger(repeat) || repeat < 1)
    throw Error('Invalid search limits')
  const cache = new Map()
  const history = []
  let hits = 0
  let limited = false
  let current = Array.from({ length }, (_, i) => i)
  async function trial(ids) {
    const key = ids.join(',')
    if (cache.has(key)) {
      hits++
      return cache.get(key)
    }
    if (history.length >= budget) {
      limited = true
      return false
    }
    const observations = []
    for (let i = 0; i < repeat; i++) {
      const state = await probe(ids)
      observations.push(state)
      if (state !== 'match') break
    }
    const status = new Set(observations).size > 1 ? 'unstable' : observations[0]
    history.push({ ids, status, runs: observations.length, observations })
    onTrial?.({ trial: history.length, length: ids.length, status })
    cache.set(key, status === 'match')
    return status === 'match'
  }
  if (!(await trial(current))) {
    const failure = history[0]
    throw Object.assign(
      Error(
        'Original journey rejected (' +
          failure.status +
          '). Check the two URLs, steps and expected outcomes.'
      ),
      { state: failure.status, observations: failure.observations }
    )
  }
  if (length && (await trial([]))) current = []
  // Agent exploration often comes first. Probe short suffixes, but do not
  // assume monotonicity: a rejected prefix cut never rules out another cut.
  if (strategy === 'tail') {
    for (let size = 1; size < current.length && !limited; size *= 2) {
      const suffix = current.slice(-size)
      if (await trial(suffix)) {
        current = suffix
        break
      }
    }
  }
  // Try deleting whole contiguous blocks before spending browser runs on singletons.
  let granularity = 2
  while (strategy !== 'linear' && current.length > 2 && !limited) {
    const width = Math.ceil(current.length / granularity)
    if (width <= 1) break
    let changed = false
    for (let start = 0; start < current.length && !limited; start += width) {
      const next = current.slice(0, start).concat(current.slice(start + width))
      if (await trial(next)) {
        current = next
        granularity = Math.max(2, granularity - 1)
        changed = true
        break
      }
    }
    if (!changed) granularity = Math.min(current.length, granularity * 2)
  }
  // A later deletion can make a previously indispensable action redundant.
  for (let i = 0; i < current.length && !limited; ) {
    const next = current.filter((_, j) => j !== i)
    if (await trial(next)) {
      current = next
      i = 0
    } else i++
  }
  const counts = {}
  for (const { status } of history) counts[status] = (counts[status] ?? 0) + 1
  return {
    kept: current,
    history,
    counts,
    hits,
    limited,
    strategy,
    trials: history.length,
    probes: history.reduce((n, h) => n + h.runs, 0)
  }
}
