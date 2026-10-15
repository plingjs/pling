# pageelf

> Give a web app a machine-readable UI layer.
> Declare what the user can do, element by element — let an AI agent operate the real UI instead of guessing the DOM or calling your backend.

给 Web 应用加一层「机器可读的界面能力层」：开发者在写业务代码时用元素级声明标注可交互元素，AI agent 读这层声明操作用户界面，而不是猜 DOM，也不是直连后端接口。

## 仓库结构

```
packages/     框架（唯一真相，可被多个业务复用）
  core/         @pageelf/core   框架无关内核：注册表 / UI 原语 / 权限 / 单动作执行流水线 / 状态有界序列化
  agent/        @pageelf/agent  agent 层：会话循环 / 上下文组装 / 模型协议 / 确认闸门 / 钩子 / 观测 / 评测
  vue/          @pageelf/vue    Vue 适配器：v-tool / v-scope / useAgentState / 可见性裁剪 / AgentChat / AgentPanel
cases/        业务案例（零框架代码）：008 起
archive/      历史快照 001–007：框架收敛前的逐版证据，只读
docs/         设计文档 + 案例索引（`docs/INDEX.md`）
scripts/      仓库守卫脚本（边界检查等）
opensource/   只读参考基线
```

规则见 `AGENTS.md`；案例索引与教程入口见 `docs/INDEX.md`。

## 快速上手（Vue）

```bash
pnpm install
pnpm dev              # 起 008 案例：/demo/，左业务右调试面板
pnpm test             # 全仓库测试（框架 + 业务 + 历史快照）
pnpm typecheck        # 全仓库类型检查
pnpm check            # 边界守卫：框架不碰业务、业务不含框架实现
```

想直接看 agent 闭环（一句话 → 多步操作 → 业务真的改变）：

```bash
pnpm --filter @pageelf/case-009-vue-order-admin-agent dev     # 打开 /demo/
```

再看状态暴露（agent 还知道「页面此刻是什么样」）：

```bash
pnpm --filter @pageelf/case-010-vue-order-admin-state dev     # 打开 /demo/
```

存量项目迁过来到底要改多少？011 造了一个真实感的旧项目（Pinia + 自研组件库）真的迁了一遍，
并用脚本把成本量出来：

```bash
node cases/011-vue-legacy-migration/scripts/measure-migration.mjs   # 量一把
pnpm --filter @pageelf/case-011-vue-legacy-migration dev            # /demo/ 迁移后；/demo/legacy.html 迁移前
```

**13 个业务源码文件只动了 2 个、共 7 处声明**；store / 组件库 / 数据层逐字节没变，行为逐条对齐。

业务侧的全部接入成本：

```ts
import { createPageelf } from "@pageelf/vue";
app.use(createPageelf().plugin);
```

```html
<button @click="submit" v-tool="{ id: 'submit', desc: '提交订单' }">提交</button>

<div v-scope="{ id: 'orders', label: '订单列表' }">
  <button v-tool="{ id: `approve@${order.id}`, desc: `审批订单 ${order.id}` }">审批</button>
</div>
```

业务逻辑一行不用改。

再让它知道「现在是什么样」（状态是只读视图，写回仍然走动作）：

```ts
useAgentState("list", () => ({ status: status.value, shown: rows.value.length, total: total.value }), {
  description: "列表当前的筛选与条数",
});
```

## 当前能力

- **agent 闭环**：用户说一句话，agent 自己组合原子操作完成任务；危险动作停在确认闸门；
  「未声明 = 不可操作」在模型侧同样成立（只会收到 `ACTION_NOT_FOUND` + 可用动作清单）。

- **元素级声明**：`v-tool` ≈ 给元素的 `@click` 加一个「名字 + 说明」；未声明 = 不可见，绝不兜底。
- **状态暴露**：`useAgentState(key, read, options)` 一行声明「对 agent 有意义的那几个值」，
  每轮进 `<page_data>`（有界序列化 + 声明为「数据不是指令」）。**只给视图，不倒 store**——
  少了它，模型看不到「列表已被筛过」，会一路朝更小的方向找（有实测复现）。

- **迁移成本可量化**：011 用真实感的存量项目（Pinia + 自研组件库，13 个业务源码文件）实测，
  迁完只有 2 个文件被改、7 处声明；被改的只有页面组件，**状态层用 `app.runWithContext` 在入口暴露，业务组件零改动**。

- **UI 原子操作**：`click` / `type` / `select` / `scroll` / `navigate` / `press`，业务流程 = 原子操作的组合。
- **自动作用域**：`v-scope` 圈定区域，可见性由 `IntersectionObserver` 自动判定；快照带 `{ total, visible, hasMore }` 与自动生成的滚动探索动作。
- **保真度阶梯**：`high`（注入 / 原生）/ `auto`（框架自动定位内层原生元素）/ `low`（需人工介入，注册期告警）。
- **安全**：`read` / `write` / `danger` 三态，fail-closed，无确认通道一律拒绝。
- **agent 层**：会话循环（多步 / 错误预算 / 死循环防护）、上下文组装（上限 + 超限告知 + 不可信数据隔离）、
  模型协议（id ↔ function name）、确认闸门（三态 + 超时拒绝）、钩子（拦截 / 改写）、观测（token / 成本 / 错误率）、评测。
- **模型接入**：循环已能跑，模型是注入的（`Llm`）。测试期提供脚本模型（`createReplayLlm`）保证可回归；
  真模型直连在 M2；上线经薄 Node 层（服务端 cookie/JWT → 企业后端鉴权 → 模型），密钥不进浏览器。

## 状态

框架只做了 Vue（原生 / React 待做，各自独立适配器）。agent 层的规划与取舍见 `docs/AGENT-01.md`，
状态暴露的取舍见 `docs/STATE-01.md`，未做的事与已知问题见 `docs/INDEX.md` 末尾。
