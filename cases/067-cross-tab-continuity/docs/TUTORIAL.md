# 跨标签页任务驻留

> 适用：同一个 Web 应用开着多个标签页，用户希望「这个任务在另一个标签页里接着做」。
> 记住一句话：**检查点回答「做到哪」，执行租约回答「现在谁有权继续」；恢复的永远是任务，不是页面。**

## 1. 介绍

SPA 的路由切换不会销毁 document，MPA 的整页导航会销毁 document；跨标签页则是**两份 document 同时存在**：

```text
标签页 A                                标签页 B
  ├─ registry（A 页面的动作）              ├─ registry（B 页面的动作）
  ├─ session（A 的对话 / 事件）            ├─ session（B 的对话 / 事件）
  └─ 检查点 + 执行租约  ── localStorage ──→  检查点 + 执行租约
                         BroadcastChannel
```

如果没有租约，两个标签页都会以为自己该继续跑，结果就是重复点击、重复提交。
如果没有检查点，另一个标签页只知道自己有执行权，却不知道任务做到哪。

`continuity: { scope: "browser" }` 同时提供两件事：

- **检查点**：目标、最近对话 / 事件、历史摘要、页面身份、开始页；
- **执行租约**：`ownerId` + 过期时间；同一任务同一时刻最多一个 owner。

它**不会**：

- 把 A 的 DOM、元素引用或滚动位置搬到 B；
- 恢复待确认审批、人工接力队列或敏感真值；
- 自动抢占。接管必须由用户显式点击；
- 做跨设备 / 跨浏览器。当前只支持同 origin 的多个标签页。

## 2. 快速上手

在应用入口加一个配置即可：

```ts
const pling = createPling({
  agent: {
    continuity: {
      scope: "browser",
      leaseTtlMs: 30_000,   // owner 每 1/3 TTL 续租一次
      takeover: "manual",   // 默认；不允许自动抢任务
    },
    config: { limits: { maxTurns: 100 } }, // demo 用；生产默认 10
  },
});
pling.dock({ title: "Todo 助手" });
```

打开两个标签页，按 README 的六步验证。内置浮窗会自动出现「任务」页签：

```text
对话 | 最近操作 | 任务
```

- 「跟随」：只读接上任务历史；直接输入新目标会分叉出新任务，原任务不受影响；
- 「接管」：原子抢占租约，旧 owner 收到失权事件并停止；
- 已完成任务只显示「跟随」；跟随完成后可以直接输入一句新任务，另起一个共享任务。

## 3. 详细功能

### 3.1 角色

| 角色 | 含义 | 能发消息 / 执行动作 |
| --- | --- | --- |
| `owner` | 当前持有租约 | ✅ |
| `follower` | 只读跟随 | ❌（`send()` 会从当前任务 fork 一条新任务） |
| `unowned` | 没有绑定任务，或 owner 已正常释放 | ✅（发送即新建任务） |

正常 follower 调用 `send()` 不会执行原任务，而是从当前任务 fork 一条新任务。只有本页已经
因为被接管而 `leaseLost` 时，才需要先重新跟随 / 接管：

```ts
ContinuityAuthorityError {
  code: "OWNER_MISMATCH",
  message: "本页已经失去任务执行权；请先从「任务」里跟随或重新接管，再继续"
}
```

如果跟随的是一个**已完成**任务，`continuity.completed === true`，此时允许直接发送新任务：
框架会创建一个全新的 `sessionId`（不复制已完成任务作为新分支），不会覆盖旧任务。

### 3.2 任务发现

```ts
const tasks = await runtime.continuity.tasks();
// [{ sessionId, revision, status, goal, updatedAt, ownerActive }, ...]

await runtime.continuity.follow(tasks[0].sessionId);   // 只读
await runtime.continuity.takeover(tasks[0].sessionId); // 显式接管
```

`tasks()` 按 `updatedAt` 倒序返回最近任务，默认最多 20 条。
`ownerActive` 只表示租约还没过期，不代表任务一定在跑（比如模型请求之间）。

### 3.3 UI 怎么刷新

```ts
const off = runtime.continuity.subscribe(() => {
  renderRole(runtime.continuity.role);       // owner / follower / unowned
  renderLeaseLost(runtime.continuity.leaseLost);
  void refreshTasks();                        // 重新 tasks()
});
```

内置浮窗用稳定签名避免检查点每更新一次就替换 DOM —— 否则用户正在点的「接管」按钮会被抽走。

### 3.4 失权

旧的 owner 会在三种情况下失权：

1. 另一个标签页显式 `takeover()`；
2. 心跳续租失败 / 租约过期；
3. 写检查点时 authority 返回 `OWNER_MISMATCH`、`LEASE_EXPIRED`、`LEASE_REVOKED` 或 `NOT_FOUND`。

失权后：

- `role` 变为 `follower`，`leaseLost` 变为 `true`；
- 当前循环被 abort，`status` 变为 `cancelled`；
- 确认队列与人工接力队列被清空；
- 不再写检查点；
- 事件流补一条 `notice`：`当前页面已失去任务执行权……`。

另外，用户主动点「停止」等价于**主动放弃执行权**：立即停止续租并释放租约，任务变成
`suspended`，其他标签页不需要等 TTL 过期就能接管。本页再次发送时会重新认领同一个任务；
如果期间已被别的标签页接管，则得到 `LEASE_HELD`，需要显式接管。

失权不是「等它自己跑完」：在飞的模型请求会被中止。

### 3.5 检查点写回

owner 每次事件 / 历史变化都会写检查点，写入使用 `compareAndSwap`：

```ts
{
  sessionId,
  expectedRevision,   // 读到的版本
  ownerId,
  leaseId,
  next                // 下一次检查点
}
```

版本不一致会得到 `REVISION_CONFLICT`，不会悄悄覆盖另一个标签页刚写的内容。
任务收口（`final`）后释放租约，检查点保留，状态变为 `done`。

### 3.6 浏览器实现与失败关闭

默认的 `createBrowserContinuityAuthority()` 用：

| 能力 | 用途 |
| --- | --- |
| `localStorage` | 保存检查点信封（v2） |
| `BroadcastChannel` | 通知其他标签页：租约 / 检查点 / 清除 |
| Web Locks | 保证 `create / claim / renew / release / compareAndSwap` 单写 |

如果浏览器没有 Web Locks，创建 owner 或写入会 **fail-closed**，抛出
`STORE_UNAVAILABLE`，提示注入 authority 或退回 `scope: "tab"`。
框架不会在无法保证单写时假装自己取得了租约。

`localStorage` 不可用（隐私模式 / 配额 / 安全策略）同样 fail-closed。
任务信封的 TTL 默认 2 小时；过期任务不会出现在 `tasks()` 里。

### 3.7 不恢复什么

| 内容 | 是否恢复 |
| --- | --- |
| 目标、最近对话 / 事件、历史摘要 | ✅ |
| 页面身份、开始页 | ✅（只读线索） |
| DOM、元素引用、滚动位置 | ❌ 新 owner 重新观察 |
| 待确认审批、人工接力队列 | ❌ 必须重新发起 |
| 敏感真值 | ❌ 落盘前换回 `{{p:...}}` 代号 |
| 动作执行权 | ❌ 只给当前 owner |

接管后的新 owner 使用**自己的** registry 与 executor。A 页面上的 `add_todo@t3` 在 B 页面上可能
指向另一行，所以任务恢复后模型仍要先看 B 的当前快照，不能复用旧动作引用。

## 4. API 速查

```ts
continuity: {
  scope: "browser",
  authority?: ContinuityAuthority,
  key?: string,
  leaseTtlMs?: number,      // 默认 30s
  takeover?: "manual" | "off",
  maxTasks?: number,        // 默认 20
  ttlMs?: number,           // 任务信封 TTL，默认 2h
}
```

```ts
runtime.continuity.scope       // "tab" | "browser"
runtime.continuity.role        // "owner" | "follower" | "unowned"
runtime.continuity.sessionId   // 当前绑定的任务 id
runtime.continuity.leaseLost   // 是否因接管 / 过期失权
runtime.continuity.completed   // 当前任务是否已收口
runtime.continuity.tasks()
runtime.continuity.follow(id)
runtime.continuity.takeover(id)
runtime.continuity.fork(id, { goal?: string }) // 新任务，源任务不变
runtime.continuity.subscribe(fn)
runtime.continuity.flush()
```

自定义 authority 只需实现：

```ts
list / read / create / claim / renew / release / compareAndSwap / remove / subscribe?
```

`createMemoryContinuityAuthority()` 用于测试；企业后端可以把同一契约落到 Postgres / Redis，
但必须原子裁决 `claim` 与 `compareAndSwap`。

## 5. 原理：一次接管的时序

```text
A: send() → authority.create(envelope) → ownerId=A, leaseId=lease-A
A: 每 TTL/3 → authority.renew()
A: 每个事件 → authority.compareAndSwap(expectedRevision)

B: tasks() → 读到 A 的任务（ownerActive=true）
B: follow(taskId) → 只读复制检查点，role=follower
B: takeover(taskId) → authority.claim(preempt=true)
      → ownerId=B, leaseId=lease-B, revision+1
      → BroadcastChannel("lease")
A: 收到 lease 变化（ownerId / leaseId 不是自己）
      → loseLease(): abort loop / 清队列 / 发 notice / 不再写检查点
B: role=owner，继续用 B 的 registry 执行
```

`claim(preempt)` 是唯一会替换 owner 的入口；普通恢复 / `follow()` 永远不会抢占。
fork 走 `authority.create()`：分配新的 `sessionId`，复制有界历史，并在摘要里记录来源；
它不 claim、不 release，也不写源任务的检查点。只读跟随者直接 `send()` 时默认走这条路径。

## 6. 测试

```bash
pnpm --filter @plingjs/case-067-cross-tab-continuity test
pnpm --filter @plingjs/case-067-cross-tab-continuity typecheck
pnpm --filter @plingjs/agent test
```

- `packages/agent/test/residency.test.ts`：authority 的租约 / 版本 / 过期 / 清除语义；
- `packages/agent/test/cross-tab.test.ts`：A 执行 → B 跟随 → B 接管 → A 失权 → B 继续写回；
- `cases/067-cross-tab-continuity/test/continuity.test.ts`：浮窗任务区、角色提示、按钮与失权 DOM；
- `cases/067-cross-tab-continuity/test/todo.test.ts`：业务页面本身仍然只用普通 DOM 声明。

真实浏览器手工验证：README 六步。建议第二个任务用「新增 20 条」这类多步任务，给自己留出接管时间。

## 7. 已知限制

- 只支持同 origin；跨设备 / 跨浏览器需要宿主后端实现 `ContinuityAuthority`。
- 没有 Web Locks 的浏览器 fail-closed；可用 `authority` 注入替代实现。
- 不做自动接管；`takeover: "off"` 连手动接管也关闭。
- 不恢复审批 / 人工接力；这是权限边界，不是遗漏。
- 任务列表来自本地存储，清理浏览器数据会一起消失；业务数据不受影响。
- fork 已实现（案例 068）；接管是换 owner，fork 是另一条任务。
