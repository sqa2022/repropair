import { fixtureServer } from './host.mjs'
import { cases } from './cases.mjs'
import { run, save } from '../src/index.mjs'
const c = cases.find((row) => row.id === Number(process.argv[2] || 1400))
if (!c) throw Error('Choose a PR number listed in bench/cases.mjs')
const srv = await fixtureServer(c.id === 1400)
try {
  const j = srv.journey(c)
  j.viewport = { width: 720, height: 470 }
  if (c.id === 1400)
    j.steps.forEach((a) => {
      a.label =
        a.action === 'press'
          ? a.value
          : {
              '.choices:not(.is-open) .choices__inner': 'Open list',
              '#apply': 'Read highlight'
            }[a.target] || a.target
    })
  if (process.argv.includes('--serve')) {
    console.log('Before:', j.before, 'After:', j.after)
    await new Promise((resolve) => process.once('SIGINT', resolve))
  } else {
    const result = await run(j, { screenshots: true })
    const dir = await save(result, 'out/pr-' + c.id + '-' + Date.now())
    console.log(
      c.id,
      'kept positions',
      result.found.kept.map((i) => i + 1),
      dir
    )
  }
} finally {
  srv.close()
}
