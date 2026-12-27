# Ten fixes, two search strategies

Open a dropdown, press Escape, reopen it and press ArrowDown. Which item is highlighted? Choices.js 11.2.3 returns to Maple. In 11.2.4 the highlight moves to Mango. The chosen option is still Maple. [Upstream change](https://github.com/Choices-js/Choices/pull/1400) · [Interactive replay](https://github.com/sqa2022/repropair/releases/download/v0.1.0/choices-1400.html)

![Choices.js replay](../docs/choices.png)

The recording had 13 actions. Five survived, including a final click to read the highlight. The earlier two ArrowDown presses were unnecessary. In the separate visual replay, skipping the second open gave inconsistent results across trials, so the step stayed in the test. All three fresh confirmations of the retained sequence agreed.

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

| Change | Behavior checked | Actions | Candidates, chunks / linear |
| --- | --- | ---: | ---: |
| [Choices #1322](https://github.com/Choices-js/Choices/pull/1322) | Unlimited search results | 9 → 2 | 9 / 12 |
| [Choices #1366](https://github.com/Choices-js/Choices/pull/1366) | Disable search on multiple select | 8 → 1 | 5 / 9 |
| [Choices #1391](https://github.com/Choices-js/Choices/pull/1391) | Text dropdown ARIA state | 9 → 1 | 5 / 10 |
| [Choices #1400](https://github.com/Choices-js/Choices/pull/1400) | Keyboard navigation after Escape | 13 → 5 | 19 / 17 |
| [Day.js #2231](https://github.com/iamkun/dayjs/pull/2231) | Year padding | 12 → 2 | 10 / 18 |
| [Day.js #2367](https://github.com/iamkun/dayjs/pull/2367) | Millisecond rounding | 12 → 2 | 10 / 18 |
| [Day.js #2878](https://github.com/iamkun/dayjs/pull/2878) | Australian ordinal | 12 → 2 | 10 / 18 |
| [Day.js #2930](https://github.com/iamkun/dayjs/pull/2930) | Italian relative time | 12 → 2 | 10 / 18 |
| [Day.js #3012](https://github.com/iamkun/dayjs/pull/3012) | Partial locale update | 12 → 2 | 10 / 18 |
| [Day.js #3016](https://github.com/iamkun/dayjs/pull/3016) | Unsupported year token | 12 → 2 | 10 / 18 |
| **Total** | | **111 → 21** | **98 / 156** |

These are ten upstream changes exercised in purpose-built local pages. Some version pairs span more than one patch release. We scripted the journeys with extra navigation, notes and repeated inputs. The six Day.js cases share one interaction pattern. The collection measures reproducibility and search work on these fixtures. It is too small to estimate average savings on production agent sessions.

Both strategies got the same retained lengths. Group deletion tried **37.2% fewer unique candidates** in total. It lost on #1400, trying 19 candidates against the linear baseline’s 17. There were 204 versus 319 isolated browser contexts, including three fresh confirmation pairs per retained trace. The second build is skipped when the first one already fails. A candidate count is not a wall-time estimate.

This run used Edge on Windows, Playwright 1.66.1, two concurrent workers, one search probe per candidate, a 700 ms action timeout and a 100 ms stable interval within 280 ms. Search order can matter on asynchronous pages. `npm run bench` writes fresh logs under `out/bench`. A failed original or confirmation makes the run exit nonzero.
