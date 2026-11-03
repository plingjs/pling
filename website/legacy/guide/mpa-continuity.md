# 多页应用连续性：整页跳转后接着做

SPA 的路由切换不会销毁 document，agent 的会话、历史和注册表一直在内存里。传统多页应用（MPA）
不是：用户点一个链接，浏览器就卸载整个页面，下一次请求是一个全新的 document。

`continuity` 让同标签页、同 origin 的整页跳转**接上同一个任务**。它保存的是任务检查点，
不是页面副本。

## 它解决什么

没有连续性时，一个跨页任务只能这样开始：

```text
用户：打开 ACME 的详情页，把回访备注写成「客户确认周五回电」并保存
agent：点击「查看详情」
──── 整页跳转，内存清零 ────
用户：……然后呢？（需要重新说一遍）
```

开启自动续跑与返回后：

```text
──── 整页跳转 ────
agent：观察详情页 → 填写备注 → 保存
agent：任务完成
────  500ms 后 ────
自动回到任务开始页（客户列表）
```

如果希望先问用户，保留默认的 `resume: "ask"`；用户点「继续上次任务」后同样可以在完成时返回。

## 最小接入

所有页面共用同一份 agent 配置：

```ts
import { createPling } from "@plingjs/vanilla";

const pling = createPling({
  agent: {
    continuity: {
      resume: "auto",       // 新页面自动继续
      returnOnDone: true,   // 恢复中的任务完成后回到开始页
    },
    config: { limits: { maxTurns: 100 } }, // demo；生产默认 10
  },
});

pling.registry.setPage({ path: location.pathname, title: document.title });
pling.dock({ title: "页面助手" });
```

每个 document 仍然要重新声明自己的动作、记录和区域。连续性不会跨页恢复 DOM 或注册表。

三条生效条件：

1. 同一个标签页；
2. 同一个 origin；
3. 使用同一个存储 key（默认 `pling:continuity`）。

同一个标签页只应有一个启用了 `continuity` 的会话来写这个 key。多个入口（例如混合框架页面里
挂了两个 dock）会互相覆盖检查点；这时只给一个入口开连续性，其余入口用普通会话。

## 恢复什么，不恢复什么

| 内容 | 恢复 | 说明 |
| --- | --- | --- |
| 任务目标 `goal` | ✅ | 首次 `send()` 的输入 |
| 最近对话与事件 | ✅ | 默认 20 条消息 / 60 条事件，超长截断 |
| 已压缩历史摘要 | ✅ | 继续沿用 |
| 页面身份 | ✅ | 只读，用于告诉模型「上一页在哪」 |
| 任务开始页 `startPage` | ✅ | 首次 `send()` 时记录；`returnOnDone` 用它返回 |
| 当前页动作 / DOM / 元素引用 | ❌ | 新 document 自己重新声明 |
| 待确认审批 / 人工接力 | ❌ | 换页后必须重新发起、重新确认 |
| 敏感真值 | ❌ | 落盘前换回代号 |
| 恢复后自动发起任务 | 可配 | 默认 `ask`；`auto` 会发一条受控「继续」消息，但危险动作仍需确认 |

系统提示永远是**新页面**的快照。恢复后的第一轮请求是「新页面上下文 + 旧对话历史」，模型不会拿着
上一页的动作清单去点新页面。

## 页面跳转截断的动作

如果页面在 tool call 执行期间卸载，历史里会留下 `assistant(toolCalls)` 但缺少 `role=tool`。
直接恢复会让下一次模型请求因配对断裂被服务端拒绝。Pling 会补一条事实说明：

```text
(The page navigated or unmounted while the action was running, so the result of this step is unknown.
 Inspect the current page first and do not assume the action succeeded.)
```

这不是错误恢复的妥协，而是安全边界：宁可让模型重新观察，也不伪造成功。

## 恢复策略

恢复入口由 `resume` 控制，默认是 `"ask"`：

| 值 | 行为 | 适合 |
| --- | --- | --- |
| `"ask"`（默认） | 显示「继续上次任务」，用户点了才发消息 | 大多数业务；用户知道任务何时继续 |
| `"auto"` | 恢复后自动发一条受控的「继续」消息 | 流程明确、希望跨页无人值守推进的任务 |
| `"off"` | 只恢复上下文，不显示入口、不自动发消息 | 自定义 UI 自己接管恢复入口 |

```ts
continuity: {
  resume: "auto",
  returnOnDone: true,
}
```

`auto` 发送的仍然是一条普通用户消息，不是绕过循环直接执行动作：

```text
Continue the previous task. Inspect the current page before deciding the next step;
if the previous page's action result is unknown, do not assume it succeeded.
```

因此模型仍要重新看新页面、重新选择动作；危险动作也仍会进入确认闸门。自动续跑在一个会话入口里
只会消费一次（`runtime.continuity.claimAutoResume()`），不会因为界面重渲染重复发送。

内置浮窗在 `ask` / `auto` 恢复时都会：

- 启动器文案变成「继续上次任务」（`off` 不变）；
- 对话顶部显示上次目标；
- 若上次停在动作执行中，额外提示「结果未知」。

`ask` 提供「继续上次任务 / 忽略」；`auto` 在自动发送前收起恢复卡片，避免用户再点一次；「忽略」
清空检查点。自定义 UI 应在真正发消息前调用 `claimAutoResume()`，不要自己判断后无条件发送。

## 完成后返回任务开始页

`returnOnDone` 与 `resume` 分开配置：你可以让用户手动点「继续」，也可以在完成后自动返回。
它默认关闭。

```ts
continuity: {
  resume: "auto",
  returnOnDone: true,                    // 回到首次 send() 时的页面
}

continuity: {
  returnOnDone: "./index.html?done=1",   // 显式同源地址
}

continuity: {
  returnOnDone: { to: "/orders", delayMs: 800 },
}
```

| 值 | 行为 |
| --- | --- |
| `false` / 不传（默认） | 不自动返回 |
| `true` | 回到任务开始页（`startPage`） |
| `string` | 回到这个同源地址 |
| `{ to?, delayMs? }` | 显式地址 / 延迟；`delayMs` 默认 500，限制在 0–5000ms |

只有同时满足下面几条才会返回：

1. 当前任务是**从检查点恢复的 active 任务**，不是在当前页新起的任务；
2. 循环产生了 `final`，也就是这一轮任务已经收口；
3. 地址与当前 document 同源；
4. 这次 document 里还没有返回过。

失败、用户取消、达到最大轮数但没产生 `final` 时都不会返回。恢复页上新起一个任务，也不会因为
它完成而把页面重新加载。返回只消费一次，所以界面重渲染不会反复跳转。

默认导航是 `window.location.replace(href)`，避免「列表 → 详情 → 列表」在浏览器历史里形成回退环。
如果地址就是当前开始页，`returnOnDone: true` 不会 reload；显式 `to` 则按开发者配置执行。

自动化测试 / 自定义宿主可以注入导航实现：原生 `pling.dock({ navigate })`、Vue
`<AgentDock :navigate>`、React `<AgentDock navigate>`。普通业务不需要传。

## 安全边界

### 审批不恢复

审批绑定的是「这次动作」和当时的页面上下文。换页后重放旧审批，等于让用户在没看清新页面的情况下
批准一个旧动作。恢复后需要审批时，模型必须重新发起。

### 敏感值不落盘

保存前会调用 `registry.redactText()`，把本页已登记的敏感真值换回 `&#123;&#123;p:...&#125;&#125;` 代号。检查点里
不会出现手机号、证件号等真值。

跨 document 时，旧代号无法在新页面的 vault 里解析成真值；如果模型把它塞进动作参数，执行器会按
「未知 token」fail-closed。这是刻意的：宁可拒绝，也不把真值写进 `sessionStorage`。

### 存储不可用

隐私模式或配额满时，写入失败会静默退化：这一页不续接，业务照常运行。

## 业务数据与任务检查点是两回事

连续性只接 agent 的任务。业务自己的数据（列表、草稿、详情）要按原有方式跨页保存，例如 query、
服务端渲染或 `sessionStorage`。案例 062 用：

```text
sessionStorage["case062:customers"]  ← 业务数据
sessionStorage["pling:continuity"]   ← agent 检查点
```

两者互不依赖：清掉 agent 检查点不会丢业务数据，反之亦然。

## 自定义存储

默认实现是同步的 `sessionStorage`。企业可以换成自己的加密缓存：

```ts
continuity: {
  store: {
    load: () => cache.get(),
    save: (snapshot) => cache.set(snapshot),
    clear: () => cache.delete(),
  },
}
```

框架不引入后端，也不替你决定数据保留策略。

## 已知限制

- 只覆盖同标签页、同 origin；跨标签页共享任务需要上层自己实现。
- 检查点有界，完整审计仍需业务日志。
- `auto` 续跑仍受确认闸门、动作可用性和最大轮数约束；它不是无人审查地执行写操作。
- `returnOnDone` 只表示循环产生了 `final`，不等同于业务一定成功；关键结果仍应由业务校验。
- 自动返回只允许同源；跨源、`javascript:` 和空地址会被拒绝。
- 旧敏感代号不可跨 document 执行。
- 浏览器 bfcache 恢复页面时可能再触发一次恢复；它与业务数据的一致性由应用保证。

完整可运行案例：`cases/062-mpa-continuity`。API 见[多页连续性参考](/reference/mpa-continuity)。
