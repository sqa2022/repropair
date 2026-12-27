# ReproPair

**把 Playwright 的失败记录缩成一条回归测试，旧版能复现原错，修复版能通过。**

[English](README.md) · [下载中文回放](https://github.com/sqa2022/repropair/releases/download/v0.2.0/cart-zh.html) · [10 个修复案例](bench/README.md) · [Agent Skill](skills/repropair/SKILL.md) · [CI](https://github.com/sqa2022/repropair/actions/workflows/check.yml)

在购物单里删燕麦，消失的却是咖啡。录下来的 18 步只需留下两步，先切到「待买」，再删燕麦。漏掉筛选，旧版也能删对。

![复现步骤和两个版本删掉的商品](docs/cart-zh.png)

## 在本机跑一次

准备 Node.js 20 或更新版本，以及 Chromium、Chrome 或 Edge。示例会启动本地服务、录制操作、删减步骤，再把最后两步放回两个版本各跑三遍。全程不用模型或 API 密钥。

```sh
npm install -D https://github.com/sqa2022/repropair/releases/download/v0.2.0/repropair-0.2.0.tgz
npx repropair demo --lang zh --out out/cart
```

打开 **`out/cart/report.html`**。左右方向键可以同步切换两个版本的画面，点击截图可以放大。展开「少做一步会怎样？」，就能看到每一步留下的原因。

缺浏览器时执行 `npx playwright install chromium`。如果已经克隆仓库，先运行 `npm ci`，再把示例中的 `npx repropair` 换成 `node bin/repropair.mjs`。在仓库根目录运行 `node test/check-spec.mjs out/cart` 可以单独检查导出的测试。只装了 Edge 时，先在 PowerShell 里执行 `$env:REPROPAIR_CHANNEL="msedge"`。

## 手上有失败的 trace.zip

把旧版和修复版分别跑在本机两个端口上。先看看记录里有哪些失败，再开始回放。

```sh
npx repropair inspect trace.zip
npx repropair trace trace.zip --before http://localhost:3000/cart --after http://localhost:3001/cart --lang zh --out out/bug
```

最后一条断言失败且结果明确时，工具会读出文本、数量、表单值或属性的实际值和预期值。遇到多个失败，可以用 `--failure 2` 选第二个。如果页面内容一直在变，或者断言用的是正则表达式，就要[明确指定检查项](docs/usage.md#choosing-the-failure)。

## 还没写测试

```sh
npx repropair record http://localhost:3000/cart --after http://localhost:3001/cart --screenshots --lang zh
```

在弹出的窗口里重现问题。按「点选结果」，点一下页面上出错的文字，填入正确结果，再按「开始回放」。录制条挡住页面时可以把它挪到上方。

## 修好后再测

还没写补丁时，可以先省略 `--after`，报告会标明只测过旧版。补丁就绪后，直接复用缩短的操作。

```sh
npx repropair verify out/bug/minimal.json --after http://localhost:3001/cart --json
```

| 文件 | 用途 |
| --- | --- |
| `regression.spec.mjs` | 放进 Playwright Test 项目，用 `REPROPAIR_URL` 切换测试地址 |
| `minimal.json` | 保存留下的操作和断言，供下一次复验 |
| `report.html` 和 `repro.md` | 离线查看结果，复制复现步骤。需要截图时加 `--screenshots` |
| `search.json` | 查看每次试删的步骤和结果，原始下标从 0 开始 |

旧版复现不了、新版仍有原错、按钮点不到，都会让验证失败。出错时查看 `failure.json`，里面会指出哪个版本出了问题。更多用法见[命令行和 Node API](docs/usage.md)。

## 在真实组件上测了什么

用 Choices.js 和 Day.js 的发布版本搭了 [10 组本地页面](bench/README.md)。操作脚本刻意加了绕路步骤。三种方法最后都把 111 步缩到 21 步，保留的位置也相同。

| 方法 | 试过的操作序列 | 浏览器上下文 |
| --- | ---: | ---: |
| 分组删除，默认 | 98 | 204 |
| 逐个删除 | 156 | 319 |
| 优先试最后几步，`--strategy tail` | 79 | 173 |

关键操作靠后时，先试最后几步比较划算。把关键步骤移到开头，结果就反过来了。完整搜索结束时，单独再删任何一步都没通过检查。仍可能存在别的更短组合。[算法与参考项目](docs/design.md)

当前支持本机单页应用，回放时拦截跨源 HTTP 请求、WebSocket 和 Service Worker。每次回放都会重建浏览器上下文，服务端写入仍会保留。请用可重置的测试数据。分享前检查网址、选择器、断言和截图。

采用 [MIT + NO CLAUDE（MITNC-1.0）](LICENSE)，第 2 条列明了 Anthropic 等排除对象。
