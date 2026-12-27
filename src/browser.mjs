import { chromium } from '@playwright/test'
import { validate, guard, perform, assess, readOutcome } from './journey.mjs'
import { reduce } from './reduce.mjs'

export async function launch(channel = process.env.REPROPAIR_CHANNEL, headless = true) {
  if (channel) return chromium.launch({ channel, headless })
  const channels = process.platform === 'win32' ? ['msedge', 'chrome'] : ['chrome', 'msedge']
  for (const name of [undefined, ...channels]) {
    try {
      return await chromium.launch({ channel: name, headless })
    } catch {}
  }
  throw Error('No usable Chromium. Run npx playwright install chromium or set REPROPAIR_CHANNEL=msedge.')
}

export async function isolated(browser, url, viewport) {
  const context = await browser.newContext({
    viewport,
    serviceWorkers: 'block',
    locale: 'en-US',
    timezoneId: 'UTC',
    reducedMotion: 'reduce'
  })
  try {
    await guard(context, url)
    return context
  } catch (e) {
    await context.close()
    throw e
  }
}

export function options(opts = {}) {
  const settings = {
    timeout: 1200,
    settle: 100,
    observe: 500,
    confirm: 3,
    repeat: 2,
    budget: 200,
    ...opts
  }
  for (const k of ['timeout', 'settle', 'observe', 'confirm', 'repeat', 'budget']) {
    const n = settings[k]
    const upper = ['repeat', 'confirm'].includes(k) ? 20 : k === 'budget' ? 10000 : 60000
    if (!Number.isInteger(n) || n < (k === 'settle' ? 0 : 1) || n > upper) throw Error('Invalid ' + k)
  }
  if (settings.observe <= settings.settle) throw Error('observe must exceed settle')
  return settings
}

export async function replay(browser, journey, side, ids, settings, pictures = false) {
  const url = journey[side]
  const context = await isolated(browser, url, journey.viewport)
  const frames = []
  const targets = []
  const errors = []
  let stage = 'navigation'
  let problem
  try {
    const page = await context.newPage()
    page.setDefaultTimeout(settings.timeout)
    page.on('pageerror', (e) => {
      if (
        journey.check.kind === 'pageerror' &&
        side === 'before' &&
        stage !== 'navigation' &&
        stage !== 'setup' &&
        e.message === journey.check.broken
      )
        errors.push('expected')
      else problem = 'page-error'
    })
    context.on('page', () => {
      problem = 'popup'
    })
    const r = await page.goto(url, { waitUntil: 'load', timeout: Math.max(settings.timeout, 5000) })
    if (!r?.ok() || new URL(page.url()).origin !== new URL(url).origin) return { state: 'navigation' }
    const capture = async () => {
      if (pictures)
        frames.push(await page.screenshot({ type: 'jpeg', quality: 82, animations: 'disabled' }))
    }
    stage = 'setup'
    for (const a of journey.setup) await perform(page, a, settings.inputs)
    for (const id of ids) {
      stage = 'blocked-step-' + (id + 1)
      const action = journey.steps[id]
      if (pictures) {
        const locator = page.locator(action.target)
        if (action.action !== 'wait')
          await locator.scrollIntoViewIfNeeded({ timeout: settings.timeout }).catch(() => {})
        const box = await locator.boundingBox({ timeout: 150 }).catch(() => null)
        targets.push(box)
        await capture()
      }
      await perform(page, action, settings.inputs)
      if (problem) return { state: problem }
    }
    stage = 'check'
    const want = side === 'before' ? journey.check.broken : journey.check.fixed
    const fault = side === 'before' && journey.check.kind === 'pageerror'
    let state
    if (fault) {
      await page.waitForTimeout(settings.observe)
      state = errors.length ? 'match' : 'no-exception'
    } else {
      state = await assess(page, journey.check, want, settings.observe, settings.settle)
      if (state === 'match' && journey.check.kind === 'pageerror') {
        await page.waitForTimeout(settings.observe)
        if ((await readOutcome(page, journey.check)) !== want) state = 'unstable'
      }
    }
    if (state === 'match' && pictures) {
      await capture()
      if (!fault && (await readOutcome(page, journey.check)) !== want) return { state: 'unstable' }
    }
    if (new URL(page.url()).origin !== new URL(url).origin) return { state: 'navigation' }
    return { state: problem || state, frames, targets }
  } catch {
    return { state: problem || stage }
  } finally {
    await context.close()
  }
}

export async function run(raw, opts = {}) {
  const journey = validate(raw)
  const settings = options({ inputs: process.env, ...opts })
  for (const a of [...journey.setup, ...journey.steps]) {
    if (a.env && typeof settings.inputs[a.env] !== 'string') throw Error('Set ' + a.env)
  }
  const browser = opts.browser || (await launch(opts.channel))
  let opens = 0
  const sides = journey.after ? ['before', 'after'] : ['before']
  const frames = {}
  const targets = {}
  const start = Date.now()
  async function probe(ids, images = false) {
    for (const side of sides) {
      opens++
      const r = await replay(browser, journey, side, ids, settings, images)
      if (r.state !== 'match') return side + '/' + r.state
      if (images) {
        frames[side] = r.frames
        targets[side] = r.targets
      }
    }
    return 'match'
  }
  try {
    const found = opts.verifyOnly
      ? {
          kept: journey.steps.map((_, i) => i),
          history: [],
          hits: 0,
          limited: false,
          counts: {},
          trials: 0,
          probes: 0,
          strategy: 'verify'
        }
      : await reduce(journey.steps.length, probe, settings)
    // Fresh trials bypass the search cache. A disagreement never produces a verified spec.
    for (let i = 1; i <= settings.confirm; i++) {
      const result = await probe(found.kept, i === settings.confirm && !!settings.screenshots)
      if (result !== 'match')
        throw Object.assign(
          Error('Confirmation ' + i + ' failed (' + result + '). No verified result.'),
          { state: result, confirmation: i }
        )
    }
    return {
      journey,
      found,
      frames,
      targets,
      opens,
      elapsedMs: Date.now() - start,
      version: browser.version(),
      confirm: settings.confirm,
      timing: { timeout: settings.timeout, settle: settings.settle, observe: settings.observe }
    }
  } finally {
    if (!opts.browser) await browser.close()
  }
}
