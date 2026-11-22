---
id: SITE-03
title: "在线案例"
description: "可运行的 Pling 案例：真实模型、页面源码，以及与人工控件共用的业务路径。"
status: draft
release: 0.1
prereq: ""
locale: zh
---

# 在线案例

这些是可运行的页面，不是录屏。每个示例都保留自己的组件、状态与业务处理函数；Pling 只增加一小块能力面，并把页面接到真实模型。

建议先打开在线案例，再阅读接入说明和源码。接入说明会直接对应到具体代码行：在哪创建运行时、在哪声明动作、在哪暴露记录、在哪加入确认闸门。

公开示例的模型请求都经过服务端网关。浏览器只拿到同源地址和模型名，供应商凭据留在服务端。

教程中的每一章也有对应的完整页面。需要先看运行结果、再读代码时，可以打开<a href="https://demo.plingjs.com/demos/tutorials/" target="_blank" rel="noopener noreferrer">全部章节示例</a>；每个教程页顶部同样提供该章的在线预览与本地命令。

## 经典案例与对照示例

前六个案例分别覆盖最小接入、业务工作台、Vue 3 单页内跨路由操作、整页导航后的任务连续性、向页面之外的 Agent 开放能力，以及用引导任务完成一次创建流程。第七个案例是同一条课程流程的纯指令对照；第八个案例模拟更完整的商家后台，展示学员、课程、老师、会员卡与排课流程中的可见结果。

<DemoGallery />

## 引导任务示例

这个示例从业务结果开始，而不是先给一个空白提示词。页面只收集任务无法推断的少数选择，让重名结果保持可区分，并逐步报告执行状态。

<DemoGallery group="tasks" />

## 个人记忆与自定义 Skill

四个案例使用同一套客服工单流程，分别对应 Vue 3、React 16.3、原生 JS 和 Vue 2.7。用户在助手面板里维护本机偏好；这些内容会影响模型上下文，但不会增加页面动作或权限。

<DemoGallery group="preferences" />

## React 16.3 兼容性示例

这个独立示例真实运行在 `react@16.3.0` 上，使用 Hooks 出现之前的
`@plingjs/react/legacy` 入口。它用可运行的 Todo、完整源码和同一套模型助手，
验证旧版本 React 的接入路径。

<DemoGallery group="compatibility" />

## 十四项可运行方案

每项方案都有独立页面、源码目录、本地命令与失败路径。模型网关和本地 access service 由同一条命令启动。

```bash
pnpm dev:examples
```

<DemoGallery group="recipes" />

## 如何阅读示例

1. **打开在线案例。** 先用人工界面完成一次操作，再让助手完成同一件事。
2. **切换到接入说明。** 按顺序看配置、运行时、动作声明和助手入口。
3. **查看源码。** 高亮行分别标出导入、运行时初始化、动作声明和助手入口。

每个案例都有独立说明页、在线案例、完整源码与逐行走查。案例05把同一组 Todo 能力接到公网 Surface Gateway，页面会生成短时访问 token，并给出可直接复制的 Codex 命令；源码另保留本地回环桥供开发调试。

准备修改自己的应用时，继续进入 [Vue 快速上手](/zh/vue/quick-start-add-pling-to-a-vue-app)或 [React 快速上手](/zh/react/quick-start-add-pling-to-a-react-app)。
