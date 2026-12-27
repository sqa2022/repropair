import { mkdir, writeFile } from 'node:fs/promises'
import { cases } from './cases.mjs'
import { fixtureServer } from './host.mjs'
import { launch, run } from '../src/browser.mjs'

const server = await fixtureServer()
const browser = await launch()
const opts = { confirm: 3, repeat: 1, timeout: 700, settle: 100, observe: 280 }
const dir = new URL('../out/bench/', import.meta.url)
await mkdir(dir, { recursive: true })
const results = []
async function one(c) {
  const journey = server.journey(c)
  for (const strategy of ['chunks', 'linear', 'tail']) {
    const r = await run(journey, { browser, ...opts, strategy })
    const entry = {
      repo: c.repo,
      pr: c.id,
      title: c.title,
      versions: c.versions,
      input: c.steps.length,
      strategy,
      kept: r.found.kept.map((i) => i + 1),
      trials: r.found.trials,
      probes: r.found.probes,
      contexts: r.opens,
      elapsedMs: r.elapsedMs,
      confirm: r.confirm,
      limited: r.found.limited,
      statusCounts: r.found.counts,
      browser: r.version
    }
    console.log(c.id, strategy, entry.input, '->', entry.kept, entry.contexts, 'contexts')
    await writeFile(
      new URL(c.id + '-' + strategy + '.json', dir),
      JSON.stringify({ entry, history: r.found.history }, null, 2)
    )
    results.push(entry)
  }
}
const queue = [...cases]
async function worker() {
  while (queue.length) {
    const c = queue.shift()
    try {
      await one(c)
    } catch (e) {
      console.error(c.id, e.message)
      process.exitCode = 1
    }
  }
}
try {
  await Promise.all([worker(), worker()])
  results.sort((a, b) => a.pr - b.pr || a.strategy.localeCompare(b.strategy))
  await writeFile(new URL('results.json', dir), JSON.stringify({ opts, results }, null, 2) + '\n')
} finally {
  await browser.close()
  server.close()
}
