# Recording and replay

Use a disposable local app. Run `node bin/repropair.mjs --help` for all flags. With the npm tarball installed in your project, the binary is `node_modules/.bin/repropair`.

## Choosing the failure

```sh
npx repropair inspect trace.zip --json
npx repropair trace trace.zip --before http://localhost:3000/cart --after http://localhost:3001/cart --failure 2
```

`inspect` reads the archive without opening the browser. It lists failure numbers (starting at 1), the number of preceding actions and which checks can be inferred. Add `--show-values` locally to view inferred selectors and outcomes. With `--json` the summary also lists input variable names. Keep the original ZIP private.

The importer looks for one final failed positive assertion with a literal expectation and a single consistent observed value. Supported comparisons are `toHaveText`, `toHaveCount`, `toHaveValue` and `toHaveAttribute`. The archive must include the comparison log. A specific `--failure N` uses the prefix through that assertion, excluding subsequent actions. Some traces contain only actions. Others have changing observations, regexes or negation. For these, give the full path an explicit check.

```sh
npx repropair trace trace.zip --before http://localhost:3000/cart --after http://localhost:3001/cart --target "#result" --broken "Removed Coffee" --fixed "Removed Oats"
```

For asynchronous pages, add `--ready "#saved"` to wait for a visible marker. To check a count, add `--kind count`. To check an attribute, pass `--kind attribute --attribute aria-expanded`. Manual checks apply **after all imported actions**. Use either a failure number or a manual check.

## Recording by hand

Try this with the demo server. Start `npx repropair serve`, then in another terminal run

```sh
npx repropair record http://127.0.0.1:4173/broken --after http://127.0.0.1:4173/fixed --screenshots
```

Click **To buy**, remove **Oats**, press **Pick result** and click **Removed Coffee**. Type **Removed Oats** in the recorder and press **Replay**. The picker click stays out of the recording. Close the window to cancel.

The recorder handles clicks, ordinary text inputs, checkboxes, radio buttons, single selects and a few navigation keys in input fields. It expects visible text for the result. A full page reload or popup ends recording. Avoid credentials, uploads, contenteditable and multi-select controls. Use the JSON format for custom waits or observations.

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
- Use one Playwright locator string per `target`. Supported actions are `click`, `dblclick`, `hover`, `check`, `uncheck`, `focus`, `wait` (visible), `fill`, `press` and `select`. Supply a string `value` for the last three. Optionally give actions readable `label`s. Set `"until":".menu.is-open"` on a step to require that a locator becomes visible after the action. Removing the action also removes its wait.
- For fill/select, `"env":"REPROPAIR_INPUT_NAME"` can replace `value`. The variable must be set when rerunning the exported test. Trace imports supply the original strings to the current run in memory. Use `--keep-values` only with public test data.
- `check.kind` defaults to visible `text` with whitespace collapsed and trimmed. Other kinds are `value`, `count` and `attribute` (also set `check.attribute`). Both outcomes are strings, including counts. Choose distinct outcomes. For a list that loads asynchronously, use a completion marker before counting rows.
- With `"kind":"pageerror"`, `broken` is an exact uncaught exception message during the action sequence or observation. On the patched build `fixed` must be the expected success text at `target`. An exception on load, an unrelated exception, a silent patch with no success text or an error on the patch fails the check.
- Set `check.ready` to a visible completion marker before polling. A match must last for `--settle` ms within the observation window. Use a selector such as `.choices.is-open input` to wait for a prerequisite before a key press.
- `viewport` accepts an object with numeric `width` and `height`. Browser contexts use en-US, UTC and reduced motion. A trace supplies its viewport when available. Pass credentials only via disposable local data.

## Automation

```sh
npx repropair reduce path/to/journey.json --out out/first --json
npx repropair verify out/first/minimal.json --after http://localhost:3001/cart --out out/followup --json
```

Use a fresh output directory for each run. `verify` skips the search and uses fresh confirmations only. `--before-only` removes a previously configured patch URL. The normal CLI prints progress on a terminal. `--json` emits one result for automation. On success, `kept` gives one-based positions. Check `paired` before treating a run as patch verification.

| Exit | Meaning |
| ---: | --- |
| 0 | Completed requested checks, or successful inspection |
| 1 | Original or confirmation rejected. See `failure.json` for the build, reason, hint and any blocked step. No spec is exported. |
| 2 | Invalid arguments, unsupported input or execution error |
| 3 | Candidate budget exhausted. The retained sequence passed fresh confirmation and is exported with `limited: true`. Further cuts may be possible. |

Default limits are 1,200 ms per action, 500 ms for the outcome window and 100 ms of stability. Adjust `--timeout`, `--observe` and `--settle` for the fixture. Use `--repeat` for successful probes during search and `--confirm` for the final fresh checks.

## Reading the evidence

The first build runs first. When it fails a condition there is no need to open the second. The log uses zero-based original positions. The HTML report uses one-based numbers. Each candidate gets at most two probes by default. A failed first probe rejects it. A success followed by a failure is marked `unstable`. Inconsistent final confirmation fails the command before exporting files.

| Status | Meaning |
| --- | --- |
| match | All requested builds reached their specified states |
| opposite | This build reached the other build's expected value |
| different | The observed value matched neither expectation |
| blocked-step-N | The Nth original action could not run |
| navigation, setup, page-error, popup, missing, check | A prerequisite, page or observation failed |
| no-exception | The specified exception did not occur on the old build |
| unstable | The result did not hold consistently |

A short trace is a witness for **the chosen observable**. Similar symptoms can have different causes. A complete search tests single deletions, with results cached by retained positions. It does not enumerate every possible subsequence. The default budget is 200 distinct sequences. Use `--strategy linear` as a baseline or `--strategy tail` to try short suffixes before group deletion. [Search details](design.md)

## Boundaries

Use one trusted local HTTP(S) origin per build. Fresh contexts isolate cookies and browser storage. They leave server and database state alone. The runner blocks other HTTP origins, WebSockets and service workers. It is not a sandbox for hostile content. Prefer a built static app or mock server over a hot-reload server.

The trace reader handles one browser page, one initial navigation, and sequential locator actions. It uses failed assertions to infer a check and skips reads, assertions and passive waits during replay. Use explicit readiness in JSON for timing-sensitive flows. It rejects unsupported operations such as additional navigations, raw mouse input, page evaluation, popups and failed actions. Event streams are limited to 32 MiB. Browser trace formats can change with Playwright releases.

Selectors, labels, URLs and expected strings remain in the JSON and spec. Key presses may include typed characters. Screenshots capture the viewport when enabled. Check every artifact before sharing. Files stay local until you choose to publish them.
