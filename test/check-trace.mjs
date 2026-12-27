// Exercise the actual on-disk Playwright Test format, including its separate
// test.trace entry. Keep this fixture independent of the ReproPair recorder.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { serve } from './fixture.mjs'
import { createTraceTool } from '../src/index.mjs'

const runner = createRequire(import.meta.url).resolve('@playwright/test/cli')
const cli = resolve('bin/repropair.mjs')
await mkdir('out', { recursive: true })
const dir = await mkdtemp(resolve('out', 'trace-'))
const server = await serve()

function execute(args, expectedCode = 0) {
  return new Promise((done, reject) => {
    const child = spawn(process.execPath, args, {
      cwd: dir,
      stdio: ['ignore', 'pipe', 'inherit']
    })
    let stdout = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (s) => (stdout += s))
    child.on('error', reject)
    child.on('close', (code) => {
      if (code !== expectedCode)
        return reject(Error('Unexpected exit ' + code + ': ' + stdout.slice(-1000)))
      try {
        done(JSON.parse(stdout))
      } catch (err) {
        reject(err)
      }
    })
  })
}

try {
  await writeFile(
    resolve(dir, 'playwright.config.mjs'),
    'export default {use:{channel:process.env.REPROPAIR_CHANNEL}}'
  )
  await writeFile(
    resolve(dir, 'process.spec.mjs'),
    `
    import { test, expect } from '@playwright/test'
    test('Restart active process', async ({ page }) => {
      await page.goto(${JSON.stringify(server.before)})
      await page.locator('#count').click()
      await page.getByRole('button', { name: 'Active only' }).click()
      await page.locator('#api').click()
      await expect(page.locator('#result')).toHaveText('Restarted API', {timeout: 650})
    })`
  )
  const log = await execute([runner, 'test', '--reporter=json', '--trace=on'], 1)
  const result = log.suites[0].specs[0].tests[0].results[0]
  assert.match(result.error.message, /Restarted cache/)
  const zip = result.attachments.find((a) => a.name === 'trace').path
  const summary = await execute([cli, 'inspect', zip, '--json'])
  assert.equal(summary.actions, 3)
  assert.equal(summary.failures.length, 1)
  assert.equal(summary.failures[0].supported, true)
  assert(!JSON.stringify(summary).includes('Restarted cache'))
  const output = await execute([
    cli,
    'trace',
    zip,
    '--after',
    server.after,
    '--repeat',
    '1',
    '--confirm',
    '1',
    '--out',
    'reduced',
    '--json'
  ])
  assert.equal(output.paired, true)
  assert.equal(output.schemaVersion, 1)
  assert.equal(output.state, 'paired')
  assert.equal(output.files.spec, resolve(dir, 'reduced', 'regression.spec.mjs'))
  assert.equal(output.files.journey, resolve(dir, 'reduced', 'minimal.json'))
  assert.deepEqual(output.kept, [2, 3])
  const check = JSON.parse(await readFile(resolve(dir, 'reduced', 'minimal.json'), 'utf8')).check
  assert.deepEqual(check, {
    kind: 'text',
    target: '#result',
    broken: 'Restarted cache',
    fixed: 'Restarted API'
  })
  const spec = await readFile(resolve(dir, 'reduced', 'regression.spec.mjs'), 'utf8')
  assert.match(spec, /page\.getByRole\("button", \{ name: "Active only"/)
  const verified = await execute([
    cli,
    'verify',
    'reduced/minimal.json',
    '--confirm',
    '1',
    '--out',
    'verified',
    '--json'
  ])
  assert.equal(verified.trials, 0)
  assert.equal(verified.paired, true)
  const tool = await createTraceTool({
    trace: zip,
    before: server.before,
    after: server.after,
    out: dir,
    repeat: 1,
    confirm: 1
  })
  assert.equal(tool.parameters.additionalProperties, false)
  assert.equal((await tool.execute({ before: server.after })).state, 'invalid')
  assert.equal((await tool.execute({ failure: 7 })).state, 'invalid')
  const reply = await tool.execute({ failure: 1 })
  assert.equal(reply.state, 'paired')
  assert.deepEqual(reply.kept, output.kept)
  assert(!JSON.stringify(reply).includes('Restarted cache'))
  assert.equal(await readFile(reply.files.spec, 'utf8'), spec)
  const unpatched = await createTraceTool({
    trace: zip,
    before: server.before,
    after: server.before,
    out: dir,
    repeat: 1,
    confirm: 1
  })
  const rejected = await unpatched.execute()
  assert.equal(rejected.state, 'after/opposite')
  assert.equal(rejected.files.spec, undefined)
  assert.equal(JSON.parse(await readFile(rejected.files.failure, 'utf8')).state, rejected.state)
  console.log('Agent tool agrees with the CLI and rejects an unpatched build')
  console.log('Playwright Test ZIP → inferred outcomes → 3 to 2 actions → paired replay passed')
} finally {
  server.close()
  await rm(dir, { recursive: true, force: true })
}
