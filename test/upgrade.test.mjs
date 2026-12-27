import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawn } from 'node:child_process'
import { parseTrace, selectFailure } from '../src/trace.mjs'
import { run, save, spec, recordIn, launch, reduce } from '../src/index.mjs'
import { serve } from '../example/server.mjs'
import { inspect } from '../src/diagnose.mjs'

const click = {
  type: 'before',
  method: 'click',
  class: 'Frame',
  params: { selector: '#submit' },
  callId: 'a'
}
const action = [click, { type: 'after', callId: 'a' }]
function failed(value = 'Old', expected = 'New', Extra = {}) {
  return [
    {
      type: 'before',
      class: 'Frame',
      method: 'expect',
      callId: 'c',
      params: {
        expression: 'to.have.text',
        expectedText: [{ string: expected }],
        selector: '#message',
        ...Extra
      }
    },
    ...[value]
      .flat()
      .map((v) => ({ type: 'log', callId: 'c', message: '  unexpected value ' + JSON.stringify(v) })),
    { type: 'after', callId: 'c', error: { name: 'ExpectError' } }
  ]
}
const parse = (events) => parseTrace(events.map((e) => JSON.stringify(e)).join('\n'))
test('infer only unambiguous, literal outcomes', () => {
  const parsed = parse([...action, ...failed(['  Old  ', '  Old  '])])
  assert.equal(selectFailure(parsed).check.broken, 'Old')
  assert(!JSON.stringify(inspect(parsed)).includes('Old'))
  assert.equal(inspect(parsed, true).failures[0].check.fixed, 'New')
  for (const seq of [
    failed(['a', 'b']),
    failed('New'),
    failed('x', 'y', { isNot: true }),
    failed('x', 'y', { expectedText: [{ regexSource: 'x' }] })
  ])
    assert.throws(() => selectFailure(parse([...action, ...seq])))
})
test('invalid count results, protected values and uncertain checks require manual input', () => {
  const fill = [{ ...click, method: 'fill', params: { selector: '#x', value: 'private' } }, action[1]]
  assert.throws(() => selectFailure(parse([...fill, ...failed('private')])))
  assert.throws(() =>
    selectFailure(
      parse([...action, ...failed('a', 'b', { expression: 'to.have.count', expectedNumber: 1 })])
    )
  )
})
test('selecting a failure uses only preceding actions', () => {
  const p = parse([
    ...action,
    ...failed(),
    ...action,
    ...failed('3', '2', { expression: 'to.have.count', expectedNumber: 2 })
  ])
  assert.throws(() => selectFailure(p))
  assert.equal(selectFailure(p, 1).steps.length, 1)
  assert.equal(selectFailure(p, 2).steps.length, 2)
  assert.equal(selectFailure(p, 2).check.broken, '3')
  assert.throws(() => selectFailure(p, 0))
  assert.throws(() => selectFailure(parse([...action, ...failed(), ...action])))
})
test('tail search returns to general reduction for early prerequisites', async () => {
  for (let i = 0; i < 14; i++) {
    const r = await reduce(17, (a) => (a.includes(i) && a.includes(15) ? 'match' : 'other'), {
      strategy: 'tail'
    })
    assert.deepEqual(r.kept, [i, 15])
  }
})

const cli = (args) =>
  new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['bin/repropair.mjs', ...args, '--json'], {
      stdio: ['ignore', 'pipe', 'pipe']
    })
    let s = '',
      err = ''
    p.stdout.on('data', (chunk) => (s += chunk))
    p.stderr.on('data', (chunk) => (err += chunk))
    p.on('error', reject)
    p.on('close', (code) => {
      try {
        resolve({ code, ...JSON.parse(s) })
      } catch {
        reject(Error(err + s))
      }
    })
  })

test(
  'record, verify, navigate an offline report and reject a false positive',
  { timeout: 90000 },
  async (t) => {
    const s = await serve()
    const browser = await launch()
    const dir = await mkdtemp(join(tmpdir(), 'repropair-ui-'))
    t.after(async () => {
      s.close()
      await browser.close()
      await rm(dir, { recursive: true, force: true })
    })
    const opts = { browser, confirm: 1, repeat: 1, settle: 60, observe: 250, timeout: 1100 }
    const { journey } = await recordIn(browser, s.before, {
      after: s.after,
      onReady: async (p) => {
        p.setDefaultTimeout(3500)
        for (const selector of [
          '#more-tea',
          '#todo',
          '#drop-oats',
          '#repropair-recorder #pick',
          '#result'
        ])
          await p.locator(selector).click()
        await p.locator('#repropair-recorder #correct').fill('Removed Oats')
        await p.locator('#repropair-recorder button[type=submit]').click()
      }
    })
    assert.equal(journey.steps.length, 3)
    assert.equal(journey.check.broken, 'Removed Coffee')
    const r = await run(journey, { ...opts, screenshots: true, strategy: 'tail' })
    assert.deepEqual(r.found.kept, [1, 2])
    assert.equal(r.targets.before.length, 2)
    assert.match(spec(r), /page\.locator\("#todo"\)\.click\(\)/)
    const out = await save(r, join(dir, 'run'))
    const p = await browser.newPage({ viewport: { width: 390, height: 810 } })
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.setDefaultTimeout(4000)
    await p.goto(pathToFileURL(join(out, 'report.html')).href)
    await p.locator('#prev').click()
    assert.equal(await p.locator('.box:visible').count(), 2)
    assert.equal(await p.locator('.value:visible').count(), 0)
    await p.locator('.zoom').first().waitFor({ state: 'attached' })
    await p.locator('.zoom:visible').first().click()
    assert.equal(await p.locator('dialog').isVisible(), true)
    await p.keyboard.press('Escape')
    await p.keyboard.press('ArrowLeft')
    assert.equal(await p.locator('button[data-index="0"]').getAttribute('aria-pressed'), 'true')
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
    assert.deepEqual(errors, [])
    await p.locator('#play').click()
    await p.locator('button[data-index="2"][aria-pressed=true]').waitFor({ timeout: 8000 })
    assert.equal(await p.locator('.value:visible').count(), 2)
    const [download] = await Promise.all([p.waitForEvent('download'), p.locator('#download').click()])
    assert.equal(
      await readFile(await download.path(), 'utf8'),
      await readFile(join(out, 'repro.md'), 'utf8')
    )
    const runFail = await cli([
      'verify',
      join(out, 'minimal.json'),
      '--after',
      s.before,
      '--out',
      join(dir, 'fail')
    ])
    assert.equal(runFail.code, 1)
    assert.equal(runFail.state, 'after/opposite')
    assert.equal(JSON.parse(await readFile(join(dir, 'fail', 'failure.json'))).ok, false)
    await assert.rejects(readFile(join(dir, 'fail', 'regression.spec.mjs')))
    const limited = await cli([
      'reduce',
      join(out, 'minimal.json'),
      '--budget',
      '1',
      '--confirm',
      '1',
      '--out',
      join(dir, 'partial')
    ])
    assert.equal(limited.code, 3)
    assert.equal(limited.limited, true)
  }
)
test('an invalid CLI option still produces machine-readable output', async () => {
  const bad = await cli(['verify', 'input.json', '--bogus'])
  assert.equal(bad.code, 2)
  assert.equal(bad.state, 'invalid')
})
test('a page exception needs an exact message and a positive patched outcome', async (t) => {
  const http = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' })
    const js =
      req.url === '/fixed'
        ? "document.querySelector('output').textContent='Saved'"
        : req.url === '/wrong'
          ? "throw Error('wrong-error')"
          : req.url === '/blank'
            ? 'void 0'
            : "throw Error('cart unavailable')"
    res.end(
      '<button>Save</button><output>Idle</output><script>document.querySelector("button").onclick=()=>{' +
        js +
        '}</script>'
    )
  })
  await new Promise((resolve) => http.listen(0, '127.0.0.1', resolve))
  const browser = await launch()
  t.after(async () => {
    await browser.close()
    http.close()
  })
  const base = 'http://127.0.0.1:' + http.address().port
  const j = {
    before: base + '/bug',
    after: base + '/fixed',
    steps: [{ action: 'click', target: 'button' }],
    check: { kind: 'pageerror', target: 'output', broken: 'cart unavailable', fixed: 'Saved' }
  }
  const opts = { browser, repeat: 1, confirm: 1, observe: 220, settle: 50 }
  const r = await run(j, opts)
  assert.deepEqual(r.found.kept, [0])
  await assert.rejects(run({ ...j, before: base + '/wrong' }, opts), /page-error/)
  await assert.rejects(run({ ...j, after: base + '/blank' }, opts), /different/)
})
