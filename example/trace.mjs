import { expect } from '@playwright/test'
import { capture } from '../src/capture.mjs'

export const trigger = '.choices:not(.is-open) .choices__inner'
export const field = '.choices.is-open input.choices__input--cloned'
export const highlighted = '.choices__item--choice.is-highlighted'

// No fixture code branches on the release. Read the actual highlighted option.
export async function exercise(page) {
  const open = page.locator(trigger)
  const input = page.locator(field)
  await open.click()
  await input.press('ArrowDown')
  await input.press('ArrowDown')
  await input.press('Escape')
  await open.click()
  await input.press('ArrowDown')
  await expect(page.locator(highlighted)).toHaveText('linux-arm64', { timeout: 700 })
}

export async function demoJourney(browser, server) {
  const { journey } = await capture(
    browser,
    {
      before: server.before,
      after: server.after,
      title: 'Choices.js #1400 · ArrowDown after Escape',
      viewport: { width: 600, height: 430 }
    },
    async (page) => {
      try {
        await exercise(page)
      } catch (error) {
        if (!error.matcherResult) throw error
      }
    }
  )
  if (
    journey.steps.length !== 6 ||
    journey.check.target !== highlighted ||
    journey.check.broken !== 'linux-x64' ||
    journey.check.fixed !== 'linux-arm64'
  )
    throw Error('Unexpected Choices.js trace. Check the installed fixture versions.')
  for (const step of journey.steps) {
    step.label = step.action === 'click' ? 'Open dropdown' : step.value
    if (step.value === 'Escape') step.until = trigger
  }
  return journey
}
