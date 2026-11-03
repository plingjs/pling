# 跨上下文续接（同一个任务，只有一个执行者）

> 检查点回答「做到哪」，执行租约回答「现在谁有权继续」。恢复的永远是任务，不是页面。

## 它解决什么

同一个应用开两个标签页，或用户换到另一台设备时，常见需求是：

- A 标签页正在让 agent 处理一个多步任务；
- 用户切到 B 标签页，想看到进度，或把任务接过来继续做。

如果没有租约，A、B 会同时执行，重复点击、重复提交；如果没有检查点，B 不知道任务做到哪。
`scope: "browser"` 解决同一浏览器内的标签页；`scope: "remote"` 把同一份租约契约交给宿主后端，
从而跨浏览器、跨设备。两者都**只恢复任务，不合并 DOM**。

## 快速开始

在应用入口加一处配置：

```ts
const pling = createPling({
  agent: {
    continuity: {
      scope: "browser",
      leaseTtlMs: 30_000,  // owner 每 1/3 TTL 续租
      takeover: "manual",  // 默认：只允许用户显式接管
    },
  },
});
pling.dock();
```

打开两个标签页：

1. 在 A 发一个多步任务；
2. 在 B 的浮窗切到「任务」；
3. 点「跟随」只读接上；
4. 点「接管」取得执行权，A 立即停止并显示失权提示；
5. B 继续发消息，动作走 **B 页面自己的** registry / executor。

如果 B 只是想试另一个方案，不需要接管：跟随之后直接输入新目标，框架会 fork 出一条新任务，
A 的原任务继续执行。

## 跨设备：`scope: "remote"`

换设备时，`localStorage` 与 Web Locks 不再共享。把 authority 换成宿主提供、服务端裁决的实现：

```ts
import { createHttpContinuityAuthority } from "@plingjs/continuity-http";

const pling = createPling({
  agent: {
    continuity: {
      scope: "remote",
      authority: createHttpContinuityAuthority({ baseUrl: "/pling/continuity" }),
      leaseTtlMs: 30_000,
      takeover: "manual",
    },
  },
});
```

`remote` 必须显式提供 `authority`，否则构造失败。HTTP client 只负责映射
`ContinuityAuthority` 契约；服务端必须：

- 从已验证的 Cookie / JWT / SSO 会话取 `userId`，绝不信任请求体；
- 用服务端时间判断租约；
- 把 revision 校验、owner 校验、写新 lease 放在同一个事务；
- 只保存脱敏检查点与租约元数据，不保存 DOM、截图、Cookie、JWT 或敏感真值。

SSE 只用于加速失权 / 状态通知，不是权限来源。每次发送、续租与检查点写回仍走 HTTP；
网络失败、401、租约无法证明有效时统一 **fail-closed**，旧 owner 停止执行。

浏览器 authority 与 Web handler 由可选包 `@plingjs/continuity-http` 提供。主入口不含数据库、
Redis、SSO 或 UI；企业实现 `ContinuityBackend` 与 `ContinuityIdentity` 即可。内存后端
`createMemoryContinuityBackend()` 只从 `@plingjs/continuity-http/testing` 导出，用于测试和本地演示。
同一个入口还提供后端一致性套件，生产适配器至少要通过它：

```ts
import { assertContinuityBackendConformance } from "@plingjs/continuity-http/testing";

await assertContinuityBackendConformance(backend, {
  expiryTtlMs: 1_100,
  advanceTime: () => clock.advance(1_200),
});
```

它会创建、抢占和删除测试任务，检查用户隔离、并发接管、stale revision、release 重认领与租约过期。
请使用一次性测试用户命名空间或独立测试库，不要对生产用户运行。

完整接线见 `cases/069-cross-device-continuity`；Postgres 行锁参考见
`cases/070-node-continuity-postgres`。生产仍需接入真实 SSO、迁移、连接池和事件总线。

## 角色

| 角色 | 含义 | 能执行 |
| --- | --- | --- |
| `owner` | 持有租约 | ✅ |
| `follower` | 只读跟随 | ❌（直接发送会 fork 新任务） |
| `unowned` | 没有绑定任务 | ✅（发送即新建任务） |

进行中的任务被跟随后再 `send()` **不会改写原任务**，而是创建一个新 `sessionId` 的分叉任务。
已完成任务可以只读跟随，也可以直接输入一句新任务另起一个共享任务。

## 发现与接管

```ts
const tasks = await runtime.continuity.tasks();
await runtime.continuity.follow(tasks[0].sessionId);
await runtime.continuity.takeover(tasks[0].sessionId);
await runtime.continuity.fork(tasks[0].sessionId, { goal: "换一个方案" });
```

内置浮窗已经接好这套 UI；自定义界面用 `subscribe()` 刷新：

```ts
const off = runtime.continuity.subscribe(() => {
  // runtime.continuity.role / leaseLost / completed
  void runtime.continuity.tasks();
});
```

## 分叉：复制任务，不抢执行权

`fork(sourceSessionId, { goal? })` 会分配新的 `sessionId` 与新租约，复制源任务的有界历史，
但不会 `claim`、`release` 或写入源任务。因此源 owner 不会失权，两条任务从此独立演进。

```ts
const forkedId = await runtime.continuity.fork(sourceId, {
  goal: "只处理今天到期的待办",
});
```

省略 `goal` 时沿用源目标。内置浮窗对进行中的 follower 采用最省心的规则：
**直接发送 = 自动分叉**；任务行另提供「分叉」按钮。

## 失权时会发生什么

旧 owner 发现租约被替换后会：

- abort 当前模型请求，状态变为 `cancelled`；
- 清空确认队列与人工接力队列；
- 停止写检查点；
- 在事件流里补一条 `notice`；
- `role` 变为 `follower`，`leaseLost` 变为 `true`。

**失权立即停**，不会先跑完当前动作再说。

用户主动点「停止」则等价于主动放弃执行权：立即停止续租并释放租约，任务变为 `suspended`，
其他标签页不必等 TTL 过期；本页再次发送会重新认领同一个任务。

## 恢复边界

| 内容 | 是否恢复 |
| --- | --- |
| 目标、最近对话 / 事件、历史摘要 | ✅ |
| 页面身份、开始页 | ✅（只读线索） |
| DOM、元素引用、滚动位置 | ❌ |
| 待确认审批、人工接力 | ❌ |
| 敏感真值 | ❌ |
| 动作执行权 | ❌ 只给 owner |

新 owner 必须重新观察当前页面，不能复用旧页面的动作引用。

## 浏览器实现

默认 authority 使用：

- `localStorage` 保存检查点；
- `BroadcastChannel` 广播租约 / 检查点变化；
- Web Locks 保证 `create / claim / renew / release / compareAndSwap` 单写。

没有 Web Locks 或存储不可用时 **fail-closed**，不会假装取得租约。
需要自建后端时实现 `ContinuityBackend`，并保证 `claim` / `compareAndSwap` 原子；
`@plingjs/continuity-http` 已提供浏览器客户端、Web handler 与一致性套件，案例 069 是端到端接线示例。

Postgres 参考实现把 `claim / renew / release / compareAndSwap / remove` 放进同一个事务，先
`SELECT ... FOR UPDATE` 再写；`create` 用单条 upsert 加过期条件。两个 Node 副本共享同一数据库时，
owner 与 revision 以数据库为准。`onChange` 在提交后发通知，可接 Redis / NATS / Postgres `NOTIFY`；
通知只含租约 / revision 元数据，失败不影响已提交事实。

## 和 MPA 连续性的区别

- [MPA 连续性](/guide/mpa-continuity)：同一个标签页，整页导航后接上任务；`sessionStorage`。
- 跨标签页：`scope: "browser"`，用 `localStorage` + Web Locks 决定唯一 owner。
- 跨设备：`scope: "remote"`，用宿主后端与服务端时间裁决唯一 owner。

两者都只恢复任务，不恢复页面。

完整案例：`cases/067-cross-tab-continuity`（跟随 / 接管）、`cases/068-cross-tab-fork`（分叉）、
`cases/069-cross-device-continuity`（跨设备 HTTP authority）、
`cases/070-node-continuity-postgres`（Postgres 事务后端 + 一致性套件）。
API 见[跨上下文参考](/reference/cross-tab-continuity)。
