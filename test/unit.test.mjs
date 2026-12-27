import test from 'node:test'
import assert from 'node:assert/strict'
import { reduce, validate } from '../src/index.mjs'
import { parseTrace } from '../src/trace.mjs'
import { localURL } from '../src/journey.mjs'
import { options } from '../src/browser.mjs'
import { report } from '../src/report.mjs'

const unit = {
  before: 'http://localhost:9011/page',
  steps: [{ action: 'click', target: '#send' }],
  check: { target: '#result', broken: 'bad', fixed: 'ok' }
}
test('jobs are independent of action values', async () => {
  for (const strategy of ['linear', 'chunks']) {
    const seen = new Set()
    const r = await reduce(
      16,
      (ids) => {
        assert(!seen.has(String(ids)))
        seen.add(String(ids))
        return ids.includes(1) && ids.includes(14) ? 'match' : 'different'
      },
      { repeat: 1, strategy }
    )
    assert.deepEqual(r.kept, [1, 14])
    assert.equal(r.limited, false)
    assert.equal(r.trials, seen.size)
    assert.ok(seen.has('1') && seen.has('14'))
  }
})
test('single deletions restart when later actions change dependencies', async () => {
  const pass = new Set(['0,1,2', '0,1', '1'])
  const r = await reduce(3, (ids) => (pass.has(String(ids)) ? 'match' : 'different'), {
    strategy: 'linear'
  })
  assert.deepEqual(r.kept, [1])
})
test('failure present on load needs no actions', async () => {
  const r = await reduce(3, () => 'match')
  assert.deepEqual(r.kept, [])
})
test('unreproduced and flaky originals fail closed', async () => {
  await assert.rejects(
    reduce(4, () => 'blocked'),
    /blocked/
  )
  let n = 0
  await assert.rejects(
    reduce(4, () => (++n === 1 ? 'match' : 'other')),
    /unstable/
  )
})
test('a flaky candidate cannot replace a stable one', async () => {
  let n = 0
  const r = await reduce(1, (ids) => (ids.length || n++ === 0 ? 'match' : 'opposite'))
  assert.deepEqual(r.kept, [0])
  assert.equal(r.counts.unstable, 1)
})
test('budget truncation is explicit', async () => {
  const r = await reduce(100, (ids) => (ids.length ? 'match' : 'other'), { budget: 2 })
  assert.equal(r.trials, 2)
  assert(r.limited)
  assert.equal(r.kept.length, 100)
})
test('enumerated tasks are deletion-minimal even for non-monotone predicates', async () => {
  for (let mask = 1; mask < 64; mask++) {
    const accepts = (ids) =>
      ids.includes(3)
        ? ids.length === 4 || ids.length % 2 === 0
        : Boolean(mask & (1 << ids.reduce((b, id) => b | (1 << id), 0)))
    const r = await reduce(4, (ids) => (accepts(ids) ? 'match' : 'other'))
    assert.ok(accepts(r.kept))
    for (const k of r.kept) assert.ok(!accepts(r.kept.filter((i) => i !== k)))
  }
})
test('only local disposable servers accepted', () => {
  for (const url of [
    'https://example.com',
    'http://localhost.evil.test',
    'file:///x',
    'http://user:pass@localhost/',
    'http://localhost@10.0.0.1'
  ])
    assert.throws(() => localURL(url))
  assert.equal(localURL('http://[::1]:8123'), 'http://[::1]:8123/')
})
test('invalid checks and actions are rejected', () => {
  assert.equal(validate(unit).check.kind, 'text')
  for (const step of [
    { action: 'evaluate', target: 'x' },
    { action: 'fill', env: 'HOME', target: '#a' },
    { action: 'press', target: '#b' },
    { action: 'click', target: '#c', oops: true }
  ])
    assert.throws(() => validate({ ...unit, steps: [step] }))
  assert.throws(() => validate({ ...unit, check: { ...unit.check, fixed: 'bad' } }))
  assert.throws(() => options({ observe: 1, settle: 10 }))
  assert.throws(() => options({ confirm: 0 }))
})
const call = (method, params = {}, id = 'a') => [
  { type: 'before', class: 'Frame', method, params, callId: id },
  { type: 'after', callId: id }
]
const trace = (...events) => events.map((e) => JSON.stringify(e)).join('\n')
test('trace import hides typed values and skips reads, including failed assertions', () => {
  const r = parseTrace(
    trace(
      ...call('goto', { url: unit.before }),
      ...call('fill', { selector: '#user', value: 'private text' }),
      ...call('selectOption', { selector: 'select', options: [{ valueOrLabel: 'X' }] }),
      ...call('press', { selector: '#user', key: 'Enter' }),
      ...call('expect')
    )
  )
  assert.equal(r.steps.length, 3)
  assert.equal(r.inputs.REPROPAIR_INPUT_1, 'private text')
  assert.ok(!JSON.stringify(r.steps).includes('private text'))
  assert.equal(r.steps[1].action, 'select')
  assert.equal(r.steps[2].value, 'Enter')
  assert.equal(r.ignored, 1)
})
test('unsupported traces do not silently discard actions', () => {
  const click = call('click', { selector: '#x' })
  for (const records of [
    [...click, ...call('dragAndDrop')],
    [...click, ...call('click', { selector: '#x', force: true })],
    [click[0], { ...click[1], error: {} }],
    [click[0]],
    [...click, ...call('goto', { url: unit.before })],
    [click[0], click[0]],
    [...click, { type: 'before', class: 'Keyboard', method: 'type' }]
  ])
    assert.throws(() => parseTrace(trace(...records)))
})
test('report escapes titles and never includes fill values or input URLs', () => {
  const journey = validate({
    ...unit,
    title: '</title><script>notAllowed()',
    steps: [{ action: 'fill', value: 'private text', target: '#a' }]
  })
  const html = report({
    journey,
    found: { kept: [0], counts: { match: 1 } },
    frames: {},
    confirm: 1,
    opens: 2
  })
  assert(!html.includes('<script>notAllowed'))
  assert(!html.includes('private text'))
  assert(!html.includes(unit.before))
  assert(html.includes('untested'))
})
