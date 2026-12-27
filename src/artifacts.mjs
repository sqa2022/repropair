import { mkdir, writeFile, rename, rm, mkdtemp, readdir } from 'node:fs/promises'
import { join, resolve, dirname } from 'node:path'
import { guard, localURL, perform, readOutcome, assess } from './journey.mjs'
import { report } from './report.mjs'

export function minimized({ journey, found }) {
  return { ...journey, steps:found.kept.map(i => journey.steps[i]) }
}

export function spec(result) {
  const { title, before, after, steps, setup, check, viewport } = minimized(result)
  const { timeout, observe, settle } = result.timing
  const code = [
    "import { test, expect } from '@playwright/test'",
    '',
    'const target = localURL(process.env.REPROPAIR_URL || ' + JSON.stringify(after ?? before) + ')',
    'const check = ' + JSON.stringify(check, null, 2),
    "test.use({ serviceWorkers:'block', locale:'en-US', timezoneId:'UTC', reducedMotion:'reduce', viewport:" + JSON.stringify(viewport) + ' })',
    '',
    'test(' + JSON.stringify(title) + ', async ({ page, context }) => {',
    '  test.setTimeout(' + Math.max(30000, (steps.length + setup.length + 4)*timeout + observe + 5000) + ')',
    '  page.setDefaultTimeout(' + timeout + ')',
    '  const errors = []',
    "  page.on('pageerror', () => errors.push('page-error'))",
    "  context.on('page', () => errors.push('popup'))",
    '  await guard(context, target)',
    "  const response = await page.goto(target, { waitUntil:'load', timeout:" + Math.max(timeout,5000) + ' })',
    '  expect(response?.ok()).toBe(true)',
    ...[...setup, ...steps].map(a => '  await perform(page, ' + JSON.stringify(a) + ', process.env)'),
    '  const status = await assess(page, check, check.fixed, ' + observe + ', ' + settle + ')',
    '  expect(new URL(page.url()).origin).toBe(new URL(target).origin)',
    '  expect(errors).toEqual([])',
    '  expect(status, "Expected " + JSON.stringify(check.fixed) + " at " + check.target).toBe("match")',
    '})',
    '',
    '// Same observation and execution rules as the shrinker. No ReproPair dependency.',
    ...[localURL, guard, perform, readOutcome, assess].map(f => f.toString() + '\n')
  ]
  return code.join('\n')
}

export async function save(result, path, lang = 'en') {
  const target = resolve(path)
  await mkdir(dirname(target), { recursive:true })
  const existing = await readdir(target).catch(e => { if(e.code !== 'ENOENT') throw e })
  if (existing?.length) throw Error('Choose a new or empty output folder: ' + target)
  const temp = await mkdtemp(join(dirname(target), '.repropair-'))
  const { found, journey, confirm, elapsedMs, opens, version, timing } = result
  const data = { original:journey.steps.length, paired:!!journey.after, confirm, elapsedMs,
    contexts:opens, browser:version, timing, ...found }
  try {
    const files = {
      'minimal.json': JSON.stringify(minimized(result),null,2)+'\n',
      'search.json': JSON.stringify(data,null,2)+'\n',
      'regression.spec.mjs': spec(result),
      'report.html': report(result, lang)
    }
    for (const [file, content] of Object.entries(files)) await writeFile(join(temp,file),content)
    if (existing) {
      // Windows cannot rename over an existing directory.
      for (const name of Object.keys(files)) await rename(join(temp,name),join(target,name))
    } else await rename(temp,target)
  } finally { await rm(temp,{ recursive:true,force:true }) }
  return target
}
