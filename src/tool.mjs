import { mkdir, mkdtemp } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { save, savedRun, saveFailure } from './artifacts.mjs'
import { run } from './browser.mjs'
import { inspect, diagnose } from './diagnose.mjs'
import { localURL } from './journey.mjs'
import { fromTrace, selectFailure } from './trace.mjs'

// The host chooses the trace, replay origins, budget and output root once.
// Do not spread model-supplied properties into run(), even after schema validation.
export async function createTraceTool({
  trace,
  before,
  after,
  out = 'out',
  budget = 200,
  repeat = 2,
  confirm = 3,
  channel,
  strategy = 'chunks'
}) {
  const original = localURL(before)
  const patch = after === undefined ? undefined : localURL(after)
  const root = resolve(out)
  const parsed = await fromTrace(trace)
  const { failures } = inspect(parsed)
  const choices = failures.filter((f) => f.supported).map((f) => f.number)
  const needsChoice = failures.length !== 1 || failures[0]?.afterStep !== parsed.steps.length
  const parameters = {
    type: 'object',
    properties: {
      failure: {
        type: 'integer',
        minimum: 1,
        description: 'One-based failed assertion number in the trace.'
      }
    },
    additionalProperties: false,
    required: needsChoice && choices.length ? ['failure'] : []
  }
  if (choices.length) parameters.properties.failure.enum = choices
  return {
    name: 'reduce_playwright_trace',
    description:
      'Reduce a Playwright failure and replay it against the configured local builds. Return test paths and the verification state.',
    parameters,
    failures,
    async execute(args = {}) {
      if (
        !args ||
        typeof args !== 'object' ||
        Array.isArray(args) ||
        Object.keys(args).some((key) => key !== 'failure') ||
        ('failure' in args && !choices.includes(args.failure))
      ) {
        return {
          schemaVersion: 1,
          ok: false,
          state: 'invalid',
          message: 'Expected a supported failure number only.',
          failures
        }
      }
      if (!choices.length) return { schemaVersion: 1, ok: false, state: 'manual-check', failures }
      if (needsChoice && args.failure === undefined)
        return { schemaVersion: 1, ok: false, state: 'choose-failure', failures }
      const { steps, check } = selectFailure(parsed, args.failure)
      const journey = { before: original, after: patch, steps, check, viewport: parsed.viewport }
      await mkdir(root, { recursive: true })
      const output = await mkdtemp(join(root, 'repro-'))
      let result
      try {
        result = await run(journey, {
          inputs: parsed.inputs,
          channel,
          budget,
          repeat,
          confirm,
          strategy
        })
      } catch (error) {
        if (!error.state) throw error
        return saveFailure(diagnose(error, journey), output)
      }
      await save(result, output)
      return savedRun(result, output)
    }
  }
}
