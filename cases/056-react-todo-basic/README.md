# 056 · React Todo 基础接入

第一个 React 适配器案例。业务是普通 React + 本地 `useState` 的 Todo，不引入状态库；
右侧动作检查器直接通过 `@plingjs/core` 的 executor 调用已注册动作，
右下角 `<AgentDock>` 用真模型做连续操作。

## 跑起来

```bash
pnpm install
pnpm --filter @plingjs/case-056-react-todo-basic dev
```

打开 `/demo/`。先点右侧 `composer_text` 的「执行」，填 `{"text":"写周报"}`；再执行 `composer_submit`，左侧列表会多出一条。也可以直接执行 `remove@t2`，效果与点该行删除按钮相同。右侧「只读状态视图」可直接展开，核对模型看到的 `todo` 数据。

再点右下角「问助手」，说「添加一条「写周报」，然后把第二条标记完成」；
「最近操作」页签会逐条显示模型调用的动作、参数与结果。

模型配置在 `.env.local`（格式见 `.env.example`），dev server 会把 `/llm/v1` 代理到
`VITE_AGENT_PROXY_TARGET`，密钥不进浏览器请求的目标域名。

## 这个案例证明了什么

- 业务函数没有因为接入 Pling 而重写；组件只多了一个 `usePlingTool` 和元素 ref。
- React 受控输入能通过共享 `type` 原语更新，`onChange` 真的收到值。
- 未声明元素不兜底；disabled 元素不会进入动作清单。
- `usePlingRecord` 让模型读得到每行字段；`usePlingScope` 把「新增 / 列表 / 统计」的区域语义送进上下文。
- `usePlingState` 把总数、未完成数和每一条内容作为只读视图交给模型；写入仍走动作。问「哪条还没完成」不需要靠猜。
- 列表固定高度可滚动：`usePlingScope` 自动判定区域活跃、裁剪屏外动作，并生成 `pling_reveal_todos` / `pling_scroll_todos`；被弹窗盖住时会给出原因。
- 执行动作时真实目标上会出现光圈；`handoff` 期间保持 waiting，`presence: false` 可一键关闭。
- `<AgentDock>` 复用 `@plingjs/agent` 的会话循环与最近操作，React 侧没有第二套 agent。
- 同一套动作描述、参数 schema、确认策略和错误码在 React / Vue 上通过一致性测试。

## 命令

```bash
pnpm --filter @plingjs/case-056-react-todo-basic test
pnpm --filter @plingjs/case-056-react-todo-basic typecheck
pnpm --filter @plingjs/case-056-react-todo-basic build
```
