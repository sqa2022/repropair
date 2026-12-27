# ReproPair

Reduce a failing Playwright `trace.zip` to a regression test. Each cut must reproduce the original failure on one build and reach the expected result on the other.

[Agent API](#agent-api) · [CLI](docs/usage.md) · [Generated test](https://github.com/sqa2022/repropair/releases/download/v0.3.0/regression.spec.mjs) · [Benchmark](bench/README.md) · [CI](https://github.com/sqa2022/repropair/actions/workflows/check.yml)

```sh
npm install -D https://github.com/sqa2022/repropair/releases/download/v0.3.0/repropair-0.3.0.tgz
npx repropair trace trace.zip --before http://localhost:3000 --after http://localhost:3001 --json
```

Use a trusted single-page trace and resettable local builds. The command reads one failed literal assertion from the trace. If several failed, run `npx repropair inspect trace.zip --json` and select one with `--failure N`.

## Agent API

Give a coding agent one tool for the current failure. The host binds the archive, local URLs, output directory and replay budget. The model can select a failed assertion by number.

```js
import { createTraceTool } from 'repropair'

const tool = await createTraceTool({
  trace: 'trace.zip',
  before: 'http://localhost:3000',
  after: 'http://localhost:3001',
  out: 'out',
  budget: 100
})

const { name, description, parameters } = tool  // JSON Schema for the tool call
const result = await tool.execute({})          // or { failure: 2 }

if (result.state === 'paired') {
  console.log(result.files.spec)
} else {
  console.log(result.state, result.hint ?? result.failures)
}
```

Register `name`, `description` and `parameters` with your tool runner. Pass the decoded arguments to `execute`. Each call writes to a new directory. The CLI and tool return the same replay result format. [Result fields and failure handling](docs/usage.md#automation) · [Agent skill](skills/repropair/SKILL.md)

| State | What the agent can do |
| --- | --- |
| `paired` | Run `files.spec` in Playwright Test. The same actions reproduced the reported bug and passed on the patch. |
| `before-only` | Save `files.journey` for a later patch. Only the failure was verified. |
| `after/opposite` | Inspect the patch. The original failure is still present. |
| `before/blocked-step-N` | Inspect the Nth action and its prerequisites. |
| `limited` | Use the confirmed reproducer or raise the search budget. Single deletions may remain. |

## Reproduce Choices.js #1400

```sh
npx repropair demo --out out/choices
```

[Choices.js #1400](https://github.com/Choices-js/Choices/pull/1400) affects keyboard navigation after Escape. The selected value stays the same on both releases. The **highlighted option** diverges after ArrowDown.

```js
await expect(page.locator('.choices__item--choice.is-highlighted')).toHaveText('linux-arm64')
```

ReproPair removes two earlier ArrowDown presses from the [six-action trace](example/trace.mjs). The remaining four actions fail on 11.2.3 and pass on 11.2.4. [Download the offline replay](https://github.com/sqa2022/repropair/releases/download/v0.3.0/choices-1400.html).

![The same four actions leave different options highlighted in Choices.js 11.2.3 and 11.2.4](docs/choices-1400.png)

## Run the exported test

Leave `npx repropair serve` running. In another terminal, run the exported test against the fixed version. Set `REPROPAIR_URL=http://127.0.0.1:4173/11.2.3` to check the original failure.

```sh
npx playwright test out/choices/regression.spec.mjs
```

The spec depends only on `@playwright/test`. The other outputs are `minimal.json` for replay, `search.json` for candidate outcomes, `report.html` for offline inspection and `repro.md` for the issue description. To check a later patch without repeating the search, run `npx repropair verify out/choices/minimal.json --after http://127.0.0.1:4173/11.2.4 --json`.

## Search cost

On [10 historical fixes](bench/README.md) in Choices.js and Day.js, all three methods retained the same 21 of 111 actions. The inputs use published library releases and scripted detours.

| Search order | Unique candidates | Browser contexts |
| --- | ---: | ---: |
| Group deletion (default) | 98 | 204 |
| Single deletions | 156 | 319 |
| Short suffixes first (`--strategy tail`) | 79 | 173 |

Suffix probes help when the relevant actions come last. [Moving them to the start](bench/README.md#does-starting-at-the-end-always-help) reverses the advantage. A complete search checks each remaining single deletion. Other shorter combinations may exist. [Algorithm and references](docs/design.md)

## Requirements

Node.js 20+ and Chromium, Chrome or Edge. Run `npx playwright install chromium` if needed. Replay runs locally without a model. The runner blocks cross-origin HTTP requests, WebSockets and service workers. Browser contexts isolate client state. Server writes persist across trials. [Supported actions and limits](docs/usage.md#boundaries)

[MIT + NO CLAUDE (MITNC-1.0)](LICENSE). Section 2 lists the excluded parties, including Anthropic.
