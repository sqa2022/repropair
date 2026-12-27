#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { launch, run, save, capture, fromTrace } from '../src/index.mjs'
import { selectFailure } from '../src/trace.mjs'
import { diagnose, inspect } from '../src/diagnose.mjs'
import { record } from '../src/record.mjs'
import { serve } from '../example/server.mjs'

const help = `ReproPair · short browser regressions
  repropair demo [--out out/demo] [--lang zh]
  repropair serve [--port 4173]
  repropair reduce path/to/journey.json [--after URL]
  repropair inspect trace.zip [--show-values] [--json]
  repropair trace trace.zip [--before URL] [--after URL] [--failure N]
  repropair record http://localhost:3000 [--after URL]
  repropair verify path/to/minimal.json [--after URL]

Use resettable localhost fixtures. Confirmations create fresh browser contexts.
  --out DIR             New or empty folder (default: timestamped directory under out/)
  --channel NAME        Chromium channel, e.g. msedge or chrome
  --strategy MODE       chunks (default), tail or linear
  --budget N            Maximum unique candidates, default 200
  --repeat N            Required successes during search, default 2
  --confirm N           Fresh final confirmations, default 3
  --timeout MS          Action timeout, default 1200
  --observe MS          Outcome window, default 500
  --settle MS           Required stable time, default 100
  --screenshots         Include viewport images in the offline report (automatic for demo)
  --lang en|zh          Report language
  --before/--after URL  Override the local test URLs
  --before-only         Keep just the broken build
  --failure N           Use a specific failed assertion, numbered from 1
  --json                Emit one machine-readable result
  --show-values         Include literal checks in inspect (local output only)
  --target SELECTOR     Playwright locator for the check (trace only)
  --broken VALUE        Original result for an explicit check (trace only)
  --fixed VALUE         Expected result for an explicit check (trace only)
  --kind KIND           text, value, count, attribute or pageerror (trace only)
  --attribute NAME      Attribute to observe (trace only)
  --ready SELECTOR      Wait for this element before checking (trace only)
  --keep-values         Persist fill/select strings from a trace (default: env placeholders)
  --title TEXT          Report title`

let machine = process.argv.slice(2).includes('--json')
const log = (...args) => {
  if (!machine) console.log(...args)
}
async function main() {
  const opts = {}
  for (const k of [
    'failure',
    'out',
    'lang',
    'channel',
    'port',
    'before',
    'after',
    'strategy',
    'budget',
    'confirm',
    'repeat',
    'timeout',
    'settle',
    'observe',
    'title',
    'target',
    'kind',
    'attribute',
    'broken',
    'fixed',
    'ready'
  ])
    opts[k] = { type: 'string' }
  for (const k of ['help', 'json', 'show-values', 'screenshots', 'keep-values', 'before-only'])
    opts[k] = { type: 'boolean' }
  const {
    values: v,
    positionals: [command, path, ...rest]
  } = parseArgs({ allowPositionals: true, options: opts })
  machine = !!v.json
  if (v.help || !command) return console.log(help)
  if (
    rest.length ||
    !['demo', 'serve', 'reduce', 'verify', 'inspect', 'record', 'trace'].includes(command) ||
    Boolean(path) !== ['reduce', 'verify', 'record', 'inspect', 'trace'].includes(command)
  )
    throw Error('Invalid arguments. Run repropair --help.')
  if (command === 'inspect') {
    const summary = inspect(await fromTrace(path), v['show-values'])
    if (machine) return console.log(JSON.stringify(summary))
    log(
      summary.actions +
        ' actions, ' +
        summary.ignored +
        ' reads/waits. ' +
        summary.failures.length +
        ' failed assertions.'
    )
    for (const f of summary.failures)
      log(
        '#' + f.number,
        f.expression,
        'after step',
        f.afterStep,
        f.supported ? 'literal comparison' : 'supply explicit outcomes',
        f.check ? JSON.stringify(f.check) : ''
      )
    return
  }
  if (
    command !== 'trace' &&
    ['failure', 'keep-values', 'target', 'kind', 'attribute', 'broken', 'fixed', 'ready'].some(
      (k) => k in v
    )
  )
    throw Error('Check fields for reduce belong in the journey JSON')
  if (command === 'serve') {
    const s = await serve(Number(v.port ?? 4173))
    console.log(s.before, s.after)
    return
  }
  const lang = v.lang ?? 'en'
  if (!['zh', 'en'].includes(lang)) throw Error('Use --lang en or --lang zh')
  if (v['before-only'] && v.after) throw Error('Choose --after or --before-only')
  if (command === 'demo' && (v.before || v.after))
    throw Error('Use reduce with your own journey instead of replacing the demo URLs')
  const output = resolve(v.out ?? join('out', command + '-' + Date.now()))
  const existing = await readdir(output).catch((e) => {
    if (e.code !== 'ENOENT') throw e
  })
  if (existing?.length) throw Error('Choose a new or empty folder: ' + output)
  const config = { screenshots: command === 'demo' || !!v.screenshots, verifyOnly: command === 'verify' }
  if (!machine && process.stderr.isTTY)
    config.onTrial = ({ trial, length, status }) => {
      process.stderr.write(
        '\r  Candidate ' + trial + ' · ' + length + ' actions · ' + status + ' '.repeat(25)
      )
    }
  for (const k of ['budget', 'confirm', 'repeat', 'timeout', 'settle', 'observe'])
    if (k in v) config[k] = Number(v[k])
  if (v.strategy) config.strategy = v.strategy
  let server, browser, journey
  try {
    if (command === 'demo') {
      server = await serve()
      const fixture = JSON.parse(
        await readFile(new URL('../example/cart.json', import.meta.url), 'utf8')
      )
      browser = await launch(v.channel)
      const recording = await capture(
        browser,
        { ...fixture, before: server.before, after: server.after },
        async (page) => {
          for (const a of fixture.steps) await page.locator(a.target).click()
        }
      )
      journey = recording.journey
      if (journey.steps.length !== fixture.steps.length)
        throw Error('Expected all demo clicks to be recorded')
      journey.steps.forEach((a, i) => {
        if (a.target !== fixture.steps[i].target) throw Error('Replay target changed')
        a.label = fixture.steps[i].label
      })
      if (lang === 'zh') {
        journey.title = '点的是燕麦，删的是咖啡'
        const labels = {
          '#all': '查看全部',
          '#todo': '只看待买',
          '#done': '只看已买',
          '#drop-oats': '删除燕麦'
        }
        for (const a of journey.steps) {
          const [op, key] = a.target.slice(1).split('-')
          a.label =
            labels[a.target] ||
            { coffee: '咖啡', oats: '燕麦', tea: '红茶' }[key] + (op === 'more' ? '加一份' : '减一份')
        }
      }
    } else if (command === 'record') {
      const rec = await record(path, { after: v.after, channel: v.channel, lang })
      journey = rec.journey
      config.inputs = rec.inputs
    } else if (command === 'trace') {
      const parsed = await fromTrace(path, v['keep-values'])
      const manual = ['target', 'broken', 'fixed', 'kind', 'attribute'].some((k) => k in v)
      if (manual && v.failure) throw Error('Use an assertion number or explicit outcomes, not both.')
      const { check, steps } = manual
        ? {
            check: { target: v.target, broken: v.broken, fixed: v.fixed, kind: v.kind },
            steps: parsed.steps
          }
        : selectFailure(parsed, v.failure === undefined ? undefined : Number(v.failure))
      if (v.attribute) check.attribute = v.attribute
      if (v.ready) check.ready = v.ready
      if (!v.before && !parsed.url) throw Error('Supply --before with a disposable localhost URL.')
      journey = {
        before: v.before ?? parsed.url,
        after: v.after,
        steps,
        viewport: parsed.viewport,
        check
      }
      config.inputs = parsed.inputs
      log(
        'Imported',
        steps.length,
        'actions.',
        manual ? 'Explicit check.' : 'Check inferred from a failed assertion.'
      )
    } else {
      journey = JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, ''))
    }
    if (v.before) journey.before = v.before
    if (v.after) journey.after = v.after
    if (v.title) journey.title = v.title
    if (v['before-only']) delete journey.after
    log(
      'Checking',
      journey.steps.length,
      'actions on',
      journey.after ? 'both builds' : 'the original build only'
    )
    let result
    try {
      result = await run(journey, { ...config, browser, channel: v.channel })
    } catch (err) {
      if (err.state) {
        const failure = diagnose(err, journey)
        await mkdir(output, { recursive: true })
        await writeFile(join(output, 'failure.json'), JSON.stringify(failure, null, 2) + '\n', {
          flag: 'wx'
        })
        err.diagnostic = { ...failure, output }
      }
      throw err
    } finally {
      if (config.onTrial) process.stderr.write('\n')
    }
    if (server) {
      // The short-lived demo server used a free port. The exported test targets the serve command.
      result.journey.before = 'http://127.0.0.1:4173/broken'
      if (journey.after) result.journey.after = 'http://127.0.0.1:4173/fixed'
    }
    await save(result, output, lang)
    const { kept, trials, limited } = result.found
    if (machine)
      console.log(
        JSON.stringify({
          ok: !limited,
          output,
          paired: !!journey.after,
          original: journey.steps.length,
          kept: kept.map((i) => i + 1),
          trials,
          confirm: result.confirm,
          limited,
          mode: result.found.strategy
        })
      )
    log(
      journey.steps.length +
        ' -> ' +
        kept.length +
        ' actions, ' +
        trials +
        ' candidates, ' +
        result.confirm +
        ' fresh confirmations'
    )
    for (const id of kept)
      log(
        '  ' +
          (id + 1) +
          '. ' +
          (journey.steps[id].label || journey.steps[id].action + ' ' + journey.steps[id].target)
      )
    if (limited) {
      log('Search budget reached. Further cuts may be possible.')
      process.exitCode = 3
    }
    log(join(output, 'report.html'))
  } finally {
    try {
      await browser?.close()
    } finally {
      server?.close()
    }
  }
}

main().catch((e) => {
  const d = e.diagnostic ?? { ok: false, state: 'invalid', message: e.message }
  if (machine) console.log(JSON.stringify(d))
  else {
    console.error('repropair:', d.message)
    if (d.hint) console.error(d.hint)
    if (d.output) console.error(join(d.output, 'failure.json'))
  }
  process.exitCode = e.diagnostic ? 1 : 2
})
