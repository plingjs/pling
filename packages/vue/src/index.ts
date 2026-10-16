/**
 * @pageelf/vue —— pageelf 的 Vue 适配器。
 *
 * 职责：把 Vue 的「挂载 / 卸载 / 响应式 / 元素 ref」翻译成 `@pageelf/core` 的
 * `Binding` / `StateExposure`。core 完全不认识 Vue。
 *
 * 对外主入口：
 *   createPageelf(options)  → 应用级实例（registry + scopes + plugin）
 *   usePageelf()            → 组件内取用
 *   v-tool / v-scope        → 元素级 / 容器级声明
 *   useAgentState()         → 状态暴露（只读视图，随组件生命周期注销）
 *   <AgentPanel>            → 通用调试面板（把快照渲染成人能看的东西）
 *   <AgentChat>             → 问答入口（渲染会话事件流 + 确认闸门，纯展示）
 *
 * `./adapter` 是 001 时代的遗留模块，现在只是主路径之上的兼容薄壳（同一个注入 key）。
 */
export * from "./dom";
export * from "./scope";
export * from "./target";
export * from "./directive";
export * from "./record";
export * from "./state";
// 遗留模块（001）：兼容薄壳，刻意用具名导出而非 `export *`，避免旧 API 混进主路径的补全列表。
export { createPageelfVue, type PageelfVue } from "./adapter";
export * from "./panel";
export { default as AgentPanel } from "./components/AgentPanel.vue";
export { default as AgentChat } from "./components/AgentChat.vue";
export { default as AgentDock } from "./components/AgentDock.vue";
