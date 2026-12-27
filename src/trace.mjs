import yauzl from 'yauzl'
import { localURL } from './journey.mjs'

const limit = 32 * 1024 * 1024
// Ignore attachments, network dumps, DOM snapshots and test-runner metadata.
async function traceText(path) {
  const zip = await yauzl.openPromise(path, { lazyEntries: true, autoClose: false })
  try {
    let text,
      count = 0,
      total = 0
    for await (const entry of zip.eachEntry()) {
      if (++count > 50000) throw Error('Too many archive entries')
      if (!entry.fileName.endsWith('.trace') || /(^|\/)test\.trace$/.test(entry.fileName)) continue
      if (entry.uncompressedSize > limit || total + entry.uncompressedSize > limit)
        throw Error('Trace events exceed 32 MiB')
      const stream = await zip.openReadStreamPromise(entry)
      const buffers = []
      let bytes = 0
      for await (const buf of stream) {
        bytes += buf.length
        if (bytes > limit) throw Error('Trace events exceed 32 MiB')
        buffers.push(buf)
      }
      const candidate = Buffer.concat(buffers).toString('utf8')
      total += bytes
      if (!/"class"\s*:\s*"Frame"/.test(candidate)) continue
      if (text !== undefined) throw Error('Multiple browser traces. Record one context per ZIP.')
      text = candidate
    }
    if (text === undefined) throw Error('Missing Playwright browser trace')
    return text
  } finally {
    zip.close()
  }
}

const reads = new Set([
  'expect',
  'waitForSelector',
  'isVisible',
  'isEnabled',
  'isChecked',
  'isEditable',
  'isHidden',
  'isDisabled',
  'innerText',
  'inputValue',
  'textContent',
  'getAttribute',
  'innerHTML',
  'queryCount',
  'count',
  'waitForTimeout',
  'title',
  'screenshot',
  'highlight',
  'ariaSnapshot',
  'content',
  'waitForLoadState'
])
const supported = new Set([
  'click',
  'dblclick',
  'fill',
  'press',
  'selectOption',
  'hover',
  'focus',
  'check',
  'uncheck'
])

// Accept only literal, positive locator assertions. Never guess from a stack or title.
function infer(params, samples, secrets) {
  const kinds = new Map([
    ['to.have.text', 'text'],
    ['to.have.count', 'count'],
    ['to.have.value', 'value'],
    ['to.have.attribute.value', 'attribute']
  ])
  const kind = kinds.get(params.expression)
  const pattern = params.expectedText?.[0]
  if (!kind || params.isNot || !params.selector || samples.size !== 1) return null
  if (
    kind !== 'count' &&
    (params.expectedText?.length !== 1 ||
      typeof pattern?.string !== 'string' ||
      pattern.ignoreCase ||
      pattern.regexSource ||
      pattern.matchSubstring)
  )
    return null
  if (kind === 'count' && !Number.isSafeInteger(params.expectedNumber)) return null
  const canonical = (s) => (kind === 'text' ? s.replace(/\s+/g, ' ').trim() : s)
  const fixed = canonical(kind === 'count' ? String(params.expectedNumber) : pattern.string)
  const broken = canonical([...samples][0])
  if (broken === fixed || (kind === 'count' && !/^\d+$/.test(broken))) return null
  if (kind === 'attribute' && !params.expressionArg) return null
  if (Object.values(secrets).some((v) => v && (fixed.includes(v) || broken.includes(v)))) return null
  return {
    kind,
    target: params.selector,
    broken,
    fixed,
    ...(kind === 'attribute' ? { attribute: params.expressionArg } : {})
  }
}

export function parseTrace(text, keepValues = false) {
  const steps = []
  const inputs = {}
  const calls = new Set()
  const expectations = new Map()
  const failures = []
  let pages = 0,
    viewport,
    url,
    ignored = 0
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    let e
    try {
      e = JSON.parse(line)
    } catch {
      throw Error('Malformed JSON in trace')
    }
    if (e.type === 'context-options') viewport = e.options?.viewport
    if (e.type === 'event' && e.class === 'BrowserContext' && e.method === 'page' && ++pages > 1)
      throw Error('Record a single page without popups')
    if (e.type === 'before' && e.class === 'Frame' && e.method === 'expect') {
      expectations.set(e.callId, { params: e.params ?? {}, at: steps.length, samples: new Set() })
    }
    const pending = expectations.get(e.callId)
    if (pending && e.type === 'log') {
      const match = /^\s*unexpected value (".*")\s*$/.exec(e.message)
      if (match) {
        try {
          pending.samples.add(JSON.parse(match[1]))
        } catch {
          pending.invalid = true
        }
      }
    }
    if (pending && e.type === 'after') {
      expectations.delete(e.callId)
      if (e.error || e.result?.matches === !!pending.params.isNot) {
        const check =
          !pending.invalid && pending.at === steps.length
            ? infer(pending.params, pending.samples, inputs)
            : null
        failures.push({ at: pending.at, expression: pending.params.expression, check })
      }
    }
    if (e.type === 'after' && calls.delete(e.callId) && e.error)
      throw Error('An action failed during recording. Provide a complete path to the wrong result.')
    if (e.type !== 'before') continue
    const { method, params: p = {} } = e
    if (reads.has(method)) {
      ignored++
      continue
    }
    if (
      e.class === 'Route' &&
      method === 'continue' &&
      !['url', 'method', 'headers', 'postData'].some((k) => k in p)
    )
      continue
    if (
      e.class === 'BrowserContext' &&
      ['newPage', 'close', 'tracingStart', 'tracingStartChunk', 'tracingStopChunk'].includes(method)
    )
      continue
    if (e.class === 'Page' && method === 'close') continue
    if (e.class !== 'Frame') throw Error('Unsupported Playwright call ' + e.class + '.' + method)
    if (calls.size) throw Error('Overlapping calls are not supported')
    calls.add(e.callId)
    if (method === 'goto' && url === undefined && !steps.length) {
      try {
        url = localURL(p.url)
      } catch {
        url = null
      }
      continue
    }
    if (
      !supported.has(method) ||
      !p.selector ||
      p.selector.includes('internal:control=enter-frame') ||
      p.force ||
      p.position ||
      p.trial ||
      p.modifiers?.length ||
      (p.button && p.button !== 'left') ||
      (p.clickCount && p.clickCount !== 1)
    )
      throw Error('Unsupported Playwright action or options: ' + method)
    const a = { action: method === 'selectOption' ? 'select' : method, target: p.selector }
    if (method === 'press') a.value = p.key
    if (method === 'fill' || method === 'selectOption') {
      const value = method === 'fill' ? p.value : (p.options?.[0]?.valueOrLabel ?? p.options?.[0]?.value)
      if (typeof value !== 'string' || (method === 'selectOption' && p.options?.length !== 1))
        throw Error('Expected one string option or fill value')
      if (keepValues) a.value = value
      else {
        a.env = 'REPROPAIR_INPUT_' + (steps.length + 1)
        inputs[a.env] = value
      }
    }
    steps.push(a)
  }
  if (calls.size || !steps.length) throw Error('Empty or incomplete journey')
  return { url, steps, inputs, viewport, ignored, failures }
}

export function selectFailure(parsed, index) {
  const { failures, steps } = parsed
  if (index === undefined && (failures.length !== 1 || failures[0].at !== steps.length)) {
    throw Error(
      'Expected one final failed assertion. Run inspect, select --failure N or supply --target, --broken and --fixed.'
    )
  }
  const failure = failures[(index ?? 1) - 1]
  if (!failure?.check || (index !== undefined && !Number.isInteger(index))) {
    throw Error('No unambiguous literal comparison. Supply --target, --broken and --fixed.')
  }
  return { check: { ...failure.check }, steps: steps.slice(0, failure.at) }
}

export async function fromTrace(path, keepValues) {
  return parseTrace(await traceText(path), keepValues)
}
