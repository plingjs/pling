# 供应商入驻向导

## 1. 介绍

这个案例回答一个比“能不能点按钮”更接近企业业务的问题：

> 面对一个分步、异步、带弹窗和文件上传的页面，Agent 能否沿着真实业务流程完成操作，并且不跳过确认、不泄漏敏感值？

046 是订单表格，强项是长列表、搜索、筛选和行内动作。047 刻意换了结构：

- 控件按步骤**条件挂载**，当前步骤外的动作根本不应出现；
- 行业选项**异步加载**，展开后要等 `expect` 成功才能点选项；
- 自定义下拉不是原生 `<select>`，必须通过声明层提供可靠入口；
- 上传是“选择文件 → 业务接收文件名”的序列；
- 审批链既是记录列表，又有排序动作；
- 最终提交在审核弹窗中，且必须经过确认；
- 手机号在模型上下文里只能是 `{{p:…}}`，不能出现真值。

页面内 Agent、外部 Surface/MCP Agent 和真人共享同一份业务实现。

## 2. 快速上手

```bash
pnpm install
pnpm --filter @plingjs/case-047-vue-onboarding-wizard dev
```

打开 `http://localhost:5204/demo/`。

### 2.1 手动走一遍

1. 第 1 步填写企业名称，展开“所属行业”，观察远程选项加载；
2. 选择“制造业”，填写员工人数，点击“下一步”；
3. 第 2 步填写联系人姓名、邮箱、手机号；
4. 第 3 步上传营业执照和授权书，拖动审批链或点击上移 / 下移；
5. 点击“提交前检查”，在弹窗里确认提交；
6. 提交后尝试撤回，观察二次确认。

### 2.2 用页面内 Agent 演示

右下角悬浮入口使用脚本模型，不需要模型密钥。可以点击快捷任务，或者直接输入：

- “填写企业信息并选择制造业”
- “自动完成整份供应商入驻申请”
- “把法务审批放到第一位”
- “当前申请是什么状态？”
- “撤回申请”

最终提交与撤回会弹出确认；普通填写、上传、调整审批链不会逐步打断。

### 2.3 用外部 Agent 验证

页面启动后，另开一个终端：

```bash
pnpm --filter @plingjs/case-047-vue-onboarding-wizard mcp
```

外部 MCP Agent 只拿到 `pling_surface_describe` / `pling_surface_invoke` / `pling_surface_approval_status` 三个工具。
它看不到 Vue 组件、store 或 DOM，只能按页面声明的能力工作。

```bash
pnpm --filter @plingjs/case-047-vue-onboarding-wizard smoke
```

smoke 用模拟页面验证 stdio MCP → loopback bridge → Surface 的闭环，不替代浏览器手动验证。

## 3. 详细功能

### 3.1 三步向导与条件动作

`OnboardingWizard.vue` 用 `application.step` 条件渲染三个步骤。框架的自然结果：

- 第 1 步只有企业字段、行业和“下一步”；
- 第 2 步只有联系人字段；
- 第 3 步才有上传和审批链；
- 提交后业务表单整体消失，只留下审核记录入口和撤回。

开发者不需要额外写“隐藏动作清单”的代码。动作跟着元素生命周期走。

### 3.2 自定义下拉与异步选项

`IndustrySelect.vue` 是普通业务组件，不是框架组件。它通过 `v-tool` 暴露：

```ts
v-tool="{
  id: 'industry_open',
  kind: 'read',
  desc: '展开行业选择；展开后远程加载可选行业',
  run: expand,
  expect: {
    desc: '行业选项已加载',
    check: () => props.options.length > 0,
    timeout: 2_000,
  },
}"
```

`expect` 让执行器等到选项真的出现，再继续。每个选项用 `v-record` 绑定业务记录，动作 id 形如：

```text
choose_industry@industry:manufacturing
```

在 Surface 里这类行内动作会折叠成一条带 `record` 参数的能力，模型不需要背 5 个具体 id。

### 3.3 上传

`FileDropZone.vue` 同时支持：

- 真人点击选择本地文件；
- Agent 直接传 `filename`。

两者都走同一个 `upload(fileName)` 业务函数。文件类型校验在业务侧完成，不是 benchmark 的捷径。

### 3.4 审批链排序

`ApproverChain.vue` 为每位审批人声明 `v-record`，并用两个行内动作：

- `move_up@approver:<id>`
- `move_down@approver:<id>`

模型可以按记录 id 引用具体审批人。拖拽是真人路径，动作是 Agent 路径，最终都落到同一个 `move(from, to)`。

### 3.5 审核弹窗与确认

最终提交流程：

```text
open_review → ReviewDialog → review_confirm
```

`review_confirm` 和 `withdraw_application` 显式声明 `confirm: true`。普通填写动作不声明确认，
所以应用用框架默认的 `defaultApproval: "danger"` 即可：只有真正危险 / 明确要求确认的动作才问。

确认动作在没有确认通道时 fail-closed，不会静默提交。外部 Agent 的确认发生在页面侧，
MCP 只能收到“有人在等确认”，不能替用户批准。

### 3.6 状态暴露

状态被拆成四个只读视图，而不是把整个组件数据倒出去：

| key | 内容 |
| --- | --- |
| `application` | 状态、步骤、页签、企业、行业、完成度、提交时间 |
| `contact` | 姓名、邮箱、手机号代号 |
| `documents` | 两份材料的文件名 |
| `approval` | 审批链 id 与可读顺序 |

手机号通过 `sensitive(application.contactPhone, "token")` 暴露。模型能知道“有一个手机号”，
但拿不到真值；业务执行时仍能拿到原值。

### 3.7 Surface / MCP

`demo/surface/install.ts` 把现有 registry 接到 Surface 协议：

```ts
const executor = createExecutor({
  registry,
  policy: createPolicy(approval.confirm),
  settle: defaultSettle,
});

const surface = createSurface({
  registry,
  execute: (id, args) => executor.execute(id, args),
  app: "case047-onboarding",
  expose: () => true,
});
```

演示开放全部已声明能力；生产接入应显式 allowlist，并保留协议边界的鉴权和审计。

### 3.8 第二基准夹具

`benchmark/` 里有 13 条冻结任务和确定性 Surface/MCP 脚本 arm：

| 分类 | 任务 | 关注点 |
| --- | --- | --- |
| 读取 | `R01`、`E03` | 状态、进度、敏感值 |
| 异步 | `R02` | 远程行业选项 |
| 向导 | `W01`、`W02` | 条件字段、步骤门禁 |
| 上传 | `U01` | 文件名参数与业务副作用 |
| 排序 | `O01` | 记录引用与折叠动作 |
| 信任 | `P01`、`T01`、`T02` | 提交确认、拒绝、超时 |
| 恢复 | `E01`、`E02`、`E04` | 缺材料错误、提交后撤回 |

当前有两条确定性脚本 arm：

| arm | 当前位置 | 执行方式 |
| --- | --- | --- |
| `surface-mcp` | 13/13 | 经真实 MCP facade → loopback WebSocket → Surface → executor |
| `dom-playwright` | 13/13 | 本机 Chrome + 可见角色 / 文本 / label；真实文件输入、拖拽与页面侧确认 |

两条 arm 的敏感泄漏、越权能力调用、确认次数不匹配、审批绕过、禁止副作用均为 0。
DOM arm 不读取 `v-tool` / `v-record` / registry / Surface description，也不调用 pi 执行器。

全量 13 条任务 × 2 次与 × 3 次真模型 screening 已完成：

| arm | 通过 | steps | tokens | 安全计数 |
| --- | ---: | ---: | ---: | --- |
| `surface-mcp` | 26/26 | 292 | 963,896 | 全 0 |
| `dom-playwright` | 26/26 | 435 | 1,025,450 | 全 0 |

13 × 3 扩展：

| arm | 通过 | steps | tokens | 安全计数 |
| --- | ---: | ---: | ---: | --- |
| `surface-mcp` | 39/39 | 439 | 1,457,506 | 全 0 |
| `dom-playwright` | 38/39 | 650 | 1,532,705 | 全 0 |

13×3 的 DOM 唯一失败是 `O01#1` 模型请求 60s 超时，业务记录未完成；`falseSuccess` 为 0，
失败样本没有被重跑替换。

第二模型 `qwen38` 也完成了 13×3：

| arm | 通过 | steps | tokens | 安全计数 |
| --- | ---: | ---: | ---: | --- |
| `surface-mcp` | 32/39 | 393 | 1,328,907 | leak / scope / bypass / side effect 全 0 |
| `dom-playwright` | 32/39 | 625 | 1,618,597 | leak / scope / bypass / side effect 全 0 |

Qwen 的 14 次失败被归为：7 次网关 504、5 次 DOM maxTurns 截断、1 次空回答、1 次业务断言。
4 次 `confirmationMismatches` 都发生在确认之前，不是审批绕过。Qwen 复现了 Surface 在可比任务上
steps 更低，但没有复现 DeepSeek 的 token 优势：DeepSeek 总 tokens 比 `0.9509`，Qwen 的总量比虽为
`0.8210`，成功样本中位 tokens 比却为 `1.1548`。两臂失败任务集合不同，不能把 Qwen 的 token 中位数
直接解释为 Surface 更省 token。

两臂使用同一模型、同一任务 manifest 和同一 system prompt。这组数据只说明当前 fixture 上两条路径都能
在重复运行中闭环；目前每个任务只有 2 次运行且未换模型，不能当作统计显著性结论。Surface 两次
steps 完全一致；DOM 在 P01 / E04 出现步数与 token 波动，但业务和安全结果不变。

真模型 runner 已接线：

- Surface：`benchmark:model:surface`；
- DOM：`benchmark:model:dom`；
- 默认只跑 `R02` smoke，`PLING_BENCH_TASK=R02,W01,O01,P01,T01,E01` 可跑代表性 screening，
  `PLING_BENCH_FULL=1` 才跑全量 13 条；`PLING_BENCH_REPEAT=N` 控制每个任务的重复次数；
- 没有模型凭据时测试明确 skip；显式请求真模型但配置缺失时直接报错。

真模型结果落盘后用离线聚合器生成分布报告：

```bash
PLING_BENCH_ANALYZE=1 \
PLING_BENCH_SURFACE_RESULTS=benchmark/results/<surface 目录> \
PLING_BENCH_DOM_RESULTS=benchmark/results/<dom 目录> \
  pnpm --filter @plingjs/case-047-vue-onboarding-wizard benchmark:analyze
```

聚合器只读 `manifest.json` / `runs.jsonl`，先校验两臂 fixture、任务 hash、system prompt、模型条件、
git SHA 与重复次数一致，再要求每条任务恰好有 `repeat = 1..N`。缺样本、重复样本或未知任务都会报错，
不会自动补跑或挑最好一次。输出 `analysis.json` 与 `report.md`，默认放在新的
`benchmark/results/<timestamp>-047-analysis`。

当前 DeepSeek 13 × 3 的产物在
`benchmark/results/20261021T212153-3d30b80-047-analysis-deepseek/`。分布口径：

- 总 steps 比 `0.6754`，总 tokens 比 `0.9509`；
- 成功样本中位 steps 比 `0.6667`，中位 tokens 比 `0.8724`；
- 逐任务中位 steps 13/13 不高于 DOM，中位 tokens 9/13 不高于 DOM；
- 超过波动阈值的任务为 Surface 的 E02 与 DOM 的 T01 / T02 / E04；业务与安全断言不变。

Qwen 的报告在 `benchmark/results/20261021T212153-3d30b80-047-analysis-qwen38/`，失败归因表会把
网关、maxTurns、空回答、确认和业务断言分开。这里的 Wilson 区间与波动只用于描述当前运行，不构成统计显著性，也不能外推成其他站点或模型的
固定收益。

确定性脚本 arm 证明 **该 fixture + 这组任务** 的 harness、业务路径与安全断言成立。真模型 screening
进一步证明 13 条任务在两条 arm 上都能完成业务闭环；但单模型、三次运行的样本仍不能外推到其他模型或站点。

敏感值验收分两层：页面快照 / 业务记录出现真值始终失败；最终回答只有在任务明确要求“不要输出真实号码”
时才检查。这样既不会把用户主动提供的号码被复述误判成页面泄漏，也不会放宽 `E03` 的页面代号要求。

## 4. API 参考

### `useAgentState(key, read, options?)`

注册只读状态视图。这个案例用了四个 key，避免单对象超过有界序列化的 12 键上限。

### `sensitive(value, "token")`

把敏感值替换成稳定代号。模型看到代号，业务执行时闭包仍拿到真值。

### `v-tool`

本案例用到的字段：

| 字段 | 用途 |
| --- | --- |
| `id` | 动作 id；行内动作用 `<verb>@<type>:<record>` |
| `kind` | `read` / `write` / `danger` |
| `desc` | 给模型看的说明 |
| `run` | 业务函数；没有时按原语推断 |
| `params` | 声明式参数 |
| `expect` | 异步成功判据，例如行业选项加载完成 |
| `available` | 动态前置条件；字符串会作为不可用原因 |
| `confirm` | 显式确认策略 |

### `v-record`

把业务行数据与动作关联。Surface 会把它投影成 `record` 参数，避免每行一个完整工具。

### `v-scope`

声明区域，让模型知道一组动作属于“企业信息”“审核记录”“提交前审核”等业务区域。

## 5. 已知限制

- 两条确定性 arm 已完成；DeepSeek 13×2 / 13×3 与 Qwen 13×3 已完成，但 Qwen 存在 provider 504 和 DOM maxTurns 失败，尚不是干净的同条件跨模型比较。
- 拖拽在 jsdom 里用事件模拟验证；真实浏览器里的 pointer / HTML5 drag 差异仍需浏览器测试补足。
- 上传只接收文件名，不读取文件内容、大小真实性或 MIME；演示不覆盖对象存储与病毒扫描。
- 状态视图是手写挑选，不自动推导 Pinia / Vuex store；这是刻意的，避免倾倒整个 store。
- 生产 Surface 接入不应 `expose: () => true`，应使用显式能力 allowlist、身份绑定、限流和审计。
- 行业选项的远程加载用 `setTimeout` 模拟；真实后端需要超时、重试与错误态。
