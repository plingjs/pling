# Pling · 页灵

[English](./README.md)

Pling（页灵）为已有 Web 应用接入 AI 助手。开发者声明希望助手使用的动作、记录和状态，
助手沿用应用现有控件与业务逻辑完成操作。校验、授权和最终结果仍由应用决定。

> 源码版本：`0.1.0`。请查看[版本与支持矩阵](content/tutorial/SITE-06-releases-support-matrix-and-upgrades.zh.md)，
> 了解支持环境、升级方法和 npm 发布状态。

## 立即体验

- [在线待办案例](https://plingjs.dev/zh/examples/quickstart)：新增待办、完成已有任务，线上案例使用站点的模型网关。
- [Vue 3 快速上手（3.5.2+）](https://plingjs.dev/zh/vue/quick-start-add-pling-to-a-vue-app)
- [React 快速上手](https://plingjs.dev/zh/react/quick-start-add-pling-to-a-react-app)
- [原生 JavaScript 与 jQuery](https://plingjs.dev/zh/vanilla/)

按项目技术栈选择一个适配包安装：

```bash
npm install @plingjs/vue
# 或：npm install @plingjs/react
# 或：npm install @plingjs/vanilla
```

依照对应教程声明少量页面动作并连接模型，无需重写后端，也不必开放整个页面。
模型密钥应保存在服务端。

## 能做什么

- **站内助手**：开放指定动作、记录、区域与只读状态。
- **页面内执行**：复用人与应用交互时已有的处理器、校验和确认流程。
- **任务上下文**：向模型提供与当前任务相关的记录与状态，而非整个应用 store。
- **接入外部 Agent**：通过页灵的 Agent Surface 与参考网关，让经过授权的外部 Agent 发现和调用选定能力。
- **人工控制**：确认由应用决定；配置后可使用人工接力、委托访问和审计。

页灵不是通用浏览器自动化 Agent，也不替代后端鉴权。声明某项能力不等于授予执行权限。

## 包

| 包 | 职责 |
| --- | --- |
| `@plingjs/core` | 框架无关的注册表、策略、执行与变更证据 |
| `@plingjs/ui` | 共享语言、消息、主题与类名契约 |
| `@plingjs/dom` | DOM 定位、可见性、滚动与浏览器原语 |
| `@plingjs/agent` | Agent 循环、上下文、确认、连续性与观测 |
| `@plingjs/surface` | Agent Surface 的 `describe` 与 `invoke` 实现 |
| `@plingjs/surface-browser` | 页面侧 Surface 会话、WebSocket 传输、桥接与重连生命周期 |
| `@plingjs/surface-gateway` | Surface 的 Node 传输与控制面参考实现：页面会话、配对、MCP、作用域、撤销与审计 |
| `@plingjs/delegation` | 委托凭证契约与 Web 标准处理器 |
| `@plingjs/continuity-http` | 跨设备任务连续性的 HTTP 集成 |
| `@plingjs/server` | Node 模型网关：凭据、鉴权、限额与审计 |
| `@plingjs/vue` | Vue 3.5.2 及以上（3.x）适配器与助手界面 |
| `@plingjs/react` | React Provider、Hooks 与助手界面 |
| `@plingjs/vanilla` | 原生 JavaScript / jQuery 页面适配器 |
| `@plingjs/vue2` | Vue 2.7 适配器，能力子集有明确说明 |

## 文档

- [文档首页](https://plingjs.dev/zh/start/)
- [实时页面协作（需保持已连接页面打开）](examples/apps/todo-surface-auth/README.md)
- [Agent Surface](https://plingjs.dev/zh/surface/)
- [Surface 接入参考](https://plingjs.dev/zh/reference/surface-protocol)

## 本地开发

```bash
pnpm install
pnpm build
pnpm tutorial:build
pnpm dev:docs
```

打开 `http://localhost:5190/`。工作区包通过各自的 `dist/` 解析，所以新检出的
仓库要先执行一次 `pnpm build`；教程预览同样是生成产物，再执行一次
`pnpm tutorial:build`。官网章节预览使用站点模型网关，无需个人模型密钥，
但交互回复可能发起模型请求。首页的动作流程示意不请求模型。
本地真实模型案例需按 [examples/GATEWAY.md](examples/GATEWAY.md) 配置模型网关。

用本地打包产物打开一个教程，或运行确定性的自动检查：

```bash
pnpm tutorial:dev v3-03
pnpm tutorial:check v3-03
```

本地交互教程在未配置模型时也能渲染；想获得回复需要按该章说明配置连接。
自动化 `tutorial:check` 使用脚本回放，不调用真实模型服务。

## 仓库结构

```text
packages/   框架包，运行实现只在这里
examples/   公开示例，包括带登录的 Todo Surface 应用
content/    双语教程源稿与目录契约
website/    VitePress 文档站
services/   可独立运行的参考服务
deploy/     通用 Docker、Caddy 与自托管参考
skills/     可复用的 Agent 接入指南
scripts/    仓库与发布检查
```

## 验证

```bash
pnpm check
pnpm release:check
pnpm build
pnpm typecheck
pnpm test
pnpm pack:check
pnpm --filter @plingjs/website build
```

各包与示例还提供自己的 `test`、`typecheck` 和 `dev` 脚本。教程夹具使用当前工作区打出的
tarball 验证，不使用未发布的源码别名。

## 安全

模型密钥只能放在服务端，不得写入前端环境变量或公开构建产物。安全问题请按
[SECURITY.md](SECURITY.md) 私下报告，不要创建包含密钥或客户数据的公开 Issue。

## 许可证

Apache-2.0。见 [LICENSE](LICENSE) 与 [NOTICE](NOTICE)。
