import { isolated } from './browser.mjs'
import { localURL } from './journey.mjs'
import { fromTrace, selectFailure } from './trace.mjs'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

// The caller supplies an ordinary Playwright function. No evaluation of code from the archive.
export async function capture(
  browser,
  { before, after, check, title, viewport, keepValues = false },
  flow
) {
  const folder = await mkdtemp(join(tmpdir(), 'repropair-'))
  const trace = join(folder, 'flow.zip')
  let context
  try {
    context = await isolated(browser, localURL(before), viewport)
    await context.tracing.start({ screenshots: false, snapshots: false, sources: false })
    const page = await context.newPage()
    await page.goto(before)
    await flow(page)
    await context.tracing.stop({ path: trace })
    const parsed = await fromTrace(trace, keepValues)
    const selected = check ? { check, steps: parsed.steps } : selectFailure(parsed)
    return {
      journey: {
        before,
        after,
        title,
        check: selected.check,
        viewport: viewport ?? parsed.viewport,
        steps: selected.steps
      },
      inputs: parsed.inputs
    }
  } finally {
    try {
      await context?.close()
    } finally {
      await rm(folder, { force: true, recursive: true })
    }
  }
}
