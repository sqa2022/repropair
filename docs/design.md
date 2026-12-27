# Preserving the failure during reduction

A UI test that compares only the selected value misses [Choices.js #1400](https://github.com/Choices-js/Choices/pull/1400). The selection stays on `linux-x64` in both versions. The highlight should move to `linux-arm64` after reopening the dropdown and pressing ArrowDown.

| Observed state after the four retained actions | 11.2.3 | 11.2.4 |
| --- | --- | --- |
| Selected value | `linux-x64` | `linux-x64` |
| Highlighted option | `linux-x64` | `linux-arm64` |

[The fixture](../example/index.html) loads each release from a pinned npm package with the same HTML, styles and options. [The original test](../example/trace.mjs) checks the highlighted option. Dropping the second open prevents the final keystroke. Dropping the final keystroke loses the observed failure. Both cuts are rejected.

The [browser runner](../src/browser.mjs) tries the old build first. It stops early if any retained action is blocked or the outcome differs from the recorded failure. On a match, it opens a clean context for the patch and requires the intended value. Each accepted sequence has to pass twice by default. Three final confirmation pairs run outside the search cache. If the two builds share state on a server, the fixture still needs its own reset.

## Projects that shaped the implementation

| Reference | What we took from it | Where to look |
| --- | --- | --- |
| [ReproCut](https://github.com/RealJasonHu/reprocut/blob/main/src/reducer.js) | Recheck the original and the result. Make an unfinished search visible. ReproPair budgets unique candidates separately from confirmations. | [Search](../src/reduce.mjs), [exit codes](usage.md#automation) |
| [ReproMin](https://github.com/robbyczgw-cla/repromin) | A shorter test can fail for an unrelated reason. Check failure identity before accepting a cut. Here the identity is an observable result, such as the text of the highlighted option. | [Checks](../src/journey.mjs), [negative tests](../test/browser.test.mjs) |
| [fast-replay](https://github.com/mukhrr/fast-replay) | Let people record a local failure by hand. The user picks the wrong text on the page and supplies the expected text once. | [Recorder](../src/record.mjs) |
| [Playwright Trace Viewer](https://playwright.dev/docs/trace-viewer) and [ProofShot](https://github.com/AmElmo/proofshot) | Link each action to what happened on screen. A single timeline moves through both builds. The report highlights the next target and explains the effect of omitting each step. | [Offline viewer](../src/report.mjs) |

These are design references. The [measurements](../bench/README.md) compare three search orders within ReproPair.

## Why this search order?

A journey is a sequence of original positions. Treating two identical clicks as interchangeable would break toggles. Each candidate keeps the order and changes only which positions survive. The initial sequence and the empty sequence are checked first.

- **chunks**, the default, tries removing contiguous groups. When large cuts fail, it reduces the group size.
- **tail** first tries suffixes of length 1, 2, 4, and so on. Agent exploration often precedes the few steps that trigger a bug. The first working suffix goes through group deletion. If no suffix works, group deletion starts from the whole sequence.
- **linear** goes straight to individual deletions.

All three finish by trying to delete each remaining action and restarting after a successful cut. For a deterministic check, completing this pass means no one remaining action can be dropped on its own. Two actions may still cancel one another out. Search history records which steps ran and which build rejected each candidate.

The [placement control](../bench/positions.mjs) shows the cost of guessing where the important actions are. On a 64-action input with both requirements at the start, tail needs 19 candidates and chunks needs 14. Put them at the end and the counts change to 5 and 9.

## What the result establishes

A passing pair demonstrates the chosen symptom and its expected replacement under the configured timeouts. Matching a string cannot identify the underlying cause. A delayed save can also fool a short observation window. Use a visible completion marker and check an outcome specific enough to distinguish the original bug. The [benchmark](../bench/README.md) records a separate, longer version of this fixture with an explicit inspection step.
