# 跨上下文任务连续性：会话驻留与执行租约

> 状态：设计基线 + 最小跨标签页 / 跨设备实现（2026-10-22）。`scope: "browser"` 与
> `scope: "remote"` 的最小链路已落地；自动接管仍未实现。实现入口：
> `packages/agent/src/residency.ts` / `session.ts`，
> `packages/continuity-http/src/`（浏览器 HTTP authority / Web handler / 测试内存后端），
> 案例：`cases/067-cross-tab-continuity`（跟随 / 接管）、`cases/068-cross-tab-fork`（分叉）、
> `cases/069-cross-device-continuity`（HTTP authority / 服务端租约 / SSE）。
> 关联：`docs/PROJECTION-01.md`、`docs/SURFACE-01.md`、`docs/ROADMAP.md` 中的 M4 剩余边界。
> 目标读者：`@plingjs/agent`、各 UI 适配器、企业宿主后端的实现者。

## 0. 一句话

**检查点回答「任务做到哪了」，执行租约回答「现在谁有权继续做」；恢复的永远是任务，不是页面。**

跨标签页 / 跨设备不是再合并一份 DOM，也不是把 Surface 变成有状态的遥控器。它属于
Agent 会话生命周期中的**会话驻留（session residency）**问题：

```text
core / dom / vue / react / vanilla   页面能力、快照与执行
agent                                目标、对话历史、事件、任务检查点
residency / lease                    同一任务此刻由谁驱动
surface / delegation / server        外部 Agent 身份、授权、审计（另一条线）
```

三者不能互相替代：

- 有检查点、没有租约：两个标签页都以为自己该继续跑，会重复点击、重复下单。
- 有租约、没有检查点：只有一个标签页在跑，但它刷新或设备切换后不知道任务做到哪。
- 有 Surface 授权、没有任务租约：外部 Agent 获得了能力，并不等于它拥有页面里那一段正在进行的 Agent 任务。

## 0.1 当前实现进度（2026-10-22）

已落地的最小切片：

- `ContinuityAuthority` 契约、内存实现、浏览器实现（`localStorage` + `BroadcastChannel` + Web Locks；
  缺 Web Locks fail-closed）；
- `continuity: { scope: "browser", leaseTtlMs, takeover, maxTasks }`；
- `tasks()` / `follow()` / `takeover()` / `subscribe()` / `flush()`，以及 `role` / `sessionId` /
  `leaseLost` / `completed`；
- 检查点 `compareAndSwap(expectedRevision)` 防丢写；租约每 TTL/3 续期；
- 旧 owner 失权后 abort、清确认 / 人工接力队列、停止写检查点，并补一条 `notice`；
- 用户主动停止 / 取消时立即停止续租并释放租约（任务变 `suspended`），再次发送重新认领同一任务；
- 原生浮窗「任务」页签：任务发现、只读跟随、手动接管、失权提示；
- `fork()`：从源检查点复制出新 `sessionId` 与新租约，源任务 owner / revision / 租约完全不变；
  follower 直接发送新目标时自动 fork，任务区的「分叉」按钮走同一入口；
- `scope: "remote"`：复用同一套 claim / renew / CAS / fork 逻辑，authority 由宿主注入；
  `remote` 缺少 authority 时构造失败；
- case 069 的浏览器 HTTP authority、Web `Request → Response` handler、SSE、认证用户隔离与
  fail-closed 参考实现；服务端内存实现只用于演示，生产替换为 Postgres 事务；
- case 067 的双标签页真实浏览器验证与自动化测试。

案例：`cases/067-cross-tab-continuity`（跟随 / 接管）、`cases/068-cross-tab-fork`（分叉）、
`cases/069-cross-device-continuity`（跨设备）。

尚未实现：自动接管、生产级持久化 / SSO 集成包、远程 DOM 执行。

## 1. 与现有能力的关系

### 1.1 MPA continuity（M4.7）

现有 `packages/agent/src/continuity.ts` 解决的是：

- 同一标签页、同一 origin，整页导航后恢复有界检查点；
- 默认存储在 `sessionStorage`，因此天然不跨标签页；
- 默认 TTL 2 小时，保留最近 20 条消息 / 60 个事件；
- 恢复目标、摘要、历史、事件、页面身份与开始页；
- 不恢复 DOM、动作引用、待审批、人工接力与敏感真值；
- 被整页导航截断的 tool call 会补一条「结果未知」，避免模型误以为动作成功。

这部分继续保留。本文的 `scope: "tab"` 就是它，不改变现有默认行为。

### 1.2 Surface

`@plingjs/surface` 解决的是「外部 Agent 此刻被允许调用哪些业务能力」：

- 能力清单与作用域交集；
- 过期、撤销、限流、防重放与审计；
- 无通用 `click(selector)` / `eval` 逃逸口。

它不解决任务恢复，也不应该新增 `claimTask` 一类方法。Surface 的一次 `invoke` 是一次能力调用；
跨标签页接管的是一段 Agent 任务，两者的生命周期与失败语义不同。

### 1.3 delegation

`@plingjs/delegation` 的委托凭证解决「哪个外部 Agent、代表哪个用户、能做什么」。
任务租约解决「同一个用户自己的两个页面上下文，哪一个现在拥有执行权」。

委托凭证可以参与跨设备租约的**认证**，但不是租约本身。租约必须由宿主后端原子裁决，
不能因为携带了一张有效委托凭证就自动取得执行权。

### 1.4 页面投影

Shadow DOM / iframe 投影扩大的是**同一个 document 世界里的可操作范围**；
跨标签页 / 跨设备扩大的是**任务驻留范围**。二者没有共享状态：

- 投影可以合并 registry、坐标和页面身份；
- 续接只能恢复页面身份这条「线索」，不能把另一个标签页的 DOM、元素引用或滚动位置搬过来。

## 2. 设计原则

1. **同一任务、同一时刻、最多一个执行 owner。** follower 可以很多，执行者只能有一个。
2. **默认只读跟随 + 用户手动接管。** 不自动抢占、不在后台偷偷抢任务。
3. **恢复的是检查点，不是页面。** 新 owner 必须重新观察当前页面、重新解析动作。
4. **失权立即停。** owner 一旦失去租约，必须在下一个安全点停止发起新动作，并取消旧的确认与接力。
5. **接管与 fork 必须分开。** 接管是同一个 `sessionId` 换 owner；fork 是新任务、新 `sessionId`，旧 owner 不受影响。
6. **失败关闭。** 无法证明租约有效、无法原子写入、时钟或版本不一致时，不继续执行。
7. **不把 Surface / delegation / continuity 揉成一个协议。** 三者可以协作，但各自保留清晰边界。

## 3. 任务状态机

持久化状态只有三种：

```text
                 claim / resume
  suspended ───────────────────────► active
      ▲                                  │
      │ lease lost / owner release       │ final
      └──────────────────────────────────┤
                                         ▼
                                       done

  任意未完成状态超过 TTL ───────────► expired（派生状态，不落盘）
```

- `active`：有有效 owner 与租约，允许执行。
- `suspended`：任务仍在，但没有有效执行者；可被用户手动恢复或接管。
- `done`：本轮任务已完成；不再授予执行租约。继续聊应开新任务（新的 `sessionId`）。
- `expired`：由 TTL 计算出的拒绝状态，不作为持久化值；过期检查点不可恢复。

检查点里写着 `active`、但租约已经过期时，对外视图按 `suspended` 处理；authority 可以在下一次
写入时顺便把状态收敛，但 UI 不能等这次写入才停止执行。

`resumed` 是**事件**，不是状态值。恢复后仍是 `active`，但会带一个新的 `ownerId / leaseId`。
这样模型历史、UI 文案和检查点不会出现两套「正在运行」的定义。

## 4. 任务身份与租约

### 4.1 `sessionId`

一段任务的稳定身份。它只在同一个应用 origin / 同一业务租户内唯一，不能拿来跨应用识别用户。

`sessionId` 不承担认证作用。它只是查找检查点与租约的键；真正的用户身份仍来自宿主的登录态。

### 4.2 `revision`

检查点内容的单调递增版本号。规则：

- 每次语义上的任务变更（目标、消息、事件、摘要、页面身份、状态、owner 变更）递增；
- 纯心跳续租不要求递增，避免为了证明活着而制造大量版本；
- 写入必须带 `expectedRevision`，版本不一致就失败，不允许「最后写入者覆盖」。

`revision` 是跨标签页和跨设备防丢写的主闸门。没有它，两个 follower 同时恢复后提交的旧历史
会把新历史覆盖掉。

### 4.3 `ownerId`

一次运行时实例的随机标识，用于：

- 在 UI 上说明「任务正在另一个标签页执行」；
- 让旧 owner 识别自己是否已被替换；
- 审计与排障。

`ownerId` **不是身份凭证**，不能用于授权，也不能等同于用户或设备。页面同源脚本本来就能读同源存储，
所以同标签页场景的安全边界仍是 origin 本身；跨设备时才由宿主的认证与租约服务提供边界。

### 4.4 `leaseId`

每次成功 claim 生成的新 fencing token。所有检查点写入都携带它，租约服务只接受当前租约的写入。

旧 owner 即使还保留着内存里的 `leaseId`，在 claim 成功后也已经失权；它不能继续提交检查点，
也不能在下一个动作边界继续执行。

### 4.5 `leaseExpiresAt`

租约的失效时间。规则：

- 浏览器同设备场景优先使用 Web Locks 保持所有权；租约 TTL 用于覆盖崩溃、强杀和锁不可见的情况；
- 跨设备场景以服务端时间为准，不信任客户端时钟；
- TTL 到期只代表「可以重新裁决」，不代表自动接管；仍需用户显式恢复或接管；
- 后台标签页定时器可能被浏览器节流，因此实现必须在**每次动作前**向 authority 校验或续租，
  不能只依赖 `setInterval` 心跳。

## 5. 检查点信封 v2

现有 v1 信封保持兼容；共享 scope 写入 v2。v2 的核心是加入任务身份、版本与租约元数据。

```ts
interface ContinuityEnvelope {
  version: 2;
  sessionId: string;
  revision: number;

  ownerId?: string;
  leaseId?: string;
  leaseExpiresAt?: number;

  status: "active" | "suspended" | "done";
  goal?: string;
  page?: PageView;
  startPage?: PageView;
  summary: string;
  messages: LlmMessage[];
  events: SessionEvent[];
  updatedAt: number;
}
```

约束：

- 信封里的 `ownerId / leaseId / leaseExpiresAt` 是**最近一次观察到的租约快照**，不是裁决依据；
  真正的租约事实以 authority 为准。
- 仍然沿用 v1 的有界策略：消息数、事件数、单条字符上限、TTL、落盘脱敏。
- 不写入 DOM、registry、动作 id 引用、审批 token、人工接力临时值、Cookie / JWT / 敏感真值。
- 不写入 token 流式增量；只在有意义的会话事件后合并写入，可由实现做短暂节流。
- v1 → v2 的读取必须显式迁移；无法识别版本、字段损坏或缺失 `sessionId` 时 fail-closed，不猜。

## 6. 执行所有权的 port

共享模式下，检查点与租约必须由一个具备原子性的 authority 统一裁决。原因很直接：

> 「读到版本 N」和「基于 N 写入」之间如果有另一个标签页写入，单靠两个独立存储 port 无法保证
> 不会双写；租约和检查点必须在同一个原子边界内完成。

建议的内部契约如下（名称是实现建议，不改变概念）：

```ts
interface ContinuityAuthority {
  list(): Promise<ContinuityTaskSummary[]>;
  read(sessionId: string): Promise<ContinuityEnvelope | null>;

  claim(input: {
    sessionId: string;
    expectedRevision: number;
    ownerId: string;
    ttlMs: number;
  }): Promise<LeaseGrant>;

  renew(input: {
    sessionId: string;
    ownerId: string;
    leaseId: string;
    ttlMs: number;
  }): Promise<LeaseGrant>;

  release(input: {
    sessionId: string;
    ownerId: string;
    leaseId: string;
  }): Promise<void>;

  compareAndSwap(input: {
    sessionId: string;
    expectedRevision: number;
    ownerId: string;
    leaseId: string;
    next: ContinuityEnvelope;
  }): Promise<CompareAndSwapResult>;

  subscribe?(listener: (change: ContinuityChange) => void): () => void;
}
```

语义：

- `list()` 只返回当前应用 / 当前租户范围内、未过期的任务摘要，必须有上限；不能返回全部存储。
- `read()` 只读且不授予权限；follower 可以调用它。
- `claim()` 必须原子完成「校验版本 → 确认无有效 owner → 写入新 owner / lease → revision 递增」。
- `renew()` 只延长当前租约，不能更换 owner。
- `release()` 只允许当前 lease 持有者调用；可以幂等。
- `compareAndSwap()` 只在 `expectedRevision` 与当前 revision 一致且 lease 有效时成功。
- `subscribe()` 只用于通知，不是权限来源；通知丢失时下一次 `read / renew / compareAndSwap` 必须兜底。

### 6.1 失败原因

失败必须能分类，UI 不能把所有失败都显示成「网络错误」：

```text
NOT_FOUND          任务不存在或已过期
REVISION_CONFLICT  版本已经变化，需要重新读取
LEASE_HELD         已有有效 owner
LEASE_EXPIRED      当前租约已经失效
OWNER_MISMATCH     调用者不是当前 owner
LEASE_REVOKED      租约被显式撤销或任务被接管
UNAUTHORIZED       登录态 / 用户身份无法确认
STORE_UNAVAILABLE  存储 / authority 不可用
CLOCK_SKEW         跨设备时钟或服务端时间不可信
INVALID_STATE      检查点或配置状态无效
```

除 `REVISION_CONFLICT` 可在 UI 内提示用户重新读取外，其余失败都不能被当作「再试一次就继续跑」。

## 7. 接管时序

### 7.1 用户动作

新标签页 / 新设备打开同一任务时，默认提供三种动作：

| 动作 | `sessionId` | 执行权 | 结果 |
| --- | --- | --- | --- |
| 只读跟随 | 相同 | 无 | 看目标、历史与状态，不执行动作、不写检查点 |
| 接管任务 | 相同 | 从旧 owner 转给新 owner | 旧 owner 失权并停止；新 owner 重新观察页面后继续 |
| 复制为新任务（fork） | 新 | 新 owner | 保留目标与相关历史作为起点；旧任务继续由原 owner 负责 |

默认是「只读跟随」，不是自动接管。用户输入新的目标时，如果当前上下文是 follower，默认应创建 fork，
而不是偷偷修改原任务。

当前实现遵循这条规则：follower 直接 `send()` 会读取源检查点，用 `authority.create()` 建立
新 `sessionId`，并把输入作为新目标；源任务的 `claim / release / compareAndSwap` 都不会被调用。
任务列表也提供显式 `fork(sourceSessionId, { goal? })`，返回新任务 id。

### 7.2 接管序列

```text
新上下文                  authority                  旧 owner
   │                         │                          │
   │ 用户点「接管」           │                          │
   │ claim(expectedRevision) │                          │
   ├────────────────────────►│                          │
   │                         │ 原子：CAS + 新 leaseId    │
   │                         ├─────────────────────────►│ lease_lost
   │                         │                          │ cancel()
   │                         │                          │ 取消确认/接力
   │                         │                          │ 不再写检查点
   │ ◄───────────────────────┤                          │
   │ 读取最新信封            │                          │
   │ 重建模型历史            │                          │
   │ 重新观察当前页面        │                          │
   │ 继续执行                │                          │
```

关键点：

1. 只有用户的显式动作才能发起 claim；自动恢复不能抢占已有 owner。
2. claim 成功后，旧 owner 立即失去写入权；旧 owner 的 `cancel()` 是次级保障，不是唯一保障。
3. 旧 owner 可能正好有一个动作已经发往业务后端。框架不能假装它没发生：
   新 owner 必须先观察页面 / 业务状态，再决定下一步；不得自动重放该动作。
4. 旧 owner 的待确认审批、人工接力、复合流程中间态全部作废。新 owner 需要重新观察，必要时重新确认。
5. 新 owner 不使用旧 DOM 引用、旧动作 id 或旧滚动位置。页面可能已经变化，所有可操作目标必须重新解析。

### 7.3 旧 owner 的停止点

旧 owner 至少在以下边界检查租约：

- 每次 `send()` 真正开始循环之前；
- 每个模型回合准备发起工具调用之前；
- 每个复合动作的步骤之间；
- 每次人工接力完成或确认返回时。

检查失败立即：

- 调用 `cancel()`，中止正在飞的模型请求；
- 拒绝或取消当前审批与 handoff；
- 停止写入检查点；
- 将 UI 切到只读状态并提示「任务已在另一个上下文接管」。

这是一个安全点语义，不是硬实时中断：已经发出的后端请求不能撤回，但不能再发新的副作用。

## 8. 恢复与不恢复

| 恢复 | 不恢复 |
| --- | --- |
| 目标 `goal` | DOM 与页面快照正文 |
| 近期消息与摘要 | registry / 动作绑定 / 元素引用 |
| 事件流（有界） | 待确认审批、审批 token |
| 页面身份 `page` / `startPage` | 人工接力的临时输入与进度 |
| `sessionId` / `revision` | 敏感真值、Cookie / JWT |
| 任务状态与状态机所需元数据 | 滚动位置、焦点、动画与浮层状态 |
| 租约元数据作为诊断快照 | 复合流程「第 N 步」的硬续跑保证 |

### 8.1 页面重新观察

恢复页面身份只是提示，不是授权跳转。新 owner 应按以下顺序处理：

1. 读取当前页面的新快照；
2. 如果路由 / 业务对象与 `page` 不一致，先向用户说明，或使用页面自己声明的导航能力；
3. 重新构建动作清单，不信任旧动作引用；
4. 如果关键动作已经消失，模型应重新探索或询问用户，不得猜测另一个同名按钮。

`startPage` 与 `returnOnDone` 仍可复用，但返回动作属于当前 owner 的页面行为，不能跨标签页强制另一个标签页导航。

### 8.2 复合流程与副作用

复合流程的中间步骤不是可恢复事务。接管发生时：

- 已完成的步骤不回滚；
- 未完成的步骤不自动续跑；
- 旧步骤的动作引用全部失效；
- 新 owner 看到的是结果与当前页面，而不是旧流程的闭包。

## 9. 本地跨标签页实现

`scope: "browser"` 的参考实现只处理同 origin、同一浏览器的标签页：

```text
localStorage                 小型检查点信封（有界、脱敏）
BroadcastChannel             变更通知（sessionId / revision / owner / lease）
Web Locks                    获取与保持执行所有权
storage event                BroadcastChannel 不可用时的通知兜底
```

规则：

- 存储 key 带版本与命名空间，例如 `pling:continuity:v2:<sessionId>`；不得复用 v1 的 `pling:continuity`。
- `list()` 只枚举带命名空间前缀的任务，不扫全站 localStorage。
- BroadcastChannel 只发元数据，不重复发送完整消息历史；follower 需要时再从存储读取。
- localStorage 不适合大历史；超过预算时只保留有界检查点，未来可换 IndexedDB，但不改变信封语义。
- 原子 claim 优先使用 `navigator.locks.request(..., { ifAvailable: true })` 并保持持有。
  如果 Web Locks 不可用，`browser` scope 不能承诺双标签页的严格单写；应退化为只读跟随 / fork，
  或要求宿主注入自己的 authority。**不要用「先读后写 localStorage」假装原子锁。**
- 存储不可用、配额耗尽、写入失败：任务不能宣称可跨标签页续接；如果租约仍有效，可以继续本地执行，
  但 UI 必须明确提示「本任务已不可恢复 / 不可转移」，而不是静默成功。

### 9.1 通知事件

建议只定义四类变更通知：

```text
checkpoint   检查点 revision 变化
lease        租约被 claim / renew / release / revoke
status       任务变为 suspended / done
cleared      任务被用户清除
```

通知只是加速 UI 与停止，不参与授权判断。任何通知丢失都必须由下一次读取或写入校验兜底。

### 9.2 生命周期

- 创建 `send()` 时，如果没有任务则生成新的 `sessionId`，并由当前上下文 claim 租约；
- 页面正常卸载时 best-effort `release()`；崩溃时依赖租约 TTL；
- `reset()` 由当前 owner 执行，清除检查点并广播 `cleared`；
- 任务 `done` 时释放租约，但保留有界检查点直到 TTL；done 任务不可接管，继续对话应开新任务；
- 同一标签页内 `scope: "tab"` 继续使用 sessionStorage，不参与跨标签页发现。

## 10. 跨设备协议边界

跨设备的最小切片在以下条件下实现（案例 069；生产存储参考见案例 070）：

- 任务检查点存储与租约裁决在宿主后端；
- 所有 claim / renew / compareAndSwap 使用服务端时间与原子事务；
- 认证、用户绑定、租户隔离、TTL、撤销与审计由宿主实现；
- 浏览器只持有任务摘要与当前检查点，不持有任意范围的页面能力。

参考 HTTP 形态（不是 Surface 协议）：

```text
GET  /pling/continuity/tasks
POST /pling/continuity/tasks
GET  /pling/continuity/tasks/:sessionId
DELETE /pling/continuity/tasks/:sessionId
POST /pling/continuity/tasks/:sessionId/claim
POST /pling/continuity/tasks/:sessionId/renew
POST /pling/continuity/tasks/:sessionId/release
PUT  /pling/continuity/tasks/:sessionId          body: expectedRevision + owner + lease + next
GET  /pling/continuity/events                    SSE：失权 / 状态变化（只含元数据）
GET  /pling/continuity/session                   当前认证用户（诊断）
```

约束：

- 通信只传输脱敏后的检查点和租约元数据，不传输 DOM、页面截图、Cookie、JWT 或敏感真值；
- `ownerId` / `leaseId` 不能替代登录态；`userId` 只能来自服务端已验证的会话，绝不从请求体读取；
- 失权通知是优化，每次动作前仍要向服务端校验或续租；
- 网络分区、服务端无法确认、SSE 断开都不能当作「仍然拥有租约」；
- 跨设备不自动同步待审批、人工接力、敏感真值和页面动作执行权。

`@plingjs/continuity-http` 的浏览器侧 `createHttpContinuityAuthority()` 只实现 `ContinuityAuthority` 契约：
`fetch` 失败统一映射 `STORE_UNAVAILABLE`，401 映射 `UNAUTHORIZED`，其他后端错误码原样保留。
SSE 用 `event: continuity` 只发元数据；通知解析失败不会影响下一次 HTTP 校验。

`@plingjs/continuity-http` 主入口只含浏览器 authority、Web `Request → Response` handler 与
`ContinuityBackend` / `ContinuityIdentity` port；不含数据库、Redis、SSO 或 UI。`backend` 方法可为同步或异步，
handler 统一 `await`，生产实现可以把 revision 校验、owner 校验与 lease 写入放在同一个事务。
`createMemoryContinuityBackend()` 只从 `@plingjs/continuity-http/testing` 导出，用于案例、适配器测试与
本地演示；它不是生产存储。

### 10.1 跨设备不是「远端执行页面动作」

远端只保存任务检查点与租约，不代替目标设备执行点击、填写或滚动。目标设备必须自己：

1. 观察当前页面；
2. 重建动作与 registry；
3. 在本地确认闸门下执行动作；
4. 把结果写回检查点。

这样，跨设备不会变成绕过浏览器安全边界的远程 DOM 控制通道。

### 10.2 生产存储参考与一致性套件

`cases/070-node-continuity-postgres` 用真实 Postgres SQL 验证 `ContinuityBackend`：

- `claim / renew / release / compareAndSwap / remove` 在同一事务内 `SELECT ... FOR UPDATE`；
- `create` 用 upsert + 过期条件解决并发同名创建；
- 两个 backend 实例共用同一 Postgres 时，数据、owner 与 revision 均以数据库为准；
- `onChange` 在提交后尽力通知，只包含租约 / revision 元数据，不含 summary 或消息正文；
- stale CAS、租约过期、非 owner remove 全部 fail-closed。

`@plingjs/continuity-http/testing` 导出 `runContinuityBackendConformance()` 与
`assertContinuityBackendConformance()`。任何存储适配器上线前至少要通过：用户隔离、重复 create、
无 preempt 不得抢占、接管后旧 owner 失效、stale CAS、renew、release / 重认领、remove 权限与租约过期。
这组测试只验证后端事实来源，不强制 `subscribe`——通知是加速器，不是授权依据。

生产适配器仍留在案例，不作为框架依赖：企业可以选择 Postgres、MySQL、D1 或已有任务系统。
设备配对、跨设备审批 / handoff、SSO 与自动抢占不在这个切片内。

## 11. 用户界面语义

UI 适配器只需要暴露最少状态，不把 authority 细节漏给业务：

```ts
type ContinuityRole = "owner" | "follower" | "unowned";

interface ContinuityView {
  role: ContinuityRole;
  sessionId?: string;
  goal?: string;
  status: "active" | "suspended" | "done";
  ownerHint?: string; // 只用于人话提示，不是身份
  canFollow: boolean;
  canTakeover: boolean;
  canFork: boolean;
}
```

建议文案：

- follower：「这个任务正在另一个标签页执行。你可以只读跟随，或接管到这里。」
- takeover 成功：「已接管任务；原标签页已停止，正在重新读取页面状态。」
- lease lost：「任务已被另一个上下文接管，本页已停止执行。」
- done：「任务已完成，检查点保留至过期；继续对话会创建新任务。」

交互约束：

- follower 不显示可执行高亮 / 动作按钮，不弹审批，不弹 handoff；
- 切到 follower 不应触发布局大幅变化，也不应自动执行；
- 用户点击接管前，如果当前任务有未完成审批或人工接力，UI 要明确说明这些临时状态会作废；
- 没有任务时，不显示「跟随」，只提供开始新任务；
- 任何状态下，敏感值都不因为「在另一个设备上」而变成可见。

## 12. 冲突与失败矩阵

| 情况 | 处理 |
| --- | --- |
| `revision` 不一致 | `REVISION_CONFLICT`；停止当前写入，重新读取，不覆盖对方 |
| 租约已过期 | 旧 owner 立即停止；新上下文仍需用户手动恢复 / 接管 |
| owner 不匹配 | 写入和执行都失败；UI 切只读 |
| 两个标签页同时接管 | authority 原子裁决，只有一个成功；失败方保持 follower |
| 旧标签页崩溃 | 租约 TTL 到期后可 claim；到期前不自动抢占 |
| 旧标签页在后台被节流 | 动作前校验租约；无法证明有效就停止，宁可失败不双写 |
| 跨设备网络分区 | 不允许继续产生新的副作用；恢复连接后重新 claim |
| 存储 / authority 不可用 | 共享续接不可用；不得声称已保存或已取得所有权 |
| 检查点损坏 / 版本未知 | 不恢复、不自动执行；提示用户 fork 或重开 |
| 页面路由已变化 | 页面身份只作为线索；重新观察或使用声明的导航能力 |
| 动作 / 元素已不存在 | 重新探索或询问用户，不猜测兜底 |
| 动作已发出但结果未知 | 标记结果未知，重新观察；禁止自动重放 |
| 用户清除任务 | 只有当前 owner 可清；广播 `cleared`；旧 follower 立即失效 |

### 12.1 幂等与可逆性

租约只能防止 Pling 自己的两个上下文重复发起动作，不能替业务后端保证幂等。
高风险动作仍应在业务接口上使用幂等键、审批与数据库约束；跨上下文接管不能把「可能已经执行」
变成「肯定没执行」。

## 13. 公共 API 草图

目标是让主路径仍然只有一种心智模型：**continuity 打开后，任务可以被另一个上下文接上。**

```ts
// 现有 MPA 行为不变
createPling({
  agent: { continuity: "tab" },
});

// 同浏览器跨标签页：默认只读跟随 + 手动接管
createPling({
  agent: {
    continuity: {
      scope: "browser",
      resume: "ask",
      takeover: "manual",
    },
  },
});

// 跨设备：检查点与租约由宿主提供，框架不内置数据库 / SSO
createPling({
  agent: {
    continuity: {
      scope: "remote",
      authority: createRemoteContinuityAuthority({ endpoint }),
      takeover: "manual",
    },
  },
});
```

内部建议：

```text
packages/agent/src/continuity/
  envelope.ts       v1 ↔ v2、校验、截断、脱敏
  controller.ts     状态机、owner/follower 行为、租约失去处理
  authority.ts      port 与错误类型
  browser.ts        localStorage + BroadcastChannel + Web Locks 参考适配器
  memory.ts         确定性测试适配器
```

包边界：

- `@plingjs/agent` 拥有信封、状态机与 authority port；不依赖 Vue / React / 浏览器全局。
- Vue / React / Vanilla 只把 `ContinuityView` 渲染成入口与提示，不复制租约判断。
- `@plingjs/surface` 与 `@plingjs/delegation` 不感知任务租约，除非未来引入一个明确的外部任务控制协议。
- `@plingjs/server` 不保存页面任务；跨设备 authority 是宿主后端适配器，不是核心包的默认实现。

## 14. 分阶段落地

### P0 · 设计冻结

- 本文成为跨上下文任务的边界基线；
- 不改运行时，不新增 API 实现。

### P0 · 最小跨标签页切片（已完成，`cases/067-cross-tab-continuity`）

- 发现同一 origin 下的未完成任务；
- 只读跟随；
- 用户手动接管；
- 旧 owner 收到 `lease_lost` 后停止；
- 新 owner 重新观察页面并恢复一段最小任务；
- revision / lease 冲突测试；
- 旧 DOM / 旧动作引用不复用的测试。

### P0 · 跨标签页 fork（已完成，`cases/068-cross-tab-fork`）

- `fork(sourceSessionId, { goal? })` 分配新任务 id 与新租约；
- follower 直接输入新目标时自动 fork；
- 源任务 owner / revision / lease / 历史不被改写；
- 原生浮窗任务区提供「分叉」入口；
- 测试覆盖自动 fork、显式 fork、源 owner 继续执行。

### P0 · 最小跨设备切片（已完成，`@plingjs/continuity-http` + `cases/069-cross-device-continuity`）

- `scope: "remote"` 复用共享任务状态机，缺少 authority 时构造失败；
- 浏览器 HTTP authority 覆盖 create / claim / renew / release / CAS / remove；
- Web handler 从认证会话取 `userId`，服务端时间裁决租约，SSE 只发元数据；
- 网络 / 401 / 失权 fail-closed；
- 内存后端与 Postgres 事务语义一致，并只在 `@plingjs/continuity-http/testing` 导出；生产持久化与 SSO 由宿主替换。

### P1 · 文档与发布（已完成）

- `content/tutorial/C-13-task-continuity-across-pages-and-tabs.*` 已覆盖跨页、跨标签页与跨设备边界；
- `content/tutorial/REF-12-continuity-and-projection.*` 已记录 `ContinuityView`、authority 与投影参数；
- `docs/GUIDE.md` 已补迁移说明与「恢复 / 不恢复」边界；
- 后续内容随 M5 发布节奏维护，不再是当前框架可用性的阻塞项。

### P2 · 跨设备检查点（最小切片 + Postgres 参考已完成；产品化待做）

- 服务端 authority 参考实现（已完成内存版与 Postgres 事务版 + 一致性套件）；
- 设备配对 / 扫码转移；
- 服务端 TTL、撤销、审计与失权事件；
- 不把跨设备审批、handoff、敏感真值纳入首批。

### 明确暂不做

- 自动抢占；
- 跨设备同步审批 / 人工接力；
- 跨设备同步 DOM、截图、滚动位置或敏感真值；
- 由服务端代替目标设备执行页面动作；
- 把一个已完成任务直接续写成另一个业务任务。

## 15. 验收标准

### 15.1 跨标签页最小切片

1. A 标签页执行任务，B 标签页打开后只能只读跟随，不自动执行。
2. B 手动接管后，A 在下一个安全点停止；A 不能再写检查点或发起新副作用。
3. A 的审批 / handoff 被取消，B 不继承这些临时状态。
4. B 恢复相同目标、历史、事件、页面身份与 revision，但不复用 A 的 DOM / 动作引用。
5. 两个标签页同时接管时只有一个成功；失败方保持 follower。
6. A 崩溃后，TTL 到期前 B 不能抢；到期后可手动接管。
7. 旧 version / 损坏信封 / 存储不可用时 fail-closed，不自动执行。
8. [x] fork 产生新的 `sessionId`，不改变 A 的任务与租约。

### 15.2 跨设备切片

1. authority 使用服务端时间与原子事务；客户端无法伪造有效租约。
2. 网络分区或 SSE 断开时不能继续发起新动作。
3. 远端只保存脱敏检查点，不保存 DOM 与敏感真值。
4. 失权事件到达后旧设备立即停止，并在下一次动作边界再次校验。
5. 所有失败原因可分类、可审计，不把失权伪装成成功。

## 16. 最后一条

跨上下文的能力越强，越要克制「替用户做决定」的冲动。
**跟随是默认，接管要用户说，fork 是另一条任务。** 这条规则应优先于任何自动化优化。
