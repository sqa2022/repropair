# ReproPair

**Turn a Playwright trace into a short regression test that fails on the old build and passes on the fix.**

[中文](README.zh-CN.md) · [Download the interactive report](https://github.com/sqa2022/repropair/releases/download/v0.1.0/cart.html) · [Real library regressions](bench/README.md) · [Agent skill](skills/repropair/SKILL.md)

A browser agent took 18 actions in the grocery demo. Two matter. Filter the list, then remove Oats. The old build deletes Coffee. Skip the filter and both builds pass, hiding the bug.

![ReproPair showing the same two actions deleting Coffee on one build and Oats on the other](docs/cart.png)

## Run it

Node.js 20+ and Chromium, Chrome or Edge. The demo runs on loopback with disposable data. It records the clicks through Playwright, reads the ZIP, tries shorter paths, then rechecks the result in three fresh pairs of browser contexts.

```sh
git clone https://github.com/sqa2022/repropair.git
cd repropair
npm ci
npm run demo -- --out out/cart
```

If no browser is available, run `npx playwright install chromium`. The CLI also accepts `--channel msedge` or `--channel chrome`. For an existing project, [download the npm tarball](https://github.com/sqa2022/repropair/releases/download/v0.1.0/repropair-0.1.0.tgz) and run `npm install -D ./repropair-0.1.0.tgz`. Use the installed `repropair` binary in place of `node bin/repropair.mjs` below.

Open `out/cart/report.html` and click through the steps. The report shows what happened when each remaining action was removed. The other files are a runnable `regression.spec.mjs`, a reusable `minimal.json` and the candidate log in `search.json`.

To run the demo test yourself, leave `node bin/repropair.mjs serve` running and open another terminal in the checkout. Playwright Test defaults to its own Chromium installation.

```sh
npx playwright install chromium
npx playwright test out/cart/regression.spec.mjs
```

The spec points to the fixed demo. Set `REPROPAIR_URL=http://127.0.0.1:4173/broken` in the environment and rerun it to see the failing assertion. Or use `node test/check-spec.mjs out/cart` with the demo server stopped to check both versions on an ephemeral port.

## Bring a failing trace

Use a trusted [Playwright trace](https://playwright.dev/docs/trace-viewer) with a single browser page. Choose an observable difference that identifies the original bug. A wrong item name works better than a generic error banner.

```sh
node bin/repropair.mjs trace trace.zip --before http://127.0.0.1:3000/cart --after http://127.0.0.1:3001/cart --target "#result" --broken "Removed Coffee" --fixed "Removed Oats" --out out/bug
```

No fix yet? Omit `--after`. Only the broken build is checked, and the generated spec still asserts the intended result. Add `--ready "#saved"` for an async save, or `--kind count` for a list length. [Journey format, supported actions and recording API](docs/usage.md).

If you already have actions, use JSON. Start the demo server above to try this example.

```sh
node bin/repropair.mjs reduce example/cart.json --screenshots --out out/replay
```

Use resettable local fixtures. A fresh browser context clears client state but cannot roll back server writes. The runner restricts HTTP requests to each build's origin and blocks service workers and WebSockets. Avoid production data and untrusted archives. Imported fill and select strings become environment references in the output by default. Review URLs, selectors, labels, expected strings and optional screenshots before sharing.

## What survives a cut?

Every retained action must execute. The original build must reach the specified broken value, and the patched build must reach the expected value. A missing button, a timeout, a third outcome or an uncaught page error rejects the candidate. Each rejected candidate is recorded. A disagreement during final confirmation stops the export.

ReproPair first deletes contiguous groups, then tries single actions again after every successful cut. Completed searches give a sequence where no single deletion passed the configured checks. Other shorter paths may exist. A budget-limited search is marked in the report.

Across [10 historical fixes](bench/README.md) in Choices.js and Day.js, both strategies reduced **111 actions to 21**. Group deletion tested 98 candidate sequences. Single-action deletion tested 156. The inputs are scripted fixtures with deliberate detours, running real library versions. The measurement concerns these traces only.

## License

[MIT + NO CLAUDE, MITNC-1.0](LICENSE). This source-available license explicitly excludes Anthropic and other parties defined in Section 2. Third-party packages retain their own licenses.
