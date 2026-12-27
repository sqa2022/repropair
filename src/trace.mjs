import yauzl from 'yauzl'
import { localURL } from './journey.mjs'

const limit = 32 * 1024 * 1024
// Ignore attachments, network dumps, DOM snapshots and test-runner metadata.
async function traceText(path) {
  const zip = await yauzl.openPromise(path, { lazyEntries: true, autoClose: false })
  try {
    let text, count = 0
    for await (const entry of zip.eachEntry()) {
      if (++count > 50000) throw Error('Too many archive entries')
      if (!entry.fileName.endsWith('.trace') || /(^|\/)test\.trace$/.test(entry.fileName)) continue
      if (entry.uncompressedSize > limit) throw Error('Trace events exceed 32 MiB')
      const stream = await zip.openReadStreamPromise(entry)
      const buffers = []
      let bytes = 0
      for await (const buf of stream) {
        bytes += buf.length
        if (bytes > limit) throw Error('Trace events exceed 32 MiB')
        buffers.push(buf)
      }
      const candidate = Buffer.concat(buffers).toString('utf8')
      if (!candidate.includes('"class":"Frame"')) continue
      if (text !== undefined) throw Error('Multiple browser traces. Record one context per ZIP.')
      text = candidate
    }
    if (text === undefined) throw Error('Missing Playwright browser trace')
    return text
  } finally { zip.close() }
}

const reads = new Set(['expect','waitForSelector','isVisible','isEnabled','isChecked','isEditable','isHidden',
  'isDisabled','innerText','inputValue','textContent','getAttribute','innerHTML','queryCount','count',
  'waitForTimeout','title','screenshot','highlight','ariaSnapshot','content','waitForLoadState'])
const supported = new Set(['click','dblclick','fill','press','selectOption','hover','focus','check','uncheck'])

export function parseTrace(text, keepValues = false) {
  const steps = []
  const inputs = {}
  const calls = new Set()
  let pages = 0, viewport, url, ignored = 0
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    let e
    try { e = JSON.parse(line) } catch { throw Error('Malformed JSON in trace') }
    if (e.type === 'context-options') viewport = e.options?.viewport
    if (e.type === 'event' && e.class === 'BrowserContext' && e.method === 'page' && ++pages > 1)
      throw Error('Record a single page without popups')
    if (e.type === 'after' && calls.delete(e.callId) && e.error)
      throw Error('An action failed during recording. Provide a complete path to the wrong result.')
    if (e.type !== 'before') continue
    const { method, params: p = {} } = e
    if (reads.has(method)) { ignored++; continue }
    if (e.class === 'Route' && method === 'continue' && !['url','method','headers','postData'].some(k=>k in p)) continue
    if (e.class === 'BrowserContext' && ['newPage','close','tracingStart','tracingStartChunk','tracingStopChunk'].includes(method)) continue
    if (e.class === 'Page' && method === 'close') continue
    if (e.class !== 'Frame') throw Error('Unsupported Playwright call ' + e.class + '.' + method)
    if (calls.size) throw Error('Overlapping calls are not supported')
    calls.add(e.callId)
    if (method === 'goto' && !url && !steps.length) { url = localURL(p.url); continue }
    if (!supported.has(method) || !p.selector || p.selector.includes('internal:control=enter-frame') ||
        p.force || p.position || p.trial || p.modifiers?.length || p.button && p.button !== 'left' ||
        p.clickCount && p.clickCount !== 1) throw Error('Unsupported Playwright action or options: ' + method)
    const a = { action: method === 'selectOption' ? 'select' : method, target: p.selector }
    if (method === 'press') a.value = p.key
    if (method === 'fill' || method === 'selectOption') {
      const value = method === 'fill' ? p.value : p.options?.[0]?.valueOrLabel ?? p.options?.[0]?.value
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
  return { url, steps, inputs, viewport, ignored }
}

export async function fromTrace(path, keepValues) {
  return parseTrace(await traceText(path), keepValues)
}
