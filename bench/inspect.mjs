import { cases } from './cases.mjs'
import { fixtureServer } from './host.mjs'
import { launch, isolated } from '../src/browser.mjs'
import { perform, validate, readOutcome } from '../src/journey.mjs'
const server = await fixtureServer()
const browser = await launch()
try {
  for (const c of cases) {
    const j = validate(server.journey(c))
    const values = []
    for (const url of [j.before, j.after]) {
      const ctx = await isolated(browser, url, j.viewport)
      try {
        const p = await ctx.newPage()
        p.setDefaultTimeout(1800)
        p.on('pageerror', (e) => console.log('page', e.message))
        await p.goto(url)
        for (const a of j.steps) await perform(p, a, {})
        await p.waitForTimeout(150)
        values.push(await readOutcome(p, j.check))
      } catch (e) {
        values.push(e.message.slice(0, 90))
      } finally {
        await ctx.close()
      }
    }
    console.log(
      c.id,
      JSON.stringify(values),
      values[0] === c.broken && values[1] === c.fixed ? 'OK' : 'CHECK'
    )
  }
} finally {
  await browser.close()
  server.close()
}
