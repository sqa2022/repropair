# ReproPair

**把浏览器 Agent 的一长串操作，缩成一条能验证修复的 Playwright 测试。**

[English](README.md) · [下载中文交互报告](https://github.com/sqa2022/repropair/releases/download/v0.1.0/cart-zh.html) · [10 个实际修复案例](bench/README.md) · [Agent Skill](skills/repropair/SKILL.md)

购物单里点的是燕麦，删的却是咖啡。18 步操作里有两步不能省。先切到「待买」，再删燕麦。如果漏掉筛选，旧版也能删对，测试就失去了意义。

![删除商品的双版本对照](docs/cart.png)

## 在本机跑一次

准备 Node.js 20 或更新版本，以及 Chromium、Chrome 或 Edge。示例会在本地起一个临时服务，录制真实点击，然后尝试删步骤。

```sh
git clone https://github.com/sqa2022/repropair.git
cd repropair
npm ci
npm run demo -- --lang zh --out out/cart
```

浏览器缺失时执行 `npx playwright install chromium`。打开 `out/cart/report.html`，点任意一步对照两版页面。报告下方可以看到每一步为什么保留。输出目录需为空，省略 `--out` 会自动新建目录。

- `regression.spec.mjs` 可单独放进 Playwright Test。默认检查预期结果，可以用环境变量 `REPROPAIR_URL` 切换版本。
- `minimal.json` 记录缩短后的操作和断言，适合继续调试。
- `search.json` 保存每次尝试的步骤编号和判定。编号从 0 开始。

要验证导出的测试，在项目根目录跑 `node test/check-spec.mjs out/cart`。如果只装了 Edge，PowerShell 中先执行 `$env:REPROPAIR_CHANNEL="msedge"`。这条命令会检查旧版是否按预期失败、修复版是否通过。

## 换成自己的项目

让两个版本分别在本机运行。指定一个可以区分原错和正确行为的页面结果。下例里的网址、选择器和结果要换成自己的。

```sh
node bin/repropair.mjs trace trace.zip --before http://127.0.0.1:3000/cart --after http://127.0.0.1:3001/cart --target "#result" --broken "Removed Coffee" --fixed "Removed Oats" --lang zh
```

还没修好就去掉 `--after`。异步请求需要等到保存结束，可加 `--ready "#saved"`。已有操作列表也能直接用 [JSON](example/cart.json)。更多选项见[用法](docs/usage.md)。

每次回放都会新建浏览器上下文。服务端数据要自行准备成可重置的测试数据。当前只支持本机单页流程，拦截跨源 HTTP 请求、WebSocket 和 Service Worker。默认用环境变量代替导入的填表和选择值。分享前检查网址、断言、选择器和标签。自己的记录默认不截图，需要时加 `--screenshots`。

## 实测

在 Choices.js 和 Day.js 的 10 组历史版本上，两种算法都把 111 步缩到了 21 步。分组删除尝试了 98 组操作，逐步删除尝试了 156 组。操作是为实验编写的，包含刻意加入的绕路步骤。默认额外确认三次。搜索结束后只能说明逐个再删一步都没有通过当次验证。达到预算会单独标记。

采用 [MIT + NO CLAUDE（MITNC-1.0）](LICENSE)，第 2 条列明了 Anthropic 等排除对象。
