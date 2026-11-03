# Pling · 命名与品牌

> **正式名**：`Pling`
> **中文名**：页灵
> **npm / GitHub 账号**：`plingjs`
> **npm scope**：`@plingjs/*`
> **GitHub 仓库**：`https://github.com/plingjs/pling`
> **许可证**：Apache-2.0
> **主标志**：Pling 精灵（深色与浅色两版）
> **辅助符号**：π（协议、装饰与矢量场景）
> **产品名**：Pling agent
> **Slogan**：
> - `Pling — Page Intelligence, Infinite Agents.`
> - `Pling：页面智能，无限代理。`

---

## 1. 为什么叫 Pling

**① Page + ling：页面与灵。**
`Pling` 取 `Page` 的开头，加上 `ling`（灵）——「页面的灵」，中文名就是 **页灵**。
它既像一个轻盈的助手名字，也直接说明这层能力属于页面，而不是又一个后端 agent。

**② 像工具，不像平台。**
`Pling` 短、好读、好拼，适合作为开发者每天 import 的名字：`createPling()`、`<AgentDock>`。
它不像「Platform」「Cloud」那样暗示一套庞大基础设施 —— Pling 先是页面里的一个小底座。

**③ π 作为视觉符号。**
圆周率无限不循环，对应「感知 → 规划 → 执行 → 反馈」永远在下一页继续；
π 也是数学里的基础常数，对应「页面智能的常数」：小、稳定、处处可用。
**π 作为辅助符号用于协议、装饰与需要矢量的场景，不再进入代码命名。**

**④ 中文「页灵」：页面自己的灵。**
不是外挂一个会猜 DOM 的机器人，而是让页面把「我知道我能做什么」说出来。

## 2. 写名字的约定

| 场合 | 写法 | 不要写成 |
| --- | --- | --- |
| 产品 / 项目名 | `Pling` | `pling`（句中）、`PLING`、`Pi` |
| 中文名 | 页灵 | — |
| 包名 / scope | `@plingjs/core`、`@plingjs/agent`、`@plingjs/vue` | `@pi/*`、`@pling/*` |
| 公开 API | `createPling` / `usePling` / `PlingOptions` / `PlingElement` / `PlingVue` / `PLING_KEY` | `createPi` / `createPing` / `PiOptions` |
| 自动生成的动作 id | `pling_reveal_*` / `pling_scroll_*` / `pling_resume_flow` | `pi_reveal_*`、`pi_scroll_*` |
| DOM 标记 | `data-pling-ui` / `data-pling-scope` / `data-pling-ignore` / `data-pling-field` | `data-pi-*` |
| 存储前缀 | `pling:<case>:todos` | `pi:*` |
| 网关头 / 服务名 | `x-pling-request-id` / `pling-gateway` | `x-pi-*` / `pi-gateway` |
| 视觉符号 | `π` | 代码里的 `pi` 前缀 |

**永远不要把公开 API 写成 `createPi` 或 `createPing`。** 产品名是 Pling，代码前缀也统一为 `Pling`。

## 3. 视觉

> 主标志源图：仓库根目录 `logo-dark.jpg` / `logo-light.png`。
> 站内资产：[`website/public/pling-mark-dark.png`](../website/public/pling-mark-dark.png)、
> [`website/public/pling-mark-light.png`](../website/public/pling-mark-light.png)。
> 辅助 π 矢量稿：[`website/public/pling.svg`](../website/public/pling.svg)。

站点导航在浅色主题使用深色稿，在深色主题使用浅色稿；首页主图同理。favicon
以 32px 深浅两版响应 `prefers-color-scheme`，并提供 192px、`favicon.ico` 与
180px Apple touch icon。不要把 1400px 源图直接放进 `website/public`。

### 3.1 标志：π 坐在一个开口的环里

```text
   ╭─────╮        · 环 r=38，右上留 75° 缺口
  ╱   ──   ╲      · 缺口 = 「闭环，但永不到头」：观察 → 思考 → 行动 → 再观察
 │   ╱  ╲   │     · 横线 = 页面；两条腿 = 通往操作的路
  ╲  ╱   ╲  ╱     · 整体一笔画得出来，任何尺寸都还认得出是 π
   ╰──────╯
```

| 元素 | 对应 |
| --- | --- |
| 环 | 闭环：感知 — 规划 — 执行 — 反馈 |
| 环上的缺口 | 无限不循环：不是固定脚本，永远在探索下一页；缺口也是入口 |
| 横线 | 页面（要被理解的那一层） |
| 两条腿 | 从页面通向操作的路径 |

工程参数（改的时候别破坏这几点）：

- `viewBox="0 0 100 100"`，描边 `stroke-width="10"`，`stroke-linecap/linejoin="round"`；
- 环：圆心 `(50,50)`、半径 `38`，路径 `M87.675 45.04 A 38 38 0 1 1 54.96 12.325`；
- π：横线 `M30 38 H70`，腿 `M40 38 L36 76` / `M60 38 L64 76`；
- 横线两端与环留约 6 个单位空隙，避免读成字母 `G`；
- 最小使用尺寸 20px。

### 3.2 品牌色：蓝

锚点 `#2e9df7`。白底上它偏亮，所以文字 / 实心块用深一档，锚点留给深色模式和高亮态：

| 用途 | 浅色 | 深色 |
| --- | --- | --- |
| 链接 / 强调文字 | `#1273cf` | `#2e9df7` |
| hover | `#1a8aea` | `#57b0f9` |
| 实心块 | `#1273cf` | `#2e9df7`（配深字 `#06263d`） |
| logo 渐变 | `#1273cf → #2e9df7`（135°） | |

色值集中在 `website/.vitepress/theme/custom.css` 的 `--vp-c-brand-*` 与 `--vp-button-brand-*`。

## 4. 代码里的命名

| 位置 | 现在 | 备注 |
| --- | --- | --- |
| 包名 | `@plingjs/core` / `agent` / `server` / `vue` / `case-0XX-…` | 业务案例 008 起 |
| 公开 API | `createPling` / `usePling` / `PlingOptions` / `PlingElement` / `PlingVue` / `PLING_KEY` | 尚未公开发布，一次换干净 |
| 自动生成的动作 id | `pling_reveal_<区域>` / `pling_scroll_<区域>` / `pling_resume_flow` | 会进模型上下文 |
| DOM 标记 | `data-pling-ui` / `data-pling-scope` / `data-pling-ignore` / `data-pling-field` | 开发者排查与框架排除 |
| 存储 / 注入 key | `pling:<case>:todos`、`PLING_KEY` | localStorage 与注入 key |
| 根包 | `package.json` 的 `name` = `plingjs`（private workspace 根） | 不发布 |
| 仓库目录 | 仍叫 `pageelf/` | 外部动作，不影响代码 |

### 4.1 唯一的例外：`archive/001–007`

它们是框架收敛前的逐版快照，**冻结只读**：

- 包名仍是 `@pageelf/case-0XX-…`；
- 源码里的 `pageelf_*` 常量、`createPageelfVue`、`PAGEELF_KEY` 是历史实现，与今天的 `@plingjs/*` 无关；
- `archive/` 不进本次改名范围。

### 4.2 改名的确定性

- 自动生成的动作 id 只换前缀，开发者给的 `scope.id` 不变；
- 存储 key 从 `pi:` 变成 `pling:`，旧 localStorage 数据不会自动迁移 —— 只影响演示数据，不影响业务正确性；
- 改完用 `pnpm check` + `pnpm typecheck` + `pnpm test` + `pnpm pack:check` 验证。
