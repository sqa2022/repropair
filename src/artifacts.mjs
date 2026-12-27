import { mkdir, writeFile, rename, rm, mkdtemp, readdir } from 'node:fs/promises'
import { join, resolve, dirname } from 'node:path'
import { generateSpec } from './generate.mjs'
import { report, brief } from './report.mjs'

export function minimized({ journey, found }) {
  return { ...journey, steps: found.kept.map((i) => journey.steps[i]) }
}

export function spec(result) {
  return generateSpec(minimized(result), result.timing)
}

export async function save(result, path, lang = 'en') {
  const target = resolve(path)
  await mkdir(dirname(target), { recursive: true })
  const existing = await readdir(target).catch((e) => {
    if (e.code !== 'ENOENT') throw e
  })
  if (existing?.length) throw Error('Choose a new or empty output folder: ' + target)
  const temp = await mkdtemp(join(dirname(target), '.repropair-'))
  const { found, journey, confirm, elapsedMs, opens, version, timing } = result
  const data = {
    original: journey.steps.length,
    paired: !!journey.after,
    confirm,
    elapsedMs,
    contexts: opens,
    browser: version,
    timing,
    ...found
  }
  try {
    const files = {
      'minimal.json': JSON.stringify(minimized(result), null, 2) + '\n',
      'search.json': JSON.stringify(data, null, 2) + '\n',
      'regression.spec.mjs': spec(result),
      'repro.md': brief(result, lang),
      'report.html': report(result, lang)
    }
    for (const [file, content] of Object.entries(files)) await writeFile(join(temp, file), content)
    if (existing) {
      // Windows cannot rename over an existing directory.
      for (const name of Object.keys(files)) await rename(join(temp, name), join(target, name))
    } else await rename(temp, target)
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
  return target
}
