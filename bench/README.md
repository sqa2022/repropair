# Ten fixes, three search strategies

After Escape, reopening the dropdown and pressing ArrowDown leaves Maple highlighted in Choices.js 11.2.3. In 11.2.4 the highlight moves to Mango. The chosen option is still Maple. [Upstream change](https://github.com/Choices-js/Choices/pull/1400)

![Choices.js replay](../docs/choices.png)

The benchmark recording had 13 actions. Five survived, including a final click to read the highlight. The earlier two ArrowDown presses were unnecessary. In the visual replay, skipping the second open left no visible input for ArrowDown. Skipping ArrowDown lost the original symptom. All three fresh confirmations of the retained sequence agreed.

The [CLI demo](../example/trace.mjs) uses a separate six-action Playwright trace for the same regression. It asserts directly on the highlighted element and has no inspection button. Its four retained actions are excluded from the totals below.

## Reproduce

From the repository root, install the separate historical fixtures. The main CLI does not ship those dependencies.

```sh
npm ci
npm ci --prefix bench --ignore-scripts
node bench/inspect.mjs
node bench/one.mjs 1400
npm run bench
```

Use `node bench/one.mjs 1400 --serve` to keep both versions online and override `REPROPAIR_URL` with the printed address for each exported test run. The visual replay uses a styled host and default CLI search settings. The benchmark runs the plain fixture without screenshots.

## Observed results

[Recorded run](results.json) · [Action sequences and assertions](cases.mjs) · [Pinned package versions](package-lock.json)

| Change | Behavior checked | Actions | Candidates, chunks / linear / tail |
| --- | --- | ---: | ---: |
| [Choices #1322](https://github.com/Choices-js/Choices/pull/1322) | Unlimited search results | 9 → 2 | 9 / 12 / 9 |
| [Choices #1366](https://github.com/Choices-js/Choices/pull/1366) | Disable search on multiple select | 8 → 1 | 5 / 9 / 3 |
| [Choices #1391](https://github.com/Choices-js/Choices/pull/1391) | Text dropdown ARIA state | 9 → 1 | 5 / 10 / 3 |
| [Choices #1400](https://github.com/Choices-js/Choices/pull/1400) | Keyboard navigation after Escape | 13 → 5 | 19 / 17 / 16 |
| [Day.js #2231](https://github.com/iamkun/dayjs/pull/2231) | Year padding | 12 → 2 | 10 / 18 / 8 |
| [Day.js #2367](https://github.com/iamkun/dayjs/pull/2367) | Millisecond rounding | 12 → 2 | 10 / 18 / 8 |
| [Day.js #2878](https://github.com/iamkun/dayjs/pull/2878) | Australian ordinal | 12 → 2 | 10 / 18 / 8 |
| [Day.js #2930](https://github.com/iamkun/dayjs/pull/2930) | Italian relative time | 12 → 2 | 10 / 18 / 8 |
| [Day.js #3012](https://github.com/iamkun/dayjs/pull/3012) | Partial locale update | 12 → 2 | 10 / 18 / 8 |
| [Day.js #3016](https://github.com/iamkun/dayjs/pull/3016) | Unsupported year token | 12 → 2 | 10 / 18 / 8 |
| **Total** | | **111 → 21** | **98 / 156 / 79** |

These are ten upstream changes exercised in purpose-built local pages. Some version pairs span more than one patch release. We scripted the journeys with extra navigation, notes and repeated inputs. The six Day.js cases share one interaction pattern. The collection measures reproducibility and search work on these fixtures. It is too small to estimate average savings on production agent sessions.

All three strategies kept the same positions in each case. The tail strategy tested 79 unique candidates, 19.4% fewer than chunks (98) and 49.4% fewer than linear (156). Context counts were 173, 204 and 319 respectively, including three fresh confirmation pairs per retained trace. The second build is skipped when the first already rejects a candidate. These counts measure search work. Wall time also depends on timeouts, app speed and system load.

This run used Edge on Windows, Playwright 1.66.1, two concurrent workers, one search probe per candidate, a 700 ms action timeout and a 100 ms stable interval within 280 ms. Search order can matter on asynchronous pages. `npm run bench` writes fresh logs under `out/bench`. A failed original or confirmation makes the run exit nonzero.

## Does starting at the end always help?

Run `node bench/positions.mjs` to reproduce this [control](positions.json). Each input has 64 actions. A pure predicate accepts exactly the subsequences containing all the required positions. There is no browser or timing noise in this control.

| Required positions (1-based) | Chunks | Linear | Tail |
| --- | ---: | ---: | ---: |
| 1, 2 | 14 | 190 | 19 |
| 63, 64 | 9 | 66 | 5 |
| 1, 64 | 29 | 128 | 29 |
| 32, 33 | 29 | 128 | 34 |
| 2, 10, 21, 48, 62 | 89 | 233 | 94 |
| All 64 | 128 | 66 | 133 |

Tail is useful when most of the setup was exploratory. The first action can also matter, as the first row shows. This is why chunks remains the [default](../docs/design.md).
