# 发布与版本策略

Pling 的公开包都发布在 `@plingjs/*` scope 下。当前版本是 **`0.1.0-alpha.0`**：
可以使用，但公开 API 还没有承诺稳定；升级前请先看 [CHANGELOG](https://github.com/plingjs/pling/blob/main/CHANGELOG.md)。

## 包的分工

通常只需要装适配器包；其余包会作为依赖带出来。

| 场景 | 包 |
| --- | --- |
| Vue / React / 原生 JS 页面 | `@plingjs/vue` / `@plingjs/react` / `@plingjs/vanilla` |
| 自己接会话循环 | `@plingjs/agent` + `@plingjs/core` |
| 生产模型网关 | `@plingjs/server` |
| 外部 Agent / 委托凭证 | `@plingjs/surface`、`@plingjs/delegation` |
| 跨设备任务连续性 | `@plingjs/continuity-http` |

## 版本语义

- 所有公开包**共用同一个版本号**，一起发布；不允许某个包单独漂移。
- 现在是 `0.x`：`minor` 版本也可能包含必要的破坏性调整，`patch` 只做修复。
- 进入 `1.0` 后按语义化版本：破坏性变更走 `major`，新增能力走 `minor`，修复走 `patch`。
- 废弃 API 至少保留一个 `minor` 周期，并在 CHANGELOG、文档和运行时告警里同时标记。
- 发布前必须同步：包版本、`CHANGELOG.md`、受影响的文档页和能力对照表。

## 发布前检查

在仓库根目录依次执行：

```bash
pnpm install --frozen-lockfile
pnpm release:check
pnpm check
pnpm typecheck
pnpm test
pnpm build
pnpm pack:check
pnpm --filter @plingjs/website build
```

其中两项是发布专用的硬门槛：

- `release:check`：版本一致、许可证 / 仓库元数据、内部依赖、CI 包名。
- `pack:check`：把每个包打成 tarball，确认只含构建产物、README 与 LICENSE，
  不含 `src/` 或 `workspace:*`，再到临时项目里安装、类型检查、构建并跑导入冒烟。

## 发布顺序

内部依赖必须先于使用方发布：

```text
core → dom / surface → delegation / agent → continuity-http
     → server → vanilla / react / vue
```

每个包都从 `dist/` 发布，不能从源码目录直接执行 `npm publish`：

```bash
pnpm build
cd packages/core/dist && npm publish --access public
```

首次 alpha 使用默认 `latest` 标签，让文档里的 `pnpm add @plingjs/vue` 可以直接工作；
后续预发布使用 `next`：

```bash
cd packages/vue/dist
npm publish --access public --tag next
```

使用预发布版本时显式指定标签：`pnpm add @plingjs/vue@next`。

## 回滚

已发布的 npm 版本不要直接删除。需要止损时：

1. 把有问题的版本标记为 deprecated（说明替代版本与迁移方式）；
2. 发布修复版本；
3. 如果是预发布，把 `next` 指回上一个可用版本。

```bash
npm deprecate "@plingjs/vue@0.1.0-alpha.2" "请升级到 0.1.0-alpha.2"
```

## 密钥与在线案例

模型 key 不能进入浏览器产物、Vite 的 `VITE_*` 变量或公开案例的静态文件。
测试期可以直连模型服务；上线时浏览器请求 `@plingjs/server` 薄网关，由服务端保存密钥、
校验登录态、做限额与审计。详情见[薄 Node 网关](/guide/node-gateway)。

## 许可证与安全问题

Pling 使用 [Apache-2.0 License](https://github.com/plingjs/pling/blob/main/LICENSE)。
安全漏洞请通过仓库的 GitHub Security Advisories 私下报告，不要先开公开 issue；
范围与报告模板见 [SECURITY.md](https://github.com/plingjs/pling/blob/main/SECURITY.md)。

## 下一步

- [安装](/guide/installation)
- [薄 Node 网关](/guide/node-gateway)
- [生产部署蓝图](/guide/production-deployment)
