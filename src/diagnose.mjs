// Diagnostics deliberately omit page data, input values and raw Playwright errors.
export function diagnose(error, journey) {
  const rawState = error.state || 'invalid'
  const [build, reason] = rawState.includes('/') ? rawState.split('/') : [undefined, rawState]
  const step = /^blocked-step-(\d+)$/.exec(reason)?.[1]
  const action = step ? journey?.steps?.[Number(step) - 1]?.action : undefined
  const hints = {
    navigation:
      'Check the local server, its port and the start path. The first document must return a successful HTTP response.',
    setup: 'Check the pinned setup against both builds. Reset test data before each run.',
    opposite:
      build === 'before'
        ? 'The old build already returns the desired value. Verify the start state and the recorded failure.'
        : 'The patched build still returns the original failure value. Verify that the patch is deployed.',
    different:
      'The page reached a third value. Verify the fixture, the exact expected strings and the completion marker.',
    missing:
      'The result element was not visible or has no such attribute. Check the locator and --ready.',
    check: 'Check that the result selector matches one element and that the completion marker appears.',
    'no-exception': 'The old build did not throw the exact exception during observation.',
    'page-error':
      'The page threw an unexpected exception. Inspect it before trusting any visible result.',
    popup: 'This journey opened a second page. Capture a single-page path.',
    unstable:
      'Repeated observations disagreed. Wait for a completion marker and isolate server state before retrying.'
  }
  return {
    ok: false,
    state: rawState,
    build,
    step: step ? Number(step) : undefined,
    action,
    confirmation: error.confirmation,
    observations: error.observations,
    message: error.message,
    hint: step
      ? 'Check the target and its prerequisites for original step ' +
        step +
        ' (' +
        action +
        '). An unreachable action cannot prove a fix.'
      : hints[reason]
  }
}

export function inspect(parsed, showValues = false) {
  return {
    actions: parsed.steps.length,
    ignored: parsed.ignored,
    viewport: parsed.viewport,
    inputVariables: Object.keys(parsed.inputs),
    failures: parsed.failures.map(({ at, expression, check }, i) => ({
      number: i + 1,
      afterStep: at,
      expression,
      supported: !!check,
      ...(check && showValues ? { check } : {})
    }))
  }
}
