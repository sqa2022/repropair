import { guard, localURL, readOutcome, assess } from './journey.mjs'

const literal = JSON.stringify
// Printed tests use plain Playwright calls. Preserve internal locators unless
// their public representation can be reconstructed without changing meaning.
function locator(target) {
  const role = /^internal:role=([a-z]+)\[name=("(?:[^"\\]|\\.)*")([is])\]$/.exec(target)
  const text = /^internal:(text|label)=("(?:[^"\\]|\\.)*")([is])$/.exec(target)
  const testId = /^internal:testid=\[data-testid=("(?:[^"\\]|\\.)*")s\]$/.exec(target)
  if (role)
    return (
      'page.getByRole(' +
      literal(role[1]) +
      ', { name: ' +
      literal(JSON.parse(role[2])) +
      ', exact: ' +
      (role[3] === 's') +
      ' })'
    )
  if (text)
    return (
      'page.getBy' +
      (text[1] === 'label' ? 'Label' : 'Text') +
      '(' +
      literal(JSON.parse(text[2])) +
      ', { exact: ' +
      (text[3] === 's') +
      ' })'
    )
  if (testId) return 'page.getByTestId(' + literal(JSON.parse(testId[1])) + ')'
  return 'page.locator(' + literal(target) + ')'
}
function renderStep(step) {
  const method = { select: 'selectOption', wait: 'waitFor' }[step.action] ?? step.action
  const arg = step.env
    ? 'input(' + literal(step.env) + ')'
    : step.action === 'wait'
      ? "{ state: 'visible' }"
      : step.value === undefined
        ? ''
        : literal(step.value)
  const lines = ['  await ' + locator(step.target) + '.' + method + '(' + arg + ')']
  if (step.until) lines.push('  await ' + locator(step.until) + ".waitFor({ state: 'visible' })")
  return lines
}

export function generateSpec(j, timing) {
  const { timeout, settle, observe } = timing
  const { title, before, after, check, steps, setup, viewport } = j
  const actions = [...setup, ...steps]
  const max = Math.max(30000, (actions.length * 2 + 5) * timeout + 3 * observe + 5000)
  const lines = [
    "import { test, expect } from '@playwright/test'",
    '',
    'const target = localURL(process.env.REPROPAIR_URL || ' + literal(after ?? before) + ')',
    'const check = ' + literal(check, null, 2),
    "test.use({ serviceWorkers: 'block', locale: 'en-US', timezoneId: 'UTC',",
    "  reducedMotion: 'reduce', viewport: " + literal(viewport) + ' })',
    '',
    'test(' + literal(title) + ', async ({ page, context }) => {',
    '  test.setTimeout(' + max + ')',
    '  page.setDefaultTimeout(' + timeout + ')',
    '  const errors = []',
    "  page.on('pageerror', () => errors.push('page-error'))",
    "  context.on('page', () => errors.push('popup'))",
    '  await guard(context, target)',
    '  const response = await page.goto(target, { timeout: ' + Math.max(timeout, 5000) + ' })',
    '  expect(response?.ok()).toBe(true)',
    '',
    ...actions.flatMap(renderStep),
    '',
    '  const status = await assess(page, check, check.fixed, ' + observe + ', ' + settle + ')',
    ...(check.kind === 'pageerror'
      ? [
          '  await page.waitForTimeout(' + observe + ')',
          '  expect(await readOutcome(page, check)).toBe(check.fixed)'
        ]
      : []),
    '  expect(new URL(page.url()).origin).toBe(new URL(target).origin)',
    '  expect(errors).toEqual([])',
    '  expect(status, "Expected " + JSON.stringify(check.fixed) + " at " + check.target).toBe("match")',
    '})',
    '',
    ...(actions.some((a) => a.env)
      ? [
          'function input(name) {',
          "  if (process.env[name] === undefined) throw Error('Set ' + name)",
          '  return process.env[name]',
          '}',
          ''
        ]
      : []),
    '// Local replay and observation helpers. This file needs only @playwright/test.',
    ...[localURL, guard, readOutcome, assess].map((f) => f.toString() + '\n')
  ]
  return lines.join('\n')
}
