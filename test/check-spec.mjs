// Run the exported spec as a separate project on both builds.
import { serve } from '../example/server.mjs'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { writeFile, mkdtemp, copyFile, rm } from 'node:fs/promises'
import assert from 'node:assert/strict'

const cli = createRequire(import.meta.url).resolve('@playwright/test/cli')
const dir = await mkdtemp(resolve('out', 'check-'))
const server = await serve()
try {
  await copyFile(resolve(process.argv[2], 'regression.spec.mjs'), resolve(dir, 'regression.spec.mjs'))
  await writeFile(
    resolve(dir, 'playwright.config.mjs'),
    'export default {use:{channel:process.env.REPROPAIR_CHANNEL}}'
  )
  for (const side of ['after', 'before']) {
    const p = spawn(
      process.execPath,
      [cli, 'test', '--reporter=json', '--output', resolve(dir, 'results')],
      {
        cwd: dir,
        env: { ...process.env, REPROPAIR_URL: server[side] },
        stdio: ['ignore', 'pipe', 'inherit']
      }
    )
    let log = ''
    p.stdout.on('data', (chunk) => (log += chunk))
    const code = await new Promise((resolve) => p.on('close', resolve))
    const result = JSON.parse(log)
    const verdict = result.suites[0]?.specs[0]?.tests[0]?.results[0]
    if (!verdict || (side === 'after' && code !== 0)) console.error(log.slice(-2600))
    assert.equal(code, side === 'after' ? 0 : 1)
    if (side === 'before') assert.match(verdict.error.message, /opposite/)
    console.log('Verified', side, verdict.status)
  }
} finally {
  server.close()
  await rm(dir, { recursive: true, force: true })
}
