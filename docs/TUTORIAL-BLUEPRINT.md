# Pling 教程蓝图 v0.2.10

> 状态：内容与写作基线（2026-11-24，v0.2.10 对齐 `content/TUTORIAL-OUTLINE.md` v1.15）
> 性质：内部内容架构文档，不是公开教程正文。
> 用途：先确定「写什么、给谁写、怎么算写对」，再进入逐章写作。
> 公开文档最终进入 `website/`，英文为 source of truth；本文用中文便于评审。
> 目录契约：`content/TUTORIAL-OUTLINE.md` —— 章节 ID、标题、路由、顺序、可见性与状态的唯一真相。
> 章节正文与译稿：`content/tutorial/`；章节目录：`content/TUTORIAL-OUTLINE.md`。

> **v1.15 大纲是目录契约。** 公共 IA、页面可见性、发布切片与阅读顺序以 `content/TUTORIAL-OUTLINE.md` v1.15 为准。本文保留读者、写作标准、评审方法和设计理由；章节 ID、标题、路由、顺序与状态均以大纲为准。

## 0. 一页结论

Pling 文档采用「**一个站点 + 共享概念主干 + 四条独立学习线**」：

```text
共享概念主干（Concepts）
    ├── Vue 3 学习线
    ├── React 学习线
    ├── Vanilla / jQuery 学习线
    └── Vue 2 Legacy 学习线
```

核心原则：

1. **先做一条完整学习线，再抽象共享内容。** 首发以 Vue 3 为样板，不先写四套平均质量的教程。
2. **共享原理，分开学习路径。** 开发者进入自己的技术栈后，从头到尾不需要看其他框架。
3. **共享任务定义，分开框架实现。** Recipe 可以共享问题描述，但代码和步骤必须属于具体框架。
4. **不做四个独立站点，也不把整篇教程塞进 Tab。** 一个站点、独立 URL、按技术栈隔离导航和搜索。
5. **不先于代码承诺能力。** 只有适配器、测试和示例同时成立的能力才进入公开主路径；Vue 2.7 已按实际支持的子集开放。
6. **每一章先有章节契约，再有正文。** 章节承诺、示例、预期结果和验收标准必须先评审。

### 0.1 四个产品面

Pling 不是单一框架文档，而是四个相互支撑的产品面：

| 产品面 | 回答的问题 | 文档位置 |
| --- | --- | --- |
| Framework | 企业页面怎样具备 Agent 可理解、可执行的能力 | 各框架学习线 |
| Surface | 企业怎样把能力安全地开放给第三方 Agent | `/surface/` |
| Protocol Spec | 别人怎样实现同一套协议，什么行为是必须一致的 | `/spec/` |
| Mission | 为什么这件事值得做，边界和阶段是什么 | `/about/` |

框架是参考实现，Surface 是能力契约，Spec 是互操作规范，Mission 是长期方向。四者必须并列，不能把后三者压成框架文档里的「高级功能」。

## 1. 目标与非目标

### 1.1 目标

教程要同时服务四类读者：

| 读者 | 进入时的问题 | 成功标准 |
| --- | --- | --- |
| 评估者 | 这东西解决什么问题，和别的方案有什么不同 | 5 分钟内理解定位和边界 |
| 业务开发者 | 我怎样在自己的项目里跑通第一个功能 | 10–30 分钟完成第一次成功 |
| 技术负责人 / 架构师 | 权限、安全、部署、性能、失败模式是什么 | 能判断是否可上线 |
| 维护者 / 集成者 | API 契约、扩展点、版本兼容在哪里 | 能查清楚并自行排障 |

### 1.2 非目标

- 不在首发时翻译所有案例、内部设计文档和 Benchmark 长文。
- 不把所有内部能力都写成公开承诺；未实现或未验证的能力不进入主路径。
- 不用教程替代 Reference；教程负责引导，Reference 负责穷举和精确查询。
- 不追求页数；追求「首次成功时间」和「排障时间」。

### 1.3 成功标准

- 新开发者按 Quick Start 从空目录完成第一次成功，不需要额外问人。
- 任何一章都能回答：写给谁、学完能做什么、怎么验证、失败怎么办。
- 同一件事在 Vue 3 / React / Vanilla 三端的文档结构一致，但代码和用法保持原生。
- 读者不会因为选错框架而看到无关内容；也不会因为找通用原理而迷路。

## 2. 读者与学习路径

### 2.1 三类学习路径

```text
首次接入：选技术栈 → Quick Start → 第一个动作 → 第一个连续任务
深入使用：记录 / 区域 / 流程 / 状态 / 安全 / 网关
上线维护：测试 / 诊断 / 观测 / 部署 / 迁移 / 版本升级
```

### 2.2 章节的默认承诺

每一章必须能用一个句子描述承诺，例如：

- 「读完这章，你能在 Vue 3 页面里声明一个可由 agent 执行的动作。」
- 「读完这章，你能让 agent 看到列表记录，并按记录 id 操作某一行。」
- 「读完这章，你能判断一个失败是页面问题、权限问题还是模型网关问题。」

如果一个章节无法写出这种承诺，它很可能不是一个独立章节。

## 3. 支持级别与诚实承诺

### 3.1 支持矩阵

| 技术栈 | 级别 | 文档策略 | 公开承诺 |
| --- | --- | --- | --- |
| Vue 3 | Tier 1 / 主线 | 完整学习线 + 完整 Reference | 是 |
| React | Tier 1 / 主线 | 完整学习线 + 完整 Reference | 完成验证后对外 |
| Vanilla JS | Tier 1 / 主线 | 完整学习线 + 完整 Reference | 是 |
| jQuery | Tier 1 / 兼容路线 | 归入 Vanilla / jQuery 学习线，使用 DOM 适配层 | 是，但不伪装成独立适配器 |
| Vue 2 | Legacy / preview | 完整 Legacy 学习线，明确列出 Vue 2.7 子集与迁移路径 | 是；限定为 Vue 2.7，不与 Vue 3 等价 |

### 3.2 规则

- 文档只描述已经实现并验证的能力。
- 适配器不支持的能力必须明确写「不支持 / 有限支持 / 需自行实现」，不能藏在正文里。
- 每条学习线开头必须有「支持范围」和「已知限制」。
- 支持矩阵是公开页面，也是维护者的验收清单。

## 4. 文档类型

采用六类内容，避免「教程、参考、概念、营销」混在一页：

| 类型 | 回答的问题 | 典型位置 |
| --- | --- | --- |
| Tutorial | 带我一步步成功 | 各学习线前段 |
| How-to | 我要完成某个具体任务 | Recipes / 学习线中段 |
| Concept | 为什么这样设计，边界是什么 | `/concepts/` |
| Reference | 参数、返回值、错误码、限制是什么 | `/reference/` |
| Recipe | 真实业务场景怎么做 | `/recipes/` |
| Troubleshooting | 出错了怎么定位和修复 | `/troubleshooting/` |

每一页只能有一个主类型。页面可以有「下一步」链接，但不能在一页里同时承担六种职责。

## 5. 信息架构与导航

### 5.1 公开站点结构

```text
/
  start/                    选择技术栈与最短入口
  about/                    使命、定位、边界与开放协议路线
  concepts/                 共享概念主干
  operations/               跨框架挂载、主题、网关、上线与升级
  surface/                  第三方 Agent 能力开放与接入
  spec/                     版本化协议规范与一致性测试
  vue/                      Vue 3 完整学习线
  react/                    React 完整学习线
  vanilla/                  Vanilla / jQuery 学习线
  vue2/                     Vue 2 Legacy 学习线
  recipes/                  任务型方案，按框架分页
  reference/                共享内核 + 各适配器参考
  troubleshooting/          按症状和错误码组织
  examples/                 精选在线案例与代码入口
  releases/                 发布、支持矩阵与升级
  security/                 安全与信任中心
  governance/               治理、RFC 与社区
  license/                  许可证与商标
```

语言作为独立维度，不与技术栈混在一个下拉框：

```text
/                英文（source of truth）
/zh/             中文（第一优先完整翻译）
/ja/ 等          Tier 2，后续开放
```

发布范围以 `content/TUTORIAL-OUTLINE.md` 的 `release`、章节状态和站点配置为准，不在本文维护固定页数。四条学习线各自独立；Spec 0.1 仍标记 Draft，不把草稿规范说成稳定标准。

### 5.2 导航行为

- 首页选择技术栈：Vue 3 / React / Vanilla & jQuery / Vue 2 Legacy。
- Mission、Surface、Spec 是顶级入口；Surface 和 Spec 不放在 Advanced 菜单下。
- 选择结果持久化；顶部始终显示当前技术栈，可切换。
- 当前学习线的侧边栏只列出：本线章节 + 共享概念入口。
- 搜索默认范围为「当前技术栈 + 共享概念」；另提供 `Search all stacks`。
- 共享概念页用小的实现入口链接到各框架，不默认展开所有框架代码。
- 每条学习线有独立 URL，可分享、可收藏、可被搜索引擎索引。
- 面包屑显示 `React > Records > Row actions` 这类完整路径。

### 5.4 Mission、Surface、Spec 的边界

- `/about/` 只讲为什么、是什么、不是什么、阶段路线；不写 API 教程。
- `/surface/` 是面向应用团队和 Agent 客户端开发者的使用指南；可以出现协议请求示例，但不承担规范性定义。
- `/spec/` 是版本化的规范正文，使用 `MUST / SHOULD / MAY`，不可与教程混写。
- 框架学习线只负责「怎样在页面里声明能力」；开放给外部 Agent 的完整流程链接到 `/surface/`。
- 共享概念页只解释 Surface 的概念入口，完整内容以 `/surface/S-01` 为起点。

### 5.3 Tab 使用边界

Tab 只用于 3–10 行的局部差异，例如安装命令、初始化片段、同一个概念的小代码块。

以下内容禁止用 Tab 承载：

- Quick Start
- 完整项目教程
- 迁移指南
- Troubleshooting
- 大段 API 用法

原因：Tab 内容难以搜索、难以独立分享，并且会让读者漏看其他步骤。

## 6. 共享与分叉规则

### 6.1 可以共享的内容

- 概念定义与心智模型
- 生命周期和不变量
- 权限、安全、敏感数据的通用原则
- 失败分类和错误码含义
- 任务目标、验收标准和业务场景描述

### 6.2 必须分叉的内容

- 安装与初始化
- 动作声明方式
- 记录 / 区域 / 状态的框架写法
- 聊天入口和 UI 组件用法
- 路由、SSR、构建和部署差异
- 迁移步骤
- 框架特有的坑和限制

### 6.3 一条硬规则

> 一段文字只要提到了某个框架，它就不属于共享概念页。

共享页只使用框架中立的词和图示；框架页才写插件、指令、ref、生命周期和构建配置。

### 6.4 复用方式

- 共享文字可以作为构建片段复用，但不要复制四份。
- Quick Start、项目教程和迁移指南不共享正文，只共享章节结构。
- 代码示例来自各学习线的真实示例文件，由 CI 构建或测试，不在 Markdown 里维护孤本。

## 7. 页面元数据与章节卡

每个页面在内容源中应带一组元数据，供导航、搜索、状态统计和翻译流程使用：

```yaml
id: V3-04
title: Inspect one agent run
kind: tutorial
stack: vue3
level: beginner
promise: After this chapter you can inspect what the model received during one agent run.
prereq: [V3-02, V3-03]
demo: examples/tutorials/v3-04-declared-action
verify: the inspector shows the request-time page projection, tools, and assembled messages
shared: false
status: drafted
version: 0.1
locale: en
```

### 7.1 章节卡模板

在写正文前，每章先提交一张章节卡：

| 字段 | 要求 |
| --- | --- |
| ID / 标题 | 稳定、可引用，不随文案改动 |
| 所属线 | Shared / Vue 3 / React / Vanilla / Vue 2 |
| 读者级别 | 入门 / 进阶 / 生产 |
| 一句话承诺 | 学完能做什么 |
| 前置章节 | 必须已掌握什么 |
| 新概念 | 本章只引入哪些概念 |
| 示例 | 使用哪个真实示例或文件 |
| 验证 | 读者如何确认成功 |
| 失败模式 | 至少列出 2 个常见错误 |
| 共享块 | 哪些段落可复用 |
| 下一章 | 读者接下来去哪里 |
| 状态 | planned / briefed / drafted / verified / reviewed / published |

### 7.2 写完一章的 Definition of Done

- [ ] 章节承诺兑现，没有偷换目标。
- [ ] 前置条件完整，不需要读者猜。
- [ ] 示例可以从干净项目运行。
- [ ] 每一步都有预期结果。
- [ ] 至少覆盖两个常见失败和修复方式。
- [ ] 代码和 API 与当前版本一致。
- [ ] 内部链接、术语和命名一致。
- [ ] 不包含未实现能力的暗示。
- [ ] 通过一位没有上下文的新读者实测。

## 8. 学习线页面清单

> 说明：以下清单解释每章为什么存在、承诺是什么；**章节 ID、规范标题、路由、顺序与状态以 `content/TUTORIAL-OUTLINE.md` 为准**。
> 章节可以合并或拆分，但必须先改目录契约，再同步本章的承诺与依赖。

### 8.0 使命与定位（M）

这一组放在最前面，只解决「为什么做、是什么、信任边界、怎样走向开放协议」。不写 API 教程，不重复框架用法。

| ID | 章节 | 一句话承诺 | 首发 |
| --- | --- | --- | --- |
| M-01 | Why a capability layer | 能说清为什么浏览器自动化和后端直连都不足以支撑企业级 Agent | 是 |
| M-02 | What Pling is, and is not | 能区分框架、运行时、Surface、协议和 Agent 本体 | 是 |
| M-03 | Trust, authority, and audit | 能说清能力声明、权限、确认、委托和审计各自的位置 | 是 |
| M-04 | From single-site bridge to open protocol | 能理解页面能力开放协议的数据模型、最小操作集、执行顺序与安全边界 | 是 |

产品介绍路径按读者的问题拆分，避免在入口页重复整套教程：

| 页面 | 读者的问题 | 内容边界 |
| --- | --- | --- |
| `/start/` | Pling 做什么，我从哪里开始？ | 用短篇幅交代用户问题、产品价值、入口选择和下一步；不展开参数或完整接入步骤 |
| M-01 | 为什么需要能力层？ | 比较浏览器自动化、业务 API、专用 Agent 工具和页面能力层的适用场景与代价 |
| M-02 | Pling 是什么，由谁负责什么？ | 说明页面能力、助手、Agent Surface、模型网关和业务后端的职责与边界 |
| M-03 | 如何区分身份、同意、确认、授权和审计？ | 解释信任模型与业务后端的最终责任 |
| M-04 | 什么时候需要共享协议？ | 说明私有桥接升级为协议的条件、成本与当前成熟度 |
| Surface / Spec / Reference | 如何接入、必须符合什么、参数是什么？ | 分别提供接入指南、规范要求和精确查询；不重复产品介绍 |

### 8.1 共享概念主干（C）

| ID | 章节 | 一句话承诺 | 首发 |
| --- | --- | --- | --- |
| C-01 | Framework architecture at a glance | 能说清框架各层分别负责什么 | 是 |
| C-02 | The page capability model | 能说清动作、记录、区域、状态之间的关系 | 是 |
| C-03 | Observation and page context | 能理解 agent 看到的页面事实从哪里来 | 是 |
| C-04 | Execution lifecycle | 能理解一次动作从观察到回执的完整生命周期 | 是 |
| C-05 | Authority, confirmation, and handoff | 能区分页面确认、人工接力和后端授权 | 是 |
| C-06 | Sensitive data and trust boundaries | 能判断哪些值可以给模型、哪些必须隐藏 | 是 |
| C-07 | Agent loop and sessions | 能理解轮数、上下文、取消和恢复 | 是 |
| C-08 | Capability exposure and external agents | 能理解第三方 Agent 的能力边界，并知道完整内容在 Surface 线 | 是 |
| C-09 | Model access and deployment topologies | 能选择直连、薄网关或企业 BYOK 的部署方式 | 是 |
| C-10 | Reliability and observability | 能定位超时、重试、限流和审计问题 | 是 |
| C-11 | Failure model and error codes | 能按错误码判断问题出在哪一层 | 是 |
| C-12 | Versioning and compatibility | 能判断升级影响和适配器支持范围 | 是 |
| C-13 | Multi-page and cross-context continuity | 能理解导航、跨标签页和任务恢复 | 否，第二阶段 |
| C-14 | Projection: Shadow DOM and iframes | 能理解复杂页面结构的投影边界 | 否，第二阶段 |

### 8.2 Vue 3 学习线（V3）

| ID | 章节 | 一句话承诺 | 前置 |
| --- | --- | --- | --- |
| V3-01 | Vue 3 learning path | 能理解 Vue 3 教程的组织方式与适配器边界 | 无 |
| V3-02 | Installation and model configuration | 能在 Vue 3 项目中完成安装、配置模型并挂载助手 | V3-01 |
| V3-03 | Quick start: a complete Todo agent | 能跑通一个可新增、可完成待办的 Todo Agent | V3-02 |
| V3-04 | Inspect one agent run | 能看清一次运行的系统提示词、工具和真实消息 | V3-03 |
| V3-05 | Actions with input and verified results | 能把一个带输入的业务操作声明成工具，并验证结果 | V3-04 |
| V3-06 | Real controls and custom components | 能让动作可靠地操作原生控件与自定义组件 | V3-05 |
| V3-07 | Records, row actions, and change evidence | 能让 agent 看懂记录、按行操作，并拿到变更证据 | V3-06 |
| V3-08 | Function-level tools | 能把没有 DOM 元素的业务实现声明成工具 | V3-07 |
| V3-09 | Regions, visibility, and overlays | 能让 agent 理解页面区域并避开被遮挡内容 | V3-08 |
| V3-10 | Long lists, scrolling, and offscreen actions | 能让 agent 找到视口外记录，并在滚动后复查结果 | V3-09 |
| V3-11 | State exposure | 能只读地暴露对 agent 有意义的状态 | V3-10 |
| V3-12 | Page identity and routing | 能让任务在导航后仍确认页面身份与最小上下文 | V3-11 |
| V3-13 | Assistant surfaces, layout, and task entry points | 能选择问答入口、布局和任务入口 | V3-04 |
| V3-14 | Page feedback, target highlighting, and human guidance | 能高亮目标、解释反馈并引导用户完成人工步骤 | V3-04 |
| V3-15 | Confirmation and human handoff | 能为危险动作加确认，并把人工步骤交给用户 | V3-04 / C-05 |
| V3-16 | Flows, async work, and recovery | 能把一组真实界面操作声明成一次可恢复的业务动作 | V3-09 |
| V3-17 | Runtime limits, observability, and error codes | 能配置限额、观测一次运行并定位错误 | V3-05 / V3-16 |
| V3-18 | Sensitive data | 能让模型知道字段存在但看不到真实值 | V3-11 |
| V3-19 | Model gateway and authentication | 能让模型请求经过受控的后端入口 | V3-13 / OPS-03 |
| V3-20 | Testing, coverage, and evaluation | 能为页面能力和 agent 流程建立回归测试与评测 | V3-07 / OPS-05 |
| V3-21 | Production release | 能完成上线前的安全、限额、观测和发布检查 | V3-17 / V3-19 |
| V3-22 | Migrating an existing Vue app | 能把已有 Vue 页面以最小改动接入 | V3-03 |
| V3-23 | Exposing selected capabilities to external agents | 能把少量安全能力通过 Surface 开放给第三方 Agent | V3-19 / V3-15 |
| V3-24 | Nuxt and SSR | 能判断服务端渲染下的挂载与能力边界 | V3-12 |

### 8.3 React 学习线（R）

| ID | 章节 | 一句话承诺 | 前置 |
| --- | --- | --- | --- |
| R-01 | React learning path | 能理解 React 教程的组织方式与适配器边界 | 无 |
| R-02 | Install, provider, and mount | 能在 React 应用中完成 Provider、挂载与模型配置 | R-01 |
| R-03 | Quick start: add Pling to a React app | 能跑通一个可对话、可操作的 Todo 页面 | R-02 |
| R-04 | Inspect one agent run | 能看懂模型收到的页面投影、工具、消息和响应 | R-03 |
| R-05 | Actions with input and verified results | 能把一个带输入的业务操作声明成工具，并验证结果 | R-04 |
| R-06 | Real controls and custom components | 能让动作落到真实控件，并知道自动定位何时可信 | R-05 |
| R-07 | Records, row actions, and change evidence | 能让 agent 看懂列表、精确操作某一行，并读到变更证据 | R-06 |
| R-08 | Function-level tools | 能把没有专用 DOM 控件的业务实现声明成工具 | R-07 |
| R-09 | Regions, visibility, and overlays | 能让 agent 理解区域、可见性与遮挡 | R-08 |
| R-10 | Long lists, scrolling, and offscreen actions | 能找到视口外记录，并在滚动后复查结果 | R-09 |
| R-11 | State exposure | 能只读地暴露 React 状态视图 | R-10 |
| R-12 | Page identity and routing | 能让任务在导航后确认页面身份与最小上下文 | R-11 |
| R-13 | Assistant surfaces, layout, and task entry points | 能选择问答入口、布局和任务入口 | R-12 |
| R-14 | Page feedback, target highlighting, and guidance | 能解释页面反馈、高亮目标并引导人工步骤 | R-04 |
| R-15 | Confirmation and human handoff | 能接入危险确认和人工接力 | R-04 / C-05 |
| R-16 | Flows, async work, and recovery | 能把一组交互声明成一次可恢复的业务动作 | R-09 |
| R-17 | Runtime limits, observability, and error codes | 能配置限额、观察运行并定位错误 | R-05 / R-16 |
| R-18 | Sensitive data | 能正确隐藏模型不需要看到的真实值 | R-11 |
| R-19 | Model gateway and authentication | 能让模型请求经过受控网关 | R-13 / OPS-03 |
| R-20 | Testing, coverage, and evaluation | 能为 React 页面能力和 agent 流程建立测试 | R-07 / OPS-05 |
| R-21 | Production release | 能完成 React 应用上线前检查 | R-17 / R-19 |
| R-22 | Migrating an existing React app | 能把已有 React 页面以最小改动接入 | R-03 |
| R-23 | Exposing selected capabilities to external agents | 能把少量安全能力通过 Surface 开放给第三方 Agent | R-19 / R-15 |
| R-24 | Next.js and SSR | 能判断服务端渲染和 hydration 的接入边界 | R-12 |

### 8.4 Vanilla / jQuery 学习线（J）

| ID | 章节 | 一句话承诺 | 前置 |
| --- | --- | --- | --- |
| J-01 | Vanilla and jQuery overview | 能判断什么时候使用 DOM 适配层 | C-01 |
| J-02 | Script setup and first mount | 能在普通页面完成最小接入 | J-01 |
| J-03 | Quick start: add Pling to a vanilla page | 能跑通一个可对话、可操作的页面 | J-02 |
| J-04 | Declarative actions with data attributes | 能用 HTML 声明动作而不引入组件框架 | J-03 |
| J-05 | Imperative actions for dynamic DOM | 能在动态插入和异步更新后保持动作正确 | J-04 |
| J-06 | Records and tables | 能让 agent 理解普通表格和行操作 | J-04 |
| J-07 | Forms, async updates, and dialogs | 能处理输入序列、异步提交和弹窗 | J-06 |
| J-08 | Mount the assistant UI | 能在普通页面接入共享问答入口 | J-04 |
| J-09 | Protect sensitive data and destructive actions | 能处理危险动作和敏感字段 | J-07 |
| J-10 | Connect vanilla pages to the model gateway | 能让模型请求经过受控入口 | J-08 / OPS-03 |
| J-11 | MPA and task continuity | 能让普通多页站点保持任务连续 | J-07 / C-13 |
| J-12 | Test and debug vanilla capabilities | 能建立 DOM 能力和页面流程测试 | J-06 / OPS-05 |
| J-13 | Add Pling to an existing jQuery app | 能把既有 jQuery 页面安全接入并上线 | J-03 |
| J-14 | Expose selected capabilities to external agents | 能把 jQuery / DOM 页面能力通过 Surface 开放给第三方 Agent | J-10 / S-04 |

### 8.5 Vue 2 Legacy 学习线（V2）

> `@plingjs/vue2` 已实现并通过独立类型检查、测试和发布冒烟验证。它是真实适配器，但只支持 Vue 2.7 和明确列出的子集；不得把它描述为与 Vue 3 等价。章节状态以 `content/TUTORIAL-OUTLINE.md` 为准。

| ID | 章节 | 一句话承诺 | 状态 |
| --- | --- | --- | --- |
| V2-01 | Vue 2 support statement | 能判断哪些能力支持、哪些不支持 | drafted |
| V2-02 | Install and first mount | 能在 Vue 2 项目完成最小接入 | drafted |
| V2-03 | Quick start | 能跑通一个最小业务页面 | drafted |
| V2-04 | Directive-based actions | 能用 Vue 2 指令声明动作 | drafted |
| V2-05 | Records and dialogs | 能理解记录、弹窗与可见性边界 | drafted |
| V2-06 | Mount the assistant UI | 能接入问答入口并理解共享 dock 的生命周期 | drafted |
| V2-07 | Test and deploy a Vue 2 app | 能建立确定性检查并完成发布前验证 | drafted |
| V2-08 | Migrating from Vue 2 to Vue 3 | 能对照两个适配器完成受控迁移 | drafted |

### 8.6 Agent Surface 学习线（S）

Surface 是独立于页面助手的产品面：让企业把自己的能力开放给任意被授权的 Agent。

| ID | 章节 | 一句话承诺 | 前置 |
| --- | --- | --- | --- |
| S-01 | What is Agent Surface | 能说清 capability / context / control 三个平面和运行时解耦 | M-02 |
| S-02 | Designing safe capabilities | 能判断哪些能力可以开放，哪些永远不能开放 | S-01 |
| S-03 | Context and sensitive data | 能给 Agent 有界、脱敏、可引用的业务视图 | S-01 |
| S-04 | Identity, consent, and delegation | 能区分用户、Agent、应用和后端的身份与权限 | M-03 |
| S-05 | The protocol: describe and invoke | 能用最小协议闭环完成一次外部调用 | S-02 |
| S-06 | Transports and adapters | 能选择 postMessage、MCP、HTTP/SSE 等传输方式 | S-05 |
| S-07 | Building an external agent client | 能让第三方 Agent 连接并操作一个 Pling 页面 | S-06 |
| S-08 | Enterprise Surface Gateway | 能设计凭证、限流、撤销、审计和多租户边界 | S-04 |
| S-09 | Audit, revocation, and limits | 能回答谁授权、谁执行、做了什么、如何撤销 | S-04 |
| S-10 | Conformance and interoperability | 能用一致性测试验证另一个 Surface 实现 | S-05 |
| S-11 | Threat model and legal boundaries | 能理解 CDP 绕过、Prompt Injection、审批证据与法律边界 | M-03 |
| S-12 | Versioning and governance | 能判断协议版本、兼容性、废弃和治理流程 | S-10 |

### 8.7 协议规范（SPEC）

规范区是「什么是真的」，不是教程。使用版本化 URL、规范性语言、机器可读 schema、错误码注册表和一致性测试向量。

| ID | 规范 | 内容 |
| --- | --- | --- |
| SPEC-01 | Scope and terminology | 范围、角色、术语、规范性关键词 |
| SPEC-02 | Capability model | 能力 id、版本、输入 schema、风险与确认字段 |
| SPEC-03 | Context model | 页面身份、区域、记录、状态、敏感字段与变更证据 |
| SPEC-04 | Control model | 身份、同意、委托、审批、限流、撤销 |
| SPEC-05 | Messages and envelopes | `describe` / `invoke`、请求与响应包络、增量观察 |
| SPEC-06 | Errors and execution results | 协议错误与业务执行错误的分层 |
| SPEC-07 | Transport bindings | postMessage、MCP、HTTP/SSE 等绑定规则 |
| SPEC-08 | Security and privacy | 威胁模型、日志、审计、密钥与敏感值处理 |
| SPEC-09 | Conformance | 必须通过的测试、实现声明与互操作矩阵 |
| SPEC-10 | Versioning and governance | 版本、兼容、废弃、提案和变更流程 |

规范文本建议使用 `CC-BY-4.0`；参考实现和一致性测试使用 `Apache-2.0`。教程可以解释规范，但不能替代规范。

## 9. Recipes、Reference、Troubleshooting

### 9.1 Recipes（任务型方案）

Recipes 共享任务定义、验收标准和业务背景；每个框架有独立实现页。

| ID | 任务 | 目标读者 |
| --- | --- | --- |
| RCP-01 | Login, session, and protected pages | 业务开发者 |
| RCP-02 | Table rows and batch actions | 业务开发者 |
| RCP-03 | Form fill, validation, and submit | 业务开发者 |
| RCP-04 | Multi-step modal and wizard | 业务开发者 |
| RCP-05 | Dangerous actions and confirmation | 业务开发者 / 安全 |
| RCP-06 | File upload and asynchronous work | 业务开发者 |
| RCP-07 | Search, filters, and long lists | 业务开发者 |
| RCP-08 | Multi-page task continuity | 进阶开发者 |
| RCP-09 | Expose three safe capabilities to an external agent | 集成者 / 架构师 |
| RCP-10 | Connect an external agent through MCP | 集成者 |
| RCP-11 | Delegated access with user consent | 架构师 / 安全 |
| RCP-12 | Approval, audit, and revocation for agent actions | 架构师 / 安全 |
| RCP-13 | Enterprise gateway and BYOK | 架构师 / 运维 |
| RCP-14 | Pass Surface conformance with another implementation | 协议实现者 |

### 9.2 Reference

| ID | 内容 |
| --- | --- |
| REF-01 | Core actions, records, regions, state |
| REF-02 | Agent runtime, sessions, context, limits |
| REF-03 | UI messages, theme, locale |
| REF-04 | Surface protocol |
| REF-05 | Delegation and trust boundaries |
| REF-06 | Node gateway |
| REF-07 | Vue 3 adapter |
| REF-08 | React adapter |
| REF-09 | Vanilla / jQuery adapter |
| REF-10 | Vue 2 adapter |
| REF-11 | Error codes and diagnostics |
| REF-12 | Continuity and projection |
| REF-13 | Surface conformance and interoperability |
| REF-14 | Protocol schemas and registries |

### 9.3 Troubleshooting

| ID | 症状 | 首要排查方向 |
| --- | --- | --- |
| TS-01 | Nothing happens when the agent acts | 声明、可用性、目标定位 |
| TS-02 | Action not found | 注册时机、作用域、动态 DOM |
| TS-03 | Action is unavailable | 遮挡、弹窗、筛选、权限 |
| TS-04 | Confirmation denied or stuck | 确认通道与策略 |
| TS-05 | Model request fails | 配置、网络、CORS、网关鉴权 |
| TS-06 | Records stale or duplicated | 记录生命周期、异步更新 |
| TS-07 | Navigation loses the task | 页面身份、续接检查点 |
| TS-08 | Sensitive value leaks or is missing | token / mask / hidden 边界 |
| TS-09 | Too many tokens or steps | 上下文裁剪、记录折叠、轮数 |
| TS-10 | SSR / hydration breaks the page | 初始化时机和客户端边界 |

## 10. 内容矩阵

下表用于检查「哪些内容共享、哪些必须分叉」：

| 主题 | 共享概念 | Vue 3 | React | Vanilla / jQuery | Vue 2 |
| --- | --- | --- | --- | --- | --- |
| 定位与边界 | C-01 | V3-01 | R-01 | J-01 | V2-01 |
| 安装 | — | V3-02 | R-02 | J-02 | V2-02 |
| Quick Start | — | V3-03 | R-03 | J-03 | V2-03 |
| 首次动作与运行检查 | C-02 / C-10 | V3-03 / V3-04 | R-03 / R-04 | J-04 / J-05 | V2-04 |
| 带输入的动作 | C-04 | V3-05 | R-05 | J-05 | V2-04 |
| 真实控件 | C-04 | V3-06 | R-06 | J-05 | V2-04 |
| 函数级工具 | C-02 / C-04 | V3-08 | R-08 | J-05 | V2-04 |
| 记录 / 长列表 | C-02 | V3-07 / V3-10 | R-07 / R-10 | J-06 | V2-05 |
| 区域 / 弹窗 | C-02 | V3-09 | R-09 | J-07 | V2-05 |
| 流程 / 异步 | C-04 | V3-16 | R-16 | J-07 | 受限 |
| 状态 | C-02 | V3-11 | R-11 | J-06 | V2-05 |
| 敏感数据 | C-06 | V3-18 | R-18 | J-09 | V2-05 |
| 聊天入口 / 主题 | C-09 | V3-13 / OPS-02 | R-13 | J-08 | V2-06 |
| 确认 / 人工接力 / 指引 | C-05 | V3-14 / V3-15 | R-14 / R-15 | J-09 | V2-07 |
| 路由 / 页面身份 / 连续性 | C-13 | V3-12 | R-12 | J-11 | 受限 |
| 网关 / 鉴权 | C-09 | V3-19 | R-19 | J-10 | V2-06 |
| 测试 / 诊断 / 评测 | C-10 / C-11 | V3-17 / V3-20 | R-17 / R-20 | J-12 | V2-07 |
| 生产上线 | C-09 / C-10 | V3-21 | R-21 | J-13 | V2-07 |
| 迁移 | — | V3-22 | R-22 | J-13 | V2-08 |
| 外部 Agent 能力开放 | M-02 / C-08 / S-01 | V3-23 | R-23 | J-14 | 未开放 |
| 身份、委托与审批 | M-03 / S-04 | V3-15 | R-15 | J-09 | V2-07 |
| 协议一致性 | S-10 / SPEC-09 | V3-23 | R-23 | J-14 | 未开放 |
| SSR / hydration | — | V3-24 | R-24 | 受限 | 未开放 |

## 11. 写作标准

### 11.1 页面结构

每篇 Tutorial / How-to 至少包含：

1. **问题**：读者在真实页面中遇到的症状，以及上一章结束后仍然存在的缺口。
2. **概念**：本章建立或使用的机制，以及它为什么能解决这个缺口。
3. **取舍**：为什么这里不沿用更直接、更熟悉的做法；不写没有上下文的“最佳实践”。
4. **范围**：本章只改什么、刻意不改什么，以及读者此刻已经拥有的项目状态。
5. **步骤**：3–7 个按依赖关系排列的改动：每步的命令、代码和预期结果。
6. **验证**：手动路径与确定性检查分别证明什么。
7. **失败**：至少两个可复现的失败模式，以及应检查的层级。
8. **边界与下一页**：本章没有建立什么保证，下一个缺口如何自然引出下一章。

章节开头不得只复述上一章。每一章都要让读者在不了解内部编号的情况下回答四个问题：
我为什么需要这次改动；它对应什么概念；它改变哪条执行路径；我怎样判断它确实生效。

### 11.2 代码标准

- 示例来自真实文件，由 CI 构建或测试。
- 不出现未说明的 `...` 或伪代码。
- 不逐行解释语法；解释意图、约束和失败模式。
- 同一页只保留一条主路径；其他写法放到 Reference 或 Advanced。
- 代码块只翻译注释和说明，不翻译 API 与标识符。

### 11.3 文案标准

- 先结论，再解释。
- 一段只讲一个观点。
- 标题描述任务，不写「更多内容」「补充说明」。
- 统一术语；同一个概念不使用多个近义词。
- 避免「简单、轻松、只需、强大、显然」这类空泛词。
- 不用截图替代可复制的文字和代码。
- 每个页面标注适用版本和最后验证时间。

### 11.4 中文表达

- 开头先回答读者眼前的问题：什么场景会遇到它、本文能帮读者做到什么。不要先罗列组件名、包名或抽象定义。
- 用具体的人和动作写句子。优先写「页面声明可执行的操作」，少写「能力的声明与暴露」。
- 新术语第一次出现时，用一句日常语言解释，再给出 API 名称。后文统一使用这个名称，不轮换近义词。
- 先写主路径，再写限制、例外和安全边界。限制要贴着相关操作说明，避免在开头、正文、总结里重复同一段边界。
- 需要比较方案时，明确每种方案适用的场景和代价；不要用口号代替结论，也不要把 Pling 描述成能自动保证安全、成功率或审计完整性。
- 少用连续的「不是……而是……」「并非……」「这并不意味着……」。先正面说明功能，再单列它不负责的部分。
- 能用具体例子说明的，不堆叠抽象名词。代码示例解释接入前后的差别、运行结果和验证方式，不逐行复述代码。
- 中文译稿按中文语序重写，不逐句照搬英文；产品事实、API、默认值和限制必须与英文源稿及代码一致。

提交前逐项检查：读者能否在开头看懂用途；每个新术语是否当场解释；同一边界是否只解释一次；句子是否有明确主语和动作；效果是否有可验证的证据；是否把「可以做到」写成「一定做到」。

### 11.5 共享页标准

- 不出现框架名、插件名、指令名、组件名。
- 使用中立的生命周期图和状态图。
- 例子优先使用抽象数据或普通 DOM 描述。
- 需要具体实现时，链接到各学习线，而不是在同一页展开四套代码。

## 12. 首发范围与建设顺序

### 12.1 当前公开范围

公开导航由大纲的 `release` 与 `status` 投影生成，不再维护第二份手工清单：

- 文档按 Start、共享概念、框架学习线、Operations、Surface、Spec、Reference、Troubleshooting、About 组织；Evidence 不单列为普通用户入口；
- 是否公开由大纲中的发布范围、正文状态和站点页面契约共同决定；未完成内容不生成空壳；
- React、Vanilla / jQuery、Vue 2.7 都已有独立学习线，不再以 `Coming later` 代替内容；
- 在线案例与第三方 Agent 演示以当前可运行状态为准，不使用未来承诺占位。

### 12.2 写作与维护流程

每次重写或新增章节，都按同一条读者路径推进：

1. **明确读者任务。** 用一句话写清读者读完后能做什么，以及开始前需要什么。
2. **核对实现。** 对照公开 API、默认值、错误码、测试和可运行示例；不从旧文案推断当前行为。
3. **先写英文源稿。** 先讲读者场景和结果，再解释概念、实现步骤、边界与排障。
4. **完成中文译稿。** 按中文语序重写，不逐句照译；API、行为、默认值和限制与英文一致。
5. **验证入口。** 章节导航、代码链接、示例、页面地址和前置条件都能从读者路径找到。
6. **检查发布契约。** 运行 `pnpm docs:check` 和 VitePress 构建；带夹具的章节按大纲要求运行 `pnpm tutorial:check <id>`。
7. **标记真实状态。** 只有正文、示例、翻译与验证都完成后，才能提高章节成熟度；未审阅页面仍标为草稿。

正文保存在 `content/tutorial/`，章节目录只维护在 `content/TUTORIAL-OUTLINE.md`，发布导航和页面契约由 `website/` 管理。不要另存一份教程正文或展示代码。

## 13. 章节评审清单

每次评审一章，按以下顺序判断：

- [ ] 标题是否准确描述了读者能完成的事？
- [ ] 一句话承诺是否清楚、可验证？
- [ ] 前置条件是否足够，是否假设了未讲的知识？
- [ ] 示例能否从干净项目运行？
- [ ] 每一步是否有预期结果？
- [ ] 是否只引入本章承诺的新概念？
- [ ] 是否覆盖至少两个常见失败？
- [ ] 是否混入了其他框架或高级用法？
- [ ] 是否与 Reference 的 API / 默认值一致？
- [ ] 是否有明确的下一页？

## 14. 维护规则

- 章节 ID 一旦被引用，不随意重命名；需要调整时保留重定向。
- 新增 / 删除 / 重排章节前，先更新 `content/TUTORIAL-OUTLINE.md`；目录与正文不得在两个地方各自演化。
- 每个章节的正文、示例、测试和翻译状态必须一起更新。
- 适配器能力变化时，先更新支持矩阵，再更新学习线。
- 共享概念页变更时，检查所有学习线的链接和示例。
- 公开页面不得出现「未来会支持」「即将上线」来掩盖当前不可用；未实现内容放在独立的 Roadmap 页面。
- 任何章节在 `verified` 之前不得标记为 `published`。

## 15. 已确认的架构决策

以下决策已落在 `content/TUTORIAL-OUTLINE.md` v1.15 和当前站点结构中。需要改变时，先评审读者影响，再同步更新目录、导航和重定向：

1. **学习线**：Vue 3、React、Vanilla / jQuery 各有独立路径；Vue 2 作为 Legacy 路线，明确说明支持子集。
2. **共享与分叉**：共享页解释跨框架概念；安装、动作声明、组件用法和框架限制留在各自学习线。
3. **语言**：英文为源稿，中文为面向中文读者重写的完整译稿；代码、API 与协议字段不翻译。
4. **导航**：一级入口为 Docs、Examples、Surface、Spec、Reference、About。评测与失败材料归入相关内容或内部台账，不单列 Evidence 入口。
5. **Surface 与 Spec**：Surface 教开发者接入；Spec 用独立版本路径定义互操作契约。
6. **Recipes**：按任务组织，但 Vue、React、Vanilla 等代码分别提供独立页面和可运行示例。
7. **Quick Start**：优先帮助已有应用接入；空项目作为次选路径。
8. **正文来源**：教程正文放在 `content/tutorial/`，导航和发布页面由 `website/` 管理，不维护重复的展示稿。

## 16. 变更记录

| 版本 | 日期 | 变化 |
| --- | --- | --- |
| v0.1 | 2026-10-24 | 建立共享主干 + 四条学习线的内容架构、章节清单与评审流程 |
| v0.2 | 2026-10-24 | 将 Mission / Surface / Protocol Spec 提升为一级主线；新增 M、S、SPEC 章节；补充外部 Agent 开放章节、Recipes、Reference、内容矩阵与首发范围 |
| v0.2.1 | 2026-10-24 | 同步 Batch 1 正文工作区：M-01 至 M-04、S-01 已起草；补充「Mission → Surface → 开放协议」的连续评审基线 |
| v0.2.2 | 2026-10-24 | 抽离唯一目录契约 `content/TUTORIAL-OUTLINE.md`：136 个章节位、规范标题、顺序、状态、首发切片与待定决策 |
| v0.2.3 | 2026-10-24 | 对齐 v1.0 大纲：公共 IA / 内部台账分层、158 个内容单元、OPS / EV / SITE、成熟度与迁移门禁 |
| v0.2.4 | 2026-10-25 | 对齐 v1.1 大纲：Vue 3 主线细化为 24 章；真实控件、记录证据、函数工具、长列表、指引与确认分别成章；首发切片调整为 V3-01 至 V3-12 |
| v0.2.5 | 2026-10-25 | 对齐 v1.2 大纲：删除独立的学习线概览，Vue 3 从安装与首次渲染直接开始；内容矩阵、首发范围与建设顺序同步调整 |
| v0.2.6 | 2026-10-27 | 对齐 v1.4 大纲：恢复 Vue 3 与 React 的独立学习路径入口；安装章前置与内容矩阵同步调整 |
| v0.2.7 | 2026-10-27 | 对齐 v1.5 大纲：React 学习线扩展为与 Vue 3 一致的 24 章，R-04 承担运行检查，后续章节 ID 与内容矩阵同步迁移 |
| v0.2.8 | 2026-10-28 | 对齐当时的大纲版本，建立四条学习线及共享运维、Surface、Spec、Reference 和排障的初始结构 |
| v0.2.9 | 2026-11-22 | 对齐 v1.15 目录契约；将正文源路径统一为 `content/tutorial/`，移除普通用户导航中的 Evidence 入口，并补充以读者任务、代码核验、中英重写和构建验证为核心的工作流程 |
| v0.2.10 | 2026-11-24 | 明确产品介绍页面分工：Start 引导、M-01 方案比较、M-02 产品边界、M-03 信任模型、M-04 协议采用条件，Surface / Spec / Reference 分别承担接入、规范与查询 |
