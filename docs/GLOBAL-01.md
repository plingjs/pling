# Pling 全球化与多语言策略（English-first）

> 状态：决策基线（2026-10-23）
> 范围：框架 UI、文档站、公开仓库、品牌表达与发布节奏。
> 商业化另立文档；本文只回答「以什么语言、什么公开面、什么顺序走向国际」。

## 0. 结论

Pling 采用 **English-first**：

- 英文是产品、文档与公开仓库的 **source of truth**。
- 中文是第一优先翻译，不是附属语言。
- 其他语言分层覆盖：UI 文案优先全量，文档只先翻高价值页面。
- 不主动以「中国公司 / 中国开发者」作为叙事入口；但法律主体、版权与维护者信息保持真实，不伪造来源。

这不是「翻译策略」，而是产品定位：先让英文世界的开发者、SaaS 团队和 Agent 厂商
无障碍理解、试用、接入和传播 Pling，再回流中文市场。

### 0.1 已定稿决策

| 项 | 定稿 |
| --- | --- |
| 代码许可证 | `Apache-2.0` |
| 协议规范 | `CC-BY-4.0`（规范文本）+ Apache-2.0（参考实现与一致性测试） |
| 默认 UI locale | `en-US` |
| 中文 | 第一优先完整翻译，`/zh` |
| npm scope / GitHub | `plingjs` / `plingjs` |
| 官网 | `https://plingjs.dev` |
| 公开仓库边界 | 剥离 `docs/`、`archive/`、`opensource/` 与默认的 `cases/`；`cases/` 仅按需导出 |
| 错误策略 | 见 `docs/ERRORS-01.md`：code 不翻译，message 可本地化 |
| 公开工作目录 | `/Users/mac/Workspace/Projects/plingjs-public`（由 `scripts/export-public.mjs` 生成） |

## 1. English-first 的默认值

| 面 | 默认 |
| --- | --- |
| 框架 UI locale | `en-US` |
| 内置第二语言 | `zh-CN` |
| 浏览器自动语言 | `locale: "auto"` 显式开启，默认不做隐式探测 |
| 运行时错误 | 英文文案；错误码保持语言无关 |
| 公开代码注释 / 测试名 / commit | 英文 |
| README / CONTRIBUTING / SECURITY / CHANGELOG | 英文 |
| 文档站 root | 英文 `/` |
| 中文文档 | `/zh` |
| 其他语言 | `/ja`、`/ko`、`/de`、`/fr`、`/es`、`/pt-BR` 等 |

模型层与 UI 层解耦：

- `ui.locale` 只控制界面文案；
- `agent.language` 控制 Agent 的回答语言；
- 内部 system prompt 语言独立维护，默认英文，不因 UI locale 改变；
- 高级用户可覆盖 `systemPrompt`，但这是高级能力，不进入主路径。

业务动作的 `label` / `description` 属于业务文案，由开发者自己的 i18n 负责；
框架只负责内置 UI、运行时提示与错误码到文案的映射。

## 2. 语言分层

### Tier 1：长期完整维护

- `en-US`：source of truth。
- `zh-CN`：第一优先完整翻译。

### Tier 2：首批国际市场

- `ja-JP`
- `ko-KR`
- `de-DE`
- `fr-FR`
- `es-ES`
- `pt-BR`

Tier 2 的 UI 文案可以一次配齐；文档只从 E3 的英文首发页面中选前 8 页翻译。

其余页面回退英文，并明确标记：

- `English fallback`
- `Community translation`
- `AI-assisted, reviewed` / `AI-assisted, unreviewed`

### Tier 3：后续按数据扩展

`it-IT`、`ru-RU`、`tr-TR`、`id-ID`、`vi-VN` 等按真实流量、社区贡献和商业需求再加。

**RTL 语言单独立项**：阿拉伯语、希伯来语不只是翻译，涉及布局、图标方向、滚动、
弹窗定位和文本输入，必须在 RTL 视觉与交互验收通过后再进入首发语言。

## 3. 文档站

### 3.1 目录

```text
content/tutorial/        # 章节正文：英文 source 与中文全量翻译成对存放
website/
  <section>/<slug>.md    # 英文路由与章节壳
  zh/<section>/<slug>.md # 中文路由与章节壳
  reference/
  spec/
```

英文占据 `/`，中文位于 `/zh`。正文只在 `content/tutorial/` 维护一份，页面壳通过
受控 include 引用对应语言；不要在 `website/` 再复制正文，也不要为中文另起一套结构。

### 3.2 首批英文页面（E3 launch set）

1. `website/index.md` — Home
2. `website/start/index.md` — Start here
3. `website/about/mission/why-a-capability-layer.md` — Why a capability layer
4. `website/vue/quick-start-add-pling-to-a-vue-app.md` — Vue quick start
5. `website/vue/installation-and-model-configuration.md` — Installation and model configuration
6. `website/concepts/how-pling-works.md` — Core Concepts
7. `website/react/quick-start-add-pling-to-a-react-app.md` — React quick start
8. `website/vanilla/quick-start-add-pling-to-a-vanilla-page.md` — Vanilla quick start
9. `website/operations/connect-a-model-gateway.md` — Model gateway
10. `website/surface/index.md` — Agent Surface
11. `website/reference/index.md` — Reference overview
12. `website/reference/surface-protocol.md` — Surface protocol
13. `website/releases/index.md` — Releases and upgrades
14. `website/security/index.md` — Security and trust
15. `website/examples/index.md` — Runnable examples

这 15 页是英文首发的**必须完成集**。其余页面可以英文回退或标为后续翻译；
不能为了让导航看起来完整而塞入未完成的机器翻译。

### 3.3 规则

- 英文文档是唯一 source of truth；中文是完整维护的翻译。
- 每个翻译页标记对应英文版本与状态；英文变更后，已有翻译若未同步必须显式标 stale。
- 不允许机器翻译后直接上线：AI 可以初翻，但术语、代码示例、安全说明必须人工复核。
- 代码块不翻译 API；只翻译注释与解释。中英文示例都必须能构建。
- locale 切换、搜索、`hreflang`、canonical、sitemap 与 404 回退一起做。
- 未翻译页面回退英文，不返回 404，也不伪装成已翻译。

## 4. 公开仓库与品牌面

公开仓库是产品面，不是工作现场。

### 4.1 公开面

- `packages/`：完整框架源码。
- `website/`：英文为主、多语言分区的文档站。
- 精选英文 examples / demos。
- `README.md`、`CONTRIBUTING.md`、`SECURITY.md`、`CHANGELOG.md`、`LICENSE`。
- 英文 issue / PR 模板与 discussions 入口。

### 4.2 内部面

- 中文设计讨论、实验记录、`archive/` 历史快照、未成熟案例：留在私有开发库，
  或通过发布脚本导出公开仓库，不直接暴露。
- 公开包内的新增代码注释、公开 API 文档、错误文案统一英文。
- 历史中文注释可渐进迁移，但新代码不再增加中文公开注释。

### 4.3 品牌与来源

- 对外用 Pling / Page Intelligence / π 的英文品牌叙事。
- 不主动强调国别、公司所在地或个人背景。
- 不伪造国籍、团队、公司或「made in」声明。
- LICENSE、版权主体、npm author、隐私政策与法律主体保持真实。
- 面向国际发布时，优先使用能签 DPA、支持全球支付与数据合规的主体与基础设施。

## 5. 架构影响

### 5.1 共享 UI 层

新增一个极薄的 `@plingjs/ui`（名称暂定），只承载：

- `en-US` / `zh-CN` / Tier 2 的 message catalog；
- locale 类型与 locale registry；
- 主题 token（CSS variables）；
- 公共文案与主题类型。

它不包含 Vue / React / Vanilla 组件，不复制执行逻辑。

开发者入口保持一个：

```ts
createPling({
  ui: {
    locale: "en-US",
    theme: "auto",
  },
})
```

### 5.2 错误码

`ACTION_NOT_FOUND`、`PERMISSION_DENIED`、`EXPECTATION_FAILED` 等错误码永远不翻译；
UI 只把稳定 code 映射成当前 locale 的文案。第三方 Agent 与日志始终读 code。

### 5.3 主题

三端共享同一套 CSS variables，不允许 Vue / React / Vanilla 各自维护一套颜色与圆角。
首批提供：

- `theme: "light" | "dark" | "auto"`
- `classNames`
- 关键插槽 / render prop

不做主题市场、不做 Shadow DOM、不引入 CSS-in-JS 运行时。

## 6. 非目标

- 不在首发时全量翻译所有案例、内部设计文档和 Benchmark 长文。
- 不把未审核的机器翻译直接发布为官方文档。
- 不在 RTL 验收前加入阿拉伯语 / 希伯来语。
- 不让中文内部文档、历史快照和实验记录出现在公开仓库第一屏。
- 不通过伪造来源或虚假团队信息制造「国际化」外观。

## 7. 实施顺序

### E0 · English-first 基线

- 许可证、商标、npm scope、GitHub org、版权主体与全球支付主体定稿；
- 公开仓库边界清理：内部文档、历史快照、实验案例是否随公开仓库发布；
- 默认 `en-US`、英文错误文案、错误码不翻译、中文第一优先翻译；
- 新增代码、测试名、commit、issue 模板与公开文案的英文规范；
- 文档 locale 架构与首批英文页面清单定稿（实际迁移放到 E3）。

### E1 · 共享 UI 基础层

- `@plingjs/ui`：message catalog + theme token；
- Vue 接入 `locale / theme / classNames`；
- 默认英文、`zh-CN` 切换、明暗与 `auto` 验证；
- `cases/071-vue-english-ui` 作为第一个可验证案例。

### E2 · 三端对齐

- 已落地：React / Vanilla 复用同一套 message key 与 CSS token；
- 已落地：三端统一契约测试（`cases/074-cross-adapter-ui-theme`），不复制执行逻辑。

### E3 · 英文文档与发布

- VitePress locale 架构：英文 root、中文 `/zh`；
- 首批英文页面：首页、Introduction、Quick Start、Installation、Core Concepts、Vue / React / Vanilla、Chat UI / Theme / i18n、Release；
- 英文 README、landing page、在线 Demo、60 秒演示与定位文章；
- `release:check`、`pack:check`、安装冒烟与非公开预发布演练。

### E4 · Tier 2 语言与生态扩展

- 6 个 Tier 2 UI locale 全量补齐；
- 首批高价值文档多语言页面，其他页面英文回退；
- 翻译覆盖率与 stale 检查进入 CI；
- RTL 单独立项；
- GitHub / HN / Reddit / X / Product Hunt 的本地化传播素材。

## 8. 验收

- E1/E2：默认英文界面、`zh-CN` 可切换，三端 theme / message 一致。
- E3：空项目按英文文档可完成接入，无需阅读中文；Demo 与预发布通过。
- E4：至少 6 个 Tier 2 UI locale 可切换，未翻译页面英文回退。
- 所有公开错误都有稳定 code 与英文 fallback。
- 文档无死链；未翻译页面回退英文且状态可见。
- 公开仓库首屏不出现内部中文设计文档、历史快照或实验记录。
- 三端主题 token 与 message key 保持一致。

