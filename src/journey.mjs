export const kinds = ['text', 'value', 'count', 'attribute', 'pageerror']
const plain = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)
function string(s, name, allowEmpty = false) {
  if (typeof s !== 'string' || (!allowEmpty && !s.trim()) || s.length > 8192)
    throw Error('Invalid ' + name)
  return s
}
function keys(o, allowed, name) {
  if (!plain(o) || Object.keys(o).some((k) => !allowed.includes(k)))
    throw Error('Invalid fields in ' + name)
}
export function localURL(raw) {
  const u = new URL(raw)
  if (
    !['http:', 'https:'].includes(u.protocol) ||
    u.username ||
    u.password ||
    !['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)
  ) {
    throw Error('Use a disposable HTTP(S) server on localhost, 127.0.0.1 or [::1].')
  }
  return u.href
}

function action(a) {
  keys(a, ['action', 'target', 'value', 'env', 'label', 'until'], 'action')
  const types = [
    'click',
    'dblclick',
    'check',
    'uncheck',
    'hover',
    'focus',
    'fill',
    'press',
    'select',
    'wait'
  ]
  if (!types.includes(a.action)) throw Error('Unsupported action')
  string(a.target, 'target')
  if ('label' in a) string(a.label, 'label')
  if ('until' in a) string(a.until, 'until')
  if ('env' in a) {
    if (
      !['fill', 'select'].includes(a.action) ||
      !/^REPROPAIR_INPUT_[A-Z0-9_]+$/.test(a.env) ||
      'value' in a
    )
      throw Error('Use REPROPAIR_INPUT_* only for fill/select steps without a value')
  } else if (['press', 'fill', 'select'].includes(a.action)) {
    string(a.value, 'value', a.action !== 'press')
  } else if ('value' in a) throw Error('Unexpected action value')
  return a
}
export function validate(input) {
  keys(input, ['before', 'after', 'steps', 'check', 'title', 'setup', 'viewport'], 'journey')
  const {
    steps,
    setup = [],
    check,
    title = 'Browser regression',
    viewport = { width: 1024, height: 640 }
  } = input
  keys(viewport, ['width', 'height'], 'viewport')
  if (![viewport.width, viewport.height].every((n) => Number.isInteger(n) && n >= 240 && n <= 2560))
    throw Error('Invalid viewport')
  if (!Array.isArray(steps) || steps.length > 500 || !Array.isArray(setup) || setup.length > 40)
    throw Error('Expected up to 500 actions and 40 setup steps')
  keys(check, ['target', 'broken', 'fixed', 'kind', 'attribute', 'ready'], 'check')
  const kind = check.kind ?? 'text'
  if (!kinds.includes(kind)) throw Error('Invalid check kind')
  string(check.target, 'check.target')
  if (kind === 'attribute') string(check.attribute, 'check.attribute')
  if ('ready' in check) string(check.ready, 'check.ready')
  string(check.broken, 'check.broken', true)
  string(check.fixed, 'check.fixed', true)
  if (kind === 'pageerror' && (!check.fixed.trim() || !check.broken.trim()))
    throw Error('Provide the exact exception message and positive success text')
  if (kind === 'count' && ![check.broken, check.fixed].every((v) => /^(0|[1-9]\d*)$/.test(v)))
    throw Error('Count outcomes must be nonnegative integer strings')
  if (check.broken === check.fixed) throw Error('Broken and fixed outcomes must differ')
  return {
    title: string(title, 'title'),
    before: localURL(string(input.before, 'before')),
    ...(input.after === undefined ? {} : { after: localURL(string(input.after, 'after')) }),
    viewport,
    setup: setup.map(action),
    steps: steps.map(action),
    check: { ...check, kind }
  }
}

// These functions are also embedded verbatim in the standalone Playwright spec.
export async function guard(context, start) {
  const origin = new URL(start).origin
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return url.origin === origin ? route.continue() : route.abort('blockedbyclient')
  })
  await context.routeWebSocket('**/*', (ws) => ws.close())
}
export async function perform(page, step, inputs) {
  const locator = page.locator(step.target)
  const arg = step.env ? inputs[step.env] : step.value
  if (step.env && arg === undefined) throw Error('Set ' + step.env)
  switch (step.action) {
    case 'select':
      await locator.selectOption(arg)
      break
    case 'wait':
      await locator.waitFor({ state: 'visible' })
      break
    case 'press':
    case 'fill':
      await locator[step.action](arg)
      break
    case 'click':
    case 'dblclick':
    case 'hover':
    case 'focus':
    case 'check':
    case 'uncheck':
      await locator[step.action]()
      break
    default:
      throw Error('Unsupported action')
  }
  if (step.until) await page.locator(step.until).waitFor({ state: 'visible' })
}

export async function readOutcome(page, check) {
  const loc = page.locator(check.target)
  if (check.kind === 'count') return String(await loc.count())
  if (check.kind === 'attribute') return loc.getAttribute(check.attribute)
  if (check.kind === 'value') return loc.inputValue()
  if (!(await loc.isVisible())) return null
  return (await loc.innerText()).replace(/\s+/g, ' ').trim()
}
export async function assess(page, check, want, timeout, stable) {
  if (check.ready) await page.locator(check.ready).waitFor({ state: 'visible', timeout })
  const end = Date.now() + timeout
  let value = null
  let since = 0
  do {
    const now = Date.now()
    const next = await readOutcome(page, check)
    if (next !== value) since = now
    value = next
    if (value === want && now - since >= stable) return 'match'
    await new Promise((resolve) => setTimeout(resolve, 25))
  } while (Date.now() < end)
  if (value === null) return 'missing'
  if (value === want) return 'unstable'
  return value === (want === check.fixed ? check.broken : check.fixed) ? 'opposite' : 'different'
}
