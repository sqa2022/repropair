import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { serve } from '../example/server.mjs'
import { launch, run, save, capture, spec, minimized } from '../src/index.mjs'
import { isolated } from '../src/browser.mjs'

let browser,
  server,
  base,
  http,
  temp,
  hits = 0
const opts = { repeat: 1, confirm: 1, timeout: 2500, observe: 750, settle: 65 }
before(async () => {
  browser = await launch()
  temp = await mkdtemp(join(tmpdir(), 'pair-tests-'))
  server = await serve()
  http = createServer((req, res) => {
    if (req.url === '/sink') hits++
    if (req.url === '/flip') base.flips++
    const value = req.url === '/flip' && base.flips > 1 ? 'ok' : 'wrong'
    res.writeHead(200, { 'Content-Type': 'text/html' })
    res.end(
      '<!doctype html><input id="name"><select id="kind"><option>pear</option></select><input id="on" type=checkbox>' +
        '<p id="result">' +
        value +
        '</p><button id="go" onclick="setTimeout(()=>{result.textContent=\'ok\';result.dataset.done=1},80)">Go</button>'
    )
  })
  await new Promise((resolve) => http.listen(0, '127.0.0.1', resolve))
  base = { url: 'http://127.0.0.1:' + http.address().port, flips: 0 }
})
after(async () => {
  await browser?.close()
  server?.close()
  http?.close()
  if (temp) await rm(temp, { recursive: true, force: true })
})
const check = { target: '#result', broken: 'Removed Coffee', fixed: 'Removed Oats' }
const flow = (steps) => ({ before: server.before, after: server.after, steps, check })
const clicks = (...ids) => ids.map((id) => ({ action: 'click', target: '#' + id }))

test('real browser capture, two-build reduction, offline report and spec', async () => {
  const { journey } = await capture(browser, flow([]), async (page) => {
    await page.locator('#more-tea').click()
    await page.getByRole('button', { name: 'To buy' }).click()
    await page.locator('#drop-oats').click()
  })
  const result = await run(journey, { ...opts, browser, screenshots: true })
  assert.deepEqual(result.found.kept, [1, 2])
  assert.equal(minimized(result).steps.length, 2)
  assert.equal(result.frames.before.length, 3)
  const path = await save(result, join(temp, 'verified'))
  await assert.rejects(save(result, path), /empty/)
  const p = await browser.newPage()
  try {
    await p.goto(pathToFileURL(join(path, 'report.html')).href)
    await p.locator('button[data-index="0"]').click()
    assert.equal(await p.locator('figure[data-frame="0"] img:visible').count(), 2)
    assert.match(await p.locator('body').innerText(), /right answer/)
    assert.ok((await readFile(join(path, 'regression.spec.mjs'), 'utf8')).includes('@playwright/test'))
  } finally {
    await p.close()
  }
})
test('same broken result on the new build is rejected', async () => {
  const j = flow(clicks('todo', 'drop-oats'))
  await assert.rejects(run({ ...j, after: server.before }, { ...opts, browser }), /after\/opposite/)
})
test('a missing target cannot count as a fix', async () => {
  await assert.rejects(run(flow(clicks('gone')), { ...opts, browser }), /blocked-step-1/)
})
test('a third outcome cannot count as the requested failure', async () => {
  await assert.rejects(run(flow(clicks('drop-tea')), { ...opts, browser }), /before\/different/)
})
test('before-only, a pinned setup and a zero-action reproducer', async () => {
  const j = { ...flow([]), setup: clicks('todo', 'drop-oats'), after: undefined }
  const r = await run(j, { ...opts, browser })
  assert.equal(r.opens, 2)
  assert.equal(r.found.kept.length, 0)
})
test('recording redacts fill/select in exports, while replay can consume the values', async () => {
  const { journey, inputs } = await capture(
    browser,
    { before: base.url, check: { target: '#name', kind: 'value', broken: 'do-not-log', fixed: 'ok' } },
    async (page) => {
      await page.locator('#name').fill('do-not-log')
      await page.locator('#kind').selectOption('pear')
      await page.locator('#on').check()
    }
  )
  assert.equal(inputs.REPROPAIR_INPUT_1, 'do-not-log')
  assert.equal(inputs.REPROPAIR_INPUT_2, 'pear')
  await assert.rejects(run(journey, { ...opts, browser, inputs: {} }), /Set REPROPAIR_INPUT/)
  const r = await run(journey, { ...opts, browser, inputs })
  assert.deepEqual(r.found.kept, [0])
  assert(!JSON.stringify(minimized(r).steps).includes('do-not-log'))
  assert.match(spec(r), /REPROPAIR_INPUT_1/)
})
test('explicit readiness excludes transient observations', async () => {
  const j = {
    before: base.url,
    steps: clicks('go'),
    check: { target: '#result', ready: '[data-done]', broken: 'ok', fixed: 'new' }
  }
  const r = await run(j, { ...opts, browser })
  assert.deepEqual(r.found.kept, [0])
})
test('fresh final checks detect a changed result', async () => {
  const j = {
    before: base.url + '/flip',
    steps: [],
    check: { target: '#result', broken: 'wrong', fixed: 'ok' }
  }
  await assert.rejects(run(j, { ...opts, browser }), /Confirmation 1 failed/)
})
test('a cross-origin resource cannot reach a second local server', async () => {
  const ctx = await isolated(browser, server.before, { width: 800, height: 600 })
  try {
    const page = await ctx.newPage()
    await page.goto(server.before)
    await page.evaluate((url) => fetch(url, { mode: 'no-cors' }).catch(() => null), base.url + '/sink')
    assert.equal(hits, 0)
  } finally {
    await ctx.close()
  }
})
