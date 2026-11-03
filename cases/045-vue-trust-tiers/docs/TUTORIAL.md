# 零后端的信任分层

> 目标读者：正在评估「接入 agent 到底要改多少东西」的前端工程师。
> 这一版回答的问题是：**普通项目要不要为审批再建一个后端？** 答案：大多数不用。

---

## 介绍

043 / 044 把外部 Agent 的审批推进到了「后端签发 challenge、一次性 receipt」。那是很有价值的高保证档，
但它解决的是**第三方 Agent + 不可逆业务动作 + 需要服务端核验**的组合。它不应该成为每个 Vue 项目接入 pi 的门槛。

真实项目的绝大多数操作可以分成三档：

1. 低风险、可逆：搜索、筛选、勾选、改优先级 —— 不该打断用户。
2. 普通写操作：批量修改、保存编辑 —— 第一次问一下，允许后同类可以不再问。
3. 破坏性操作：删除、清空、重置 —— 每次都必须重新批准。

这三档已经是框架现有 `kind` / `confirm` 的能力，**不需要新包、不需要新后端、不需要 token**。
045 用一份完整的 Todo 业务把这条路径钉住，并把 044 明确降级为可选升级项。

## 快速上手

```bash
pnpm --filter @plingjs/case-045-vue-trust-tiers dev
pnpm --filter @plingjs/case-045-vue-trust-tiers test
```

默认是脚本模型，不联网。打开右下角浮窗，点推荐任务即可：

| 任务 | 预期 |
| --- | --- |
| 勾掉猫粮（直接执行） | 不弹确认，勾选立刻生效 |
| 全部完成（首次确认） | 停下来一次；点「批准本次」后全部完成 |
| 编辑牙医（保存时确认） | 填值不打断，保存时问 |
| 删除猫粮（每次确认） | 每次都问，且没有「始终允许」 |

想用真模型：复制 `.env.example` 为 `.env.local`，填 `VITE_AGENT_BASE_URL` / `VITE_AGENT_MODEL` / `VITE_AGENT_API_KEY`，
重启 dev server，再勾选页面底部的「使用 .env.local 里的真模型」。

## 详细功能

### 1. 三档来自同一份声明

本页在入口把默认档位设成保守模式：

```ts
createPling({ agent: { config: { defaultApproval: "kind" } } });
```

含义是：`read` 不问，`write` 问一次，`danger` 每次都问。随后用 `v-tool` 精准覆盖：

```vue
<!-- 低风险、可逆：明确放行 -->
<input v-tool="{ id: 'search_query', action: 'fill', confirm: false, desc: '搜索' }" />

<!-- 普通写操作：问一次，可记住同形状动作 -->
<button v-tool="{ id: 'toggle_all', confirm: true, desc: '把所有待办标记为完成' }">全部完成</button>

<!-- 破坏性操作：danger，永远每次都问 -->
<button v-tool="{ id: 'reset_all', kind: 'danger', desc: '重置全部数据（不可逆）' }">重置</button>
```

解析结果是快照里的 `approval`：

| `approval` | 行为 |
| --- | --- |
| `none` | 直接执行 |
| `ask` | 问一次；用户可选择「本次会话内始终允许」，按动作形状记住 |
| `ask-always` | 每次都问；不提供「始终允许」 |

### 2. 为什么低风险动作要写 `confirm: false`

如果全局用默认 `defaultApproval: "danger"`，write 本来就不问，不需要写 `false`。
但 045 故意把默认档设成 `kind`，用更保守的基线展示：**要放行哪些动作，开发者必须明确说出来**。

这适合写操作较多、但每次都不想被弹窗打断的页面：先把默认收紧，再给可逆动作逐个开绿灯。

### 3. `confirm: true` 与「始终允许」

`confirm: true` 让一个 write 动作进入 `ask` 档。用户第一次批准时可以选择：

- 「批准本次」：只放行这一次；
- 「本次会话内始终允许」：本会话内同形状动作不再问。

「同形状」由动作 id 推导：`remove@t4` 与 `remove@t1` 属于同一类，但 `delete_all` 不是。
这也是为什么 045 的「删除猫粮」下一次仍然会问 —— 它是 `danger`，使用 `ask-always`，**任何记忆都不生效**。

### 4. `danger` 是下限，不是建议

危险动作可以写成 `kind: "danger"`，也可以写 `confirm: "always"`；两者都会得到 `ask-always`。
即使 UI 或用户误发「始终允许」，执行层也会把它降级成本次批准。

注意：`confirm: false` 不会把 danger 变安全。框架会发出告警，但**开发者显式写 false 时仍然会放行**。
不要把 `confirm: false` 当成「我保证这个危险动作没问题」的写法；它只适合真正可逆的低风险动作。

### 5. 它和 044 的边界

| 需求 | 选哪一档 |
| --- | --- |
| 页面内 agent 操作可逆 UI | `none` / `ask` |
| 页面内 agent 做普通写操作 | `ask` |
| 页面内 agent 做删除 / 清空 | `ask-always`（本案例） |
| 外部 Agent、需要后端核验批准 | 044 的 challenge / receipt |
| 业务需要事务、幂等、审计落库 | 业务后端负责，不是前端确认面板 |

## API 参考

### `v-tool` 里与审批有关的字段

| 字段 | 取值 | 默认 | 说明 |
| --- | --- | --- | --- |
| `kind` | `"read" \| "write" \| "danger"` | `"write"` | 风险等级；低于原语下限时会被抬回下限 |
| `confirm` | `false \| true \| "always"` | 省略 | 显式覆盖确认策略；`danger` 永远至少 `ask-always` |

### 应用级默认档

```ts
createPling({ agent: { config: { defaultApproval: "kind" } } });
```

| 值 | read | write | danger |
| --- | --- | --- | --- |
| `"danger"`（默认） | 不问 | 不问 | 每次都问 |
| `"kind"`（本案例） | 不问 | 问一次 | 每次都问 |

也可以用 `.env.local` 的 `VITE_AGENT_DEFAULT_APPROVAL=kind`。单个动作的 `confirm` 永远优先。

### 快照里的 `approval`

`pi.registry.snapshot().actions[n].approval` 只有三种值：`none` / `ask` / `ask-always`。
它可以直接用来做开发期图例、覆盖率检查或业务审计，不需要再跑一遍规则。

## 如何验证

### 自动测试

```bash
pnpm --filter @plingjs/case-045-vue-trust-tiers typecheck
pnpm --filter @plingjs/case-045-vue-trust-tiers test
```

重点覆盖在 `test/trust-tiers.test.ts`：

- 同一份 registry 里同时解析出 `none` / `ask` / `ask-always`；
- `ask` 档选择「始终允许」后，第二次同形状动作不再打断；
- `ask-always` 档即使回复「始终允许」，第二次仍然会问；
- `danger` 在确认面板里没有「本次会话内始终允许」按钮（`dock-flow.test.ts`）。

### 手动验收

1. 点「勾掉猫粮（直接执行）」：不应出现确认面板。
2. 点「全部完成（首次确认）」：出现一次确认；批准后 6 条全部完成。
3. 再点一次「全部完成（首次确认）」：如果第一次选了「始终允许」，这一次不应再问。
4. 点「删除猫粮（每次确认）」：每次都出现确认，且没有「始终允许」。
5. 刷新页面再操作一次：会话记忆清空，`ask` 档重新询问。

## 已知限制

- **没有服务端核验**：本地确认只能证明「浏览器里有人点了按钮」，不能证明请求没有被页面脚本伪造。
- **不防 XSS**：拥有页面脚本执行权的攻击者可以绕过整个确认面板。
- **没有持久审计**：`ask` 的「始终允许」只存在当前会话内存，刷新即失效；也不会写后端。
- **前端不负责事务**：动作函数调用哪个业务 API、是否幂等、是否与写操作同事务，仍由业务后端决定。
- **不是外部 Agent 的委托凭证**：需要不可否认的批准记录时使用 044；需要身份与权限时还需要后端认证。

因此 045 适合作为默认接入路径；044 是高保证升级路径，不是前置条件。
