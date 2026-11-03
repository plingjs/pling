# 案例 045 · 零后端的信任分层

**一句话**：大多数页面只需要三档本地确认，不需要再加一个审批后端。045 用同一份 Todo 业务演示
「直接执行 / 首次确认 / 每次确认」，并把 044 明确标成可选的高保证档。

```text
v-tool 声明
  ├─ confirm: false                 → none       直接执行（低风险、可逆）
  ├─ write + defaultApproval: kind  → ask        问一次；可记住同形状动作
  └─ kind: danger                   → ask-always 每次都问，没有「始终允许」
```

| 档位 | `approval` | 本页例子 | 用户感受 |
| --- | --- | --- | --- |
| 直接执行 | `none` | 搜索、勾选、新增、改优先级 | 不打断 |
| 首次确认 | `ask` | 全部完成、保存编辑 | 第一次点头，之后同类不再问 |
| 每次确认 | `ask-always` | 删除、清除已完成、重置 | 每次都必须重新批准 |

## 跑起来

```bash
pnpm --filter @plingjs/case-045-vue-trust-tiers dev
pnpm --filter @plingjs/case-045-vue-trust-tiers test
pnpm --filter @plingjs/case-045-vue-trust-tiers typecheck
```

打开 `http://localhost:5173/demo/`（端口以 Vite 输出为准）。默认使用不联网的脚本模型，
右下角浮窗里的推荐任务可以直接点：

- **勾掉猫粮（直接执行）**：不弹确认。
- **全部完成（首次确认）**：弹一次；选「本次会话内始终允许」后同类不再问。
- **编辑牙医（保存时确认）**：填内容不打断，保存时问。
- **删除猫粮（每次确认）**：没有「始终允许」，下一次删除还会问。

想换真模型时，复制 `.env.example` 为 `.env.local`，填好 `VITE_AGENT_*`，重启 dev server，
勾选页面底部的「使用 .env.local 里的真模型」。

## 这个案例证明了什么

- 三种最常用的审批策略可以只靠 `v-tool` 的两个字段表达，不需要新 API。
- 默认策略可以应用级设为 `defaultApproval: "kind"`，低风险动作再用 `confirm: false` 精准放行。
- `danger` 永远不能被「始终允许」记住；这是前端能给出的最强本地保证。
- 页面没有审批服务、没有 token、没有网络请求，业务仍然是纯 Vue + 本地 state。

## 这个案例不证明什么

- **不是后端授权**：页面确认不能替代业务 API 的鉴权、事务、幂等与审计。
- **不防 XSS**：拥有页面脚本执行权的攻击者不受确认面板约束。
- **不对第三方 Agent 提供不可否认凭证**：需要后端签发 challenge / receipt 时，升级到
  `cases/044-vue-order-approval-issued`；那是可选的高保证档，不是默认接入成本。

教程：`docs/TUTORIAL.md`。设计取舍：`docs/TRUST-01.md`。
