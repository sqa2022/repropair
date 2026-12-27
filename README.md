# ReproPair

**Turn a failed Playwright trace into a short test that fails on the old build and passes on the fix.**

[中文](README.zh-CN.md) · [Download a replay](https://github.com/sqa2022/repropair/releases/download/v0.2.0/cart.html) · [10 library fixes](bench/README.md) · [Agent skill](skills/repropair/SKILL.md) · [CI](https://github.com/sqa2022/repropair/actions/workflows/check.yml)

The grocery demo records 18 clicks. Two matter. Filter the list to **To buy**, then remove **Oats**. The old build deletes Coffee. Skip the filter and the old build passes the test too.

![A pair of replays showing which item disappeared and why each click stayed](docs/cart.png)

## Try it

Use Node.js 20+ with Chromium, Chrome or Edge. The demo starts its own local server and records a Playwright trace. It needs no API key.

```sh
npm install -D https://github.com/sqa2022/repropair/releases/download/v0.2.0/repropair-0.2.0.tgz
npx repropair demo --out out/cart
```

Open **`out/cart/report.html`**. Press ← or → to step through the builds together. Click either screenshot to zoom. The table below the replay shows what went wrong when each click was removed.

If your machine has no supported browser, run `npx playwright install chromium`. To work from source, clone the repo, run `npm ci` and replace `npx repropair` with `node bin/repropair.mjs`. Run `node test/check-spec.mjs out/cart` from the checkout to test the exported file against both demo builds.

## Start with a failed CI run

Download a trusted Playwright Test `trace.zip`. Run the old and patched versions on local ports with resettable test data.

```sh
npx repropair inspect trace.zip
npx repropair trace trace.zip --before http://localhost:3000/cart --after http://localhost:3001/cart --out out/bug
```

ReproPair reads the observed and expected values from a single, unambiguous failed assertion. It recognizes literal text, count, value and attribute checks. If several failed, select one with `--failure 2`. For a trace without a suitable assertion, [supply the exact result](docs/usage.md#choosing-the-failure).

## Record a bug by hand

```sh
npx repropair record http://localhost:3000/cart --after http://localhost:3001/cart --screenshots
```

Reproduce the bug in the window that opens. Choose **Pick result**, click the incorrect text and enter what it should say. **Replay** starts the search. You can move the recorder bar if it covers part of the page.

![Picking the wrong text in the local recorder](docs/recorder.png)

## Keep the test

| Output | Use it for |
| --- | --- |
| `regression.spec.mjs` | Run the retained actions with Playwright Test. The test needs only `@playwright/test`. Override the target with `REPROPAIR_URL`. |
| `minimal.json` | Check another build without repeating the search. |
| `report.html` and `repro.md` | Inspect the evidence offline or copy the steps into a bug report. Add `--screenshots` for images. |
| `search.json` | Review each candidate, including failed attempts and repeated observations. |

Still working on the fix? Omit `--after`. The report marks the old build as the only one tested. Once the patch is ready, reuse the short journey.

```sh
npx repropair verify out/bug/minimal.json --after http://localhost:3001/cart --json
```

If the old build stops reproducing, the patch still fails or a click gets blocked, the command writes `failure.json` and exits nonzero. [CLI, JSON format and Node API](docs/usage.md) · [Search algorithm and design references](docs/design.md)

## What survived the search?

On [ten historical fixes in Choices.js and Day.js](bench/README.md), all three strategies retained the same **21 of 111 actions**. The fixtures use real library releases and scripted detours.

| Strategy | Unique candidates | Browser contexts |
| --- | ---: | ---: |
| Group deletion, default | 98 | 204 |
| Individual deletion | 156 | 319 |
| Try short suffixes first, `--strategy tail` | 79 | 173 |

The suffix search helps when the important actions come last. [Moving them to the start](bench/README.md#does-starting-at-the-end-always-help) reverses the advantage. A completed search checks every remaining single deletion. Shorter combinations can still exist.

Each candidate runs in fresh browser contexts. Server writes persist, so use disposable local fixtures. Replay is limited to one page and one HTTP(S) origin per build. It blocks cross-origin HTTP requests, WebSockets and service workers. Review URLs, selectors, labels, checks and images before sharing. [Details](docs/usage.md#boundaries)

## License

[MIT + NO CLAUDE, MITNC-1.0](LICENSE). Section 2 lists the excluded parties, including Anthropic. Third-party packages retain their own licenses.
