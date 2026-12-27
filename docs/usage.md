# Recording and replay

Use a disposable local app. Run `node bin/repropair.mjs --help` for all flags. With the npm tarball installed in your project, the binary is `node_modules/.bin/repropair`.

## Starting with an agent run

If your test already emits a [Playwright trace](https://playwright.dev/docs/trace-viewer), use the `trace` command in the [quickstart](../README.md). The importer reads Playwright browser event streams from ZIPs, including Playwright Test failure archives. The ZIP must be trusted. Recording with the bundled Playwright version gives the most predictable results.

For a Node agent using Playwright, wrap the browser actions in `capture`. Here is a complete example with the grocery server running. Save as an .mjs file in a project where the tarball is installed.

```js
import { launch, capture, run, save } from 'repropair'

const browser = await launch()
try {
  const { journey, inputs } = await capture(browser, {
    title: 'Remove a filtered grocery',
    before: 'http://127.0.0.1:4173/broken',
    after: 'http://127.0.0.1:4173/fixed',
    check: { target: '#result', broken: 'Removed Coffee', fixed: 'Removed Oats' }
  }, async page => {
    await page.locator('#more-tea').click()
    await page.getByRole('button', {name: 'To buy'}).click()
    await page.locator('#drop-oats').click()
  })
  const result = await run(journey, {browser, inputs, screenshots: true})
  await save(result, 'out/grocery')
} finally {
  await browser.close()
}
```

Capture navigates to the starting URL for you, records a temporary ZIP and removes it after import. Keep the flow linear. Record the actions that reach the bad state, then express the assertion in `check`.

## Writing a journey

```json
{
  "title": "Remove a filtered grocery",
  "before": "http://127.0.0.1:4173/broken",
  "after": "http://127.0.0.1:4173/fixed",
  "setup": [{"action":"wait","target":"#all"}],
  "steps": [
    {"action":"click","target":"#more-tea"},
    {"action":"click","target":"#todo"},
    {"action":"click","target":"#drop-oats"}
  ],
  "check": {"target":"#result","broken":"Removed Coffee","fixed":"Removed Oats"}
}
```

- `before` is required. Omit `after` to collect a repro before a fix exists. The test will still assert `fixed` and should fail on the old build. Use a separate port for each build if needed.
- `setup` runs before every candidate and stays in the exported test. Pin any local reset button here. The search changes only `steps`. A bug visible on load may yield an empty list.
- Use one Playwright locator string per `target`. Supported actions are `click`, `dblclick`, `hover`, `check`, `uncheck`, `focus`, `wait` (visible), `fill`, `press` and `select`. Supply a string `value` for the last three. Optionally give actions readable `label`s.
- For fill/select, `"env":"REPROPAIR_INPUT_NAME"` can replace `value`. The variable must be set when rerunning the exported test. Trace imports supply the original strings to the current run in memory. Use `--keep-values` only with public test data.
- `check.kind` defaults to visible `text` with whitespace collapsed and trimmed. Other kinds are `value`, `count` and `attribute` (also set `check.attribute`). Both outcomes are strings, including counts. Choose distinct outcomes. Match a specific row, rather than counting a table that might still be loading.
- Set `check.ready` to a visible completion marker before polling. A match must last for `--settle` ms within the observation window. Use a selector such as `.choices.is-open input` to wait for a prerequisite before a key press.
- `viewport` accepts an object with numeric `width` and `height`. Browser contexts use en-US, UTC and reduced motion. A trace supplies its viewport when available. Pass credentials only via disposable local data.

## Reading the evidence

The first build runs first. When it fails a condition there is no need to open the second. The log uses zero-based original positions. The HTML report uses one-based numbers. Each candidate gets at most two probes by default. A failed first probe rejects it. A success followed by a failure is marked `unstable`. Inconsistent final confirmation fails the command before exporting files.

| Status | Meaning |
| --- | --- |
| match | All requested builds reached their specified states |
| opposite | This build reached the other build's expected value |
| different | The observed value matched neither expectation |
| blocked-step-N | The Nth original action could not run |
| navigation, setup, page-error, popup, missing, check | A prerequisite, page or observation failed |
| unstable | The result did not hold consistently |

A short trace is a witness for **the chosen observable**. Similar symptoms can have different causes. A complete search tests single deletions, with results cached by retained positions. It does not enumerate every possible subsequence. The default budget is 200 distinct sequences. Use `--strategy linear` as a baseline.

## Boundaries

Use one trusted local HTTP(S) origin per build. Fresh contexts isolate cookies and browser storage. They leave server and database state alone. The runner blocks other HTTP origins, WebSockets and service workers. It is not a sandbox for hostile content. Prefer a built static app or mock server over a hot-reload server.

The trace reader handles one browser page, one initial navigation, and sequential locator actions. It skips reads, assertions and passive waits. Use explicit readiness in JSON for timing-sensitive flows. It rejects unsupported operations such as additional navigations, raw mouse input, page evaluation, popups and failed actions. Event streams are limited to 32 MiB. Browser trace formats can change with Playwright releases.

Selectors, labels, URLs and expected strings remain in the JSON and spec. Key presses may include typed characters. Screenshots capture the viewport when enabled. Check every artifact before sharing. Files stay local until you choose to publish them.
