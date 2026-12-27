---
name: repropair
description: Reduce a trusted local Playwright trace or browser journey to a short regression test. Use when reproducing a UI bug, comparing a broken and a patched build, or preparing a Playwright reproducer for a bug report.
---

Use an installed ReproPair CLI, a local project binary, or `node bin/repropair.mjs` from its checkout. Do not download an unrelated package by name. The source lives at https://github.com/sqa2022/repropair.

If the host supplies `reduce_playwright_trace`, use it with `{}` for a single final assertion or `{"failure":2}` for a specific failure. The host has already bound the trace and local URLs. Read `files.spec` and `files.journey` from the result. Require `state: "paired"` for a completed two-build reduction. If the tool returns `choose-failure`, use the reported failure numbers. If it returns `manual-check`, switch to an explicit CLI comparison with the known outcome.

For the CLI, identify the local start URL and one outcome the user can observe, including its exact broken and intended values. If the user has a fix, obtain a second local URL. Both builds must start from the same fixture state. Each trial can repeat writes. Use disposable test data, never a shared or production account. Fresh browser contexts do not undo server-side writes.

Inspect a trusted single-page Playwright archive first. Keep literal values out of logs unless needed. For one final failed literal assertion with a consistent observation, let the tool infer the comparison.

```sh
repropair inspect trace.zip --json
repropair trace trace.zip --before http://127.0.0.1:3000/settings --after http://127.0.0.1:3001/settings --out out/repro --json
```

If several failures appear, select the one that matches the reported bug with `--failure N`. If the ZIP lacks a suitable assertion, use an explicit comparison after the last action. Replace the example with the actual observations.

```sh
repropair trace trace.zip --before http://127.0.0.1:3000/settings --after http://127.0.0.1:3001/settings --target "[role=status]" --broken "Save failed" --fixed "Saved" --out out/repro
```

For a journey JSON, use `repropair reduce journey.json --out out/repro`. Pick an empty directory. Add `--before-only` if there is no patched build. In that case the test targets the expected behavior and should fail on the broken build.

Exit 1 writes `failure.json`. Read its build, step and hint. Exit 2 means the command or environment needs attention. Exit 3 marks a partial search even when the retained path replays. If the original fails to replay, check the selected outcome, initial data, selector and readiness marker. Use a visible `--ready` selector for delayed state. Preserve the original expectation. If repeated runs disagree, report the disagreement. Don't keep retrying until a case passes.

Recheck a new patch with `repropair verify out/repro/minimal.json --after URL --json` and require `paired: true` before claiming both builds were tested. Examine `search.json` for budget limits and `minimal.json` for retained steps. Run `regression.spec.mjs` with the project's Playwright Test setup against both local builds when available, overriding `REPROPAIR_URL` per invocation. The old build should fail on the specified outcome. Timeouts or missing elements do not verify a fix.

Return the observed before/after values and the paths to the spec, report and `repro.md`. Only include screenshots on request. Review selectors, URLs, assertions and any images before sharing. Keep raw traces local unless the user explicitly authorizes disclosure.
