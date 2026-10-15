# 001 · M1：core + Vue 适配器

> 目标：用 **Vue** 打通最小闭环——「提问 → LLM tool-calling → 真实 DOM 变化 → 重新快照」。
> 这是 pageelf 的第一个可运行切片，**用来验证 core / adapter 的缝是否站得住**。

## 为什么先做 Vue、且「三个独立」

每个框架一个自包含案例，互不混；`core/` 在案例内隔离。
框架无关内核（registry / 原语 / 权限 / 循环）不含任何框架代码，将来再决定抽成共享包还是各自保留。
详见 `docs/ARCHITECTURE.md` 与仓库根 `AGENTS.md`。

## 目录

```
src/core/              框架无关内核：types / registry / primitives / policy / runtime
src/adapters/vue.ts    Vue 适配器：useAgentAction / useAgentState → core 接口
src/adapters/dom.ts    框架无关的 DOM 原语执行（click / type / select / scroll / navigate）
demo/                  Vue 演示页：几个原语 + 问答入口
test/                  离线测试（假 LLM 跑通 tool-calling 循环，不联网）
```

## core / adapter 的缝（本案例要验证的核心命题）

core 只认识 `src/core/types.ts` 里的几个接口：

- `Binding`：元素 + 描述符 + `isAvailable()` + `run()`
- `StateExposure`：响应式状态暴露（读）
- `Adapter`：`bind / expose / onInvalidate`

React/Vue 适配器的职责，就是各自把 挂载/卸载、响应式、元素 ref 翻译成这套接口。
**core 里不允许出现任何 React/Vue 概念**——这是能不能"一份内核，三种框架"的关键。

## 进度

- [x] 环境：pnpm workspace + 案例骨架
- [x] core：types / registry / primitives / policy / runtime（框架无关）
- [x] Vue 适配器（`useAgentAction` / `useAgentState`）
- [x] 离线测试（假 LLM 跑通 tool-calling 循环，12 个用例，不联网）
- [ ] demo 页 + 页面内问答入口

## 已跑通的闭环

执行流水线（§6）：查找 → 解析 → 权限（fail-closed）→ 校验 → 可用性 → 执行 → 观察。
tool-calling 循环：模型发起动作 → 执行 → 结构化回填 → 直到最终回答；含死循环 / 错误预算保护。

```
pnpm -r test        # 12 个离线用例
pnpm -r typecheck
```

## 本次验证到的结论

- core 里**没有一行 Vue 代码**，Vue 只在适配器里出现 —— 「一份内核、多框架」的缝成立。
- 未声明 = 不可见（`ACTION_NOT_FOUND`）；不可用元素自动移出快照（不兜底）。
- `danger` 动作强制确认且不提供「始终允许」；无确认通道一律拒绝。
