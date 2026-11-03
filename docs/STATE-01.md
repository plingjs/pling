# STATE-01 · 状态暴露（页面此刻是什么样）

## 0. 一句话

动作回答「能点什么」，状态回答「现在是什么样」。这一层把后者交出去：**只读视图、有界序列化、每轮重建**。

## 1. 为什么非做不可（两个实测故障）

1. **筛过之后继续往「更小」找**（009 复现，3 次挂 1 次）：
   先点「只看待审批」（`status=pending`），再找 SO-1003（它是「已驳回」）→ 搜索叠加筛选 → 列表 0 行
   → 那一行的动作根本没注册 → `ACTION_NOT_FOUND`。
   根因不是框架没兜底（没元素就不该有动作），而是**模型看不到筛选/搜索的当前值**，
   不知道列表已经被缩小了。
2. **无谓的重置**：让 agent「确保列表是未筛选状态」，它只能无脑重置一遍——
   白花动作、白弹确认，还可能把用户刚筛好的条件清掉。

## 2. 设计：三条约束

| 约束 | 落地 |
| --- | --- |
| **只读** | 状态只有 `read()`，没有写入口。写回必须走 `v-tool` 声明成动作 —— 那样才有权限与确认闸门 |
| **只给视图，不倒数据** | 开发者自己挑「对 agent 有意义的那几个值」，取个好名字；没有「自动倒整个 store」的开关 |
| **有界 + 明说** | 深度 / 数组长度 / 字段数 / 字符串长度都有上限；裁掉的东西一定留「还有多少」的说明 |

三条都指向同一件事：**上下文是稀缺资源，模型不能靠「信息多」蒙对，只能靠「信息准」做对。**

### 2.1 为什么不做「自动暴露 store」

Pinia / Vuex 看起来可以一键倒出来，但：

- token 与信噪比：store 里绝大多数字段 agent 一辈子用不到，还可能是敏感数据；
- 契约稳定性：store 结构一改，模型的世界观跟着变，提示词与评测全部失效；
- 语义缺失：`{ items: [...] }` 不如 `{ items: 3, total: 99 }` 可读。

所以主路径始终是**显式视图**：`useAgentState(key, read, options)` 接受任意读取函数；
store 场景再加一层短写法 `useAgentStoreState(key, store, fields | selector, options)`。
后者只省掉闭包，不改变“白名单 + 只读 + 每轮重算”的契约。

### 2.2 有界序列化的阈值

`packages/core/src/state.ts`：深度 3 / 数组 5 / 字段 12 / 字符串 200，可用 `createRegistry({ stateLimits })` 调。
`<page_data>` 整段另有字符预算（`renderPageContext` 的 `maxStateChars`，默认 1200），
超了从后往前少放几组并列出组名。

成本参考：010 的整组状态序列化后 73 字符 ≈ 22 tokens，比「一个动作的 schema 描述」还便宜。
有界序列化的意义不是省这一组，而是防止某一组突然变成 42 行明细。

### 2.3 侵入性：可选、拉取式、在场就行

| 维度 | 事实 |
| --- | --- |
| 是否必须 | **不是**。不暴露就是 `state = {}`，动作与循环照常（008 / 009 就是这种状态） |
| 改数据层吗 | 不改。不要求把 ref 搬进 store、不要求改数据结构、不包 wrapper |
| 改模板吗 | 不改。不像 `v-tool` 要贴到元素上，状态声明是 `setup()` 里一次调用 |
| 推送还是拉取 | **拉取**（`read()` 每次快照重算）。业务不需要通知框架「我变了」，没有订阅、没有同步 |
| 唯一硬约束 | 必须在有 app context 的地方调用（组件 `setup()` 或 `app.runWithContext()`）——内部用 `inject` 找 registry |
| 位置 | store 场景可在 `main.ts` 一次性声明（业务组件 0 行改动）；局部状态在该组件声明 |
| 责任 | `read()` 无副作用、便宜；返回大数组会被截断 |

为什么不做「自动推断状态」：自动倒出来的东西 token 花在没人看的字段上、可能带出敏感数据、
store 结构一改模型世界观就失效。「该让 agent 知道哪几个值」必须由人拍板 —— 这是这一层
唯一无法自动化、也不该自动化的部分。

## 3. 实现落点

| 层 | 文件 | 职责 |
| --- | --- | --- |
| core | `state.ts` | `sanitizeState()`：有界、JSON 合法、抗循环引用 |
| core | `registry.ts` | `expose()` 进快照；读失败只影响那一组；`snapshot.stateViews` 带说明给人看 |
| vue | `state.ts` | `useAgentState()`：一行声明、按需取值、`onScopeDispose` 注销，并返回手动注销函数；`useAgentStoreState()`：Pinia / Vuex 的字段白名单 + selector 逃生口 |
| vue | `components/AgentPanel.vue` | 给开发者看「模型此刻还看到了什么」；没有暴露时提示怎么加 |
| agent | `prompt.ts` | `renderState()`：字符预算 + 「还有几组没显示」 |

顺带收敛了一处历史包袱：`packages/vue/src/adapter.ts`（001 时代）自带另一个注入 key，
和主路径的 `PLING_KEY` 不是同一个 symbol，两套插件不能混用。现在它是主路径之上的**兼容薄壳**，
共用同一个 key —— 状态暴露的入口只有一处实现。

## 4. 验收（案例 010）

- 业务改动：`src/components/OrderAdmin.vue` 加约 10 行 `useAgentState`，其余与 009/008 同源。
- 单测：`packages/core`（10 个用例：截断 / 循环引用 / 读失败 / key 冲突）、
  `packages/vue`（8 个：注册 / 响应式 / 卸载注销 / 裁断 / 缺插件报错 / 应用级零改动暴露）、
  `packages/agent`（4 个：进 `<page_data>` / 超预算少放几组 / 可整段关闭）。
- 升级路径（`packages/vue/test/app-level-exposure.test.ts`）：`app.runWithContext()` 里一次性暴露 store 视图，
  **业务组件零改动** —— 这是给旧项目准备的入口。
- store 适配（`packages/vue/test/state.test.ts` + `cases/039-vue-store-state`）：Pinia 字段直接读 store，
  Vuex 先读 `state` 再读 `getters`；字段数组拼错在接入期报错；selector 可改名 / 换算 / 嵌套；
  组件卸载或手动调用返回的 `off()` 都能注销。
- 端到端（`cases/010/test/state-exposure.test.ts`）：**直接翻喂给模型的 system 消息**——
  第一轮 `query:"" / shown:42`，搜索之后第二轮 `query:"SO-1007" / shown:1`。
- 浏览器实测：筛成待审批后读数变 `status:"pending" / shown:14`；问状态答对；
  「确保未筛选」在脏时发 3 个动作、干净时 **0 个动作**。

## 5. 未做 / 后续

1. **`description` 已进入模型上下文，但受同一字符预算约束**：`renderState()` 会为已显示的状态组附加说明，
   单条超长时截到 160 字符；预算不足时从后往前省略说明并明确写出剩余条数。它仍然只是数据说明，
   不是控制指令。
2. **状态变化不主动唤醒模型**：只影响下一轮快照。若要做「状态一变就提醒」，得先解决通知风暴。
3. **写入型状态的确认粒度**：`v-tool` 已经覆盖，但如果将来出现「状态即动作」（如 `select` 直接改 store），
   权限模型要重新对一遍。
4. ~~**Pinia / Vuex 一等公民适配器**~~ → **已补轻量适配**（039）：`useAgentStoreState()` 支持字段白名单与 selector；
   刻意不提供“整仓倒出”。自动读取 store schema / 自动生成说明仍不做。
5. **敏感字段**：`sanitizeState` 不管数据敏感性，只做形状与长度约束。要防泄漏得靠开发者不写进 `read()`，
   或者将来加一层 key 白名单 / 脱敏钩子。
