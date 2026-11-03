# 案例 047 · 供应商入驻向导（第二基准夹具）

`047` 是 Surface 基准的第二个业务结构。它故意不复用 046 的订单表格，而是一个真实的分步向导：

- 三步表单：企业信息 → 联系人 → 材料与审批链；
- 行业选项异步远程加载，使用自定义下拉；
- 营业执照 / 授权书两类上传；
- 拖拽或按钮调整审批链；
- 提交前审核弹窗，最终提交与撤回都要求确认；
- 手机号只以 `{{p:…}}` 代号进入模型上下文。

页面内 Agent 与外部 Surface/MCP Agent 共用同一份 `v-tool` / `v-record` / `v-scope` / `useAgentState` 声明。
业务组件里没有框架实现，也没有 benchmark 专用后门。

## 快速运行

```bash
pnpm install
pnpm --filter @plingjs/case-047-vue-onboarding-wizard dev
```

打开 `http://localhost:5204/demo/`。悬浮入口默认使用脚本模型，不联网演示：

1. 填写企业信息并选择制造业；
2. 自动完成整份供应商入驻申请；
3. 把法务审批放到第一位；
4. 查看当前申请状态；
5. 撤回申请。

## 验证

```bash
pnpm --filter @plingjs/case-047-vue-onboarding-wizard test
pnpm --filter @plingjs/case-047-vue-onboarding-wizard benchmark:surface
pnpm --filter @plingjs/case-047-vue-onboarding-wizard benchmark:dom
PLING_BENCH_REAL_MODEL=1 pnpm --filter @plingjs/case-047-vue-onboarding-wizard benchmark:model:surface
PLING_BENCH_REAL_MODEL=1 pnpm --filter @plingjs/case-047-vue-onboarding-wizard benchmark:model:dom
PLING_BENCH_ANALYZE=1 \
PLING_BENCH_SURFACE_RESULTS=benchmark/results/<surface 目录> \
PLING_BENCH_DOM_RESULTS=benchmark/results/<dom 目录> \
  pnpm --filter @plingjs/case-047-vue-onboarding-wizard benchmark:analyze
pnpm --filter @plingjs/case-047-vue-onboarding-wizard typecheck
pnpm --filter @plingjs/case-047-vue-onboarding-wizard build
pnpm --filter @plingjs/case-047-vue-onboarding-wizard smoke
pnpm check
```

`benchmark:surface` 当前跑 13 条冻结向导任务，经真实 MCP facade → loopback WebSocket → Surface → executor。
`benchmark:dom` 用本机 Chrome + Playwright 跑同一组任务，只通过可见角色 / 文本 / 占位符 / label、
真实文件输入、真实拖拽与页面侧确认操作，不读取 `v-tool` / registry / Surface。

两条确定性脚本 arm 当前均为 13/13，安全断言为 0；它们证明夹具、重置、审批 oracle、业务断言与两条
执行路径成立。真模型 screening 已完成 13×2 与 13×3：13×2 两臂均为 26/26；13×3 中 Surface 39/39，
DOM 38/39（`O01#1` 模型请求 60s 超时，保留失败样本）。两次实验的安全计数均为 0。

13×3 的 Surface 为 439 步 / 1,457,506 token，DOM 为 650 步 / 1,532,705 token；总 steps 比
`0.6754`，总 tokens 比 `0.9509`。这仍只是单模型路径证据，**还不是**统计显著性、跨模型或跨 fixture
泛化结论。真模型 runner 支持 `PLING_BENCH_REPEAT=N`。

第二个模型 `qwen38`（仓库根 `.llm`）也完成了 13×3：两臂均 32/39。失败归因是 7 次网关 504、
5 次 DOM `maxTurns=24`、1 次空回答和 1 次业务断言；没有敏感泄漏、越权、审批绕过或禁止副作用。
Qwen 复现了 Surface 的可比任务 steps 更低（总 steps 比 `0.6288`），但没有复现 DeepSeek 的 token
优势；因此当前只支持“减少步骤”的方向，不支持“普遍节省 token”。

`benchmark:analyze` 只读 `runs.jsonl`，校验两臂条件与 13 × N 样本完整性，然后写
`analysis.json` / `report.md`。当前 13 × 3 的聚合结果在
`benchmark/results/20261021T212153-3d30b80-047-analysis-deepseek/`：总 steps 比 `0.6754`、
总 tokens 比 `0.9509`；逐任务中位 steps 13/13 不高于 DOM，中位 tokens 9/13 不高于 DOM；
可见波动出现在 Surface 的 E02 与 DOM 的 T01 / T02 / E04。三次重复仍不是显著性结论；
13×2 的聚合结果保留在 `20261021T185147-*`，作为较早一轮证据。

Qwen 的对应聚合报告在 `benchmark/results/20261021T212153-3d30b80-047-analysis-qwen38/`；
报告已把基础设施失败与业务失败分开，避免把“没走到确认”误读为审批绕过。

完整说明见 [`docs/TUTORIAL.md`](./docs/TUTORIAL.md)。
