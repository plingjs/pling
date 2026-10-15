# 007 · 动作目标自动定位

> 由 `cases/006-vue-auto-scope` 复制而来（copy-forward）。
> 006 把「多半不生效」在注册期喊了出来；这一版让它**多半能生效**。

## 问题

`v-tool` 写在自定义组件上时，指令落在组件的**根元素**上。根元素若是包装 `<div>`、真正的处理器在内层 `<button>`，DOM 模拟就静默失效。

006 的实测：`toggle_sort`（`SortToggle` 组件）点了没反应，只能靠 `run` 补救。而 UI 组件库场景下**这是常态**，不是个别现象。

## 解法：注册期解析「这个原语该作用在谁身上」

判定顺序（先到先得）：

```
1. 有 run            → high（注入）
2. 有显式 fidelity   → 尊重开发者，不再自动找
3. 有显式 target     → 按 CSS 选择器找；找不到 → low + 告警
4. 声明元素本身原生可交互 → high
5. 内层恰好 1 个匹配的原语候选 → auto   ★ 新增
6. 0 个候选          → low + 告警
7. 多个候选          → low + 告警（不瞎猜）
```

候选按**原语**区分：`click` 找按钮/链接/checkbox，`type` 找输入框，`select` 找 `<select>`。

## 保真度阶梯（`Fidelity` 由两档扩为三档）

| 值 | 谁背书 | 徽章 |
| --- | --- | --- |
| `high` | 开发者（run）/ 天然（原生元素） | 蓝 |
| `auto` | 框架自动定位到内层原生元素 | 紫 |
| `low` | 没人，只能 DOM 模拟 | 橙 |

## 实测（同一份组件代码，一行没改）

| 动作 | 006 | 007 |
| --- | --- | --- |
| `toggle_sort` | `low`，点了没反应 | `auto`，**真的按金额升序排了** |
| `export_report`（两个候选） | —— | `low` + 注册期告警（提示 2 个候选） |
| `export_report_targeted` | —— | `high`，`target: 'button.primary'` 一点就对 |

## 运行

```bash
pnpm --filter @pageelf/case-007-vue-auto-target dev      # 打开 /demo/
pnpm --filter @pageelf/case-007-vue-auto-target test     # 39 个用例
pnpm --filter @pageelf/case-007-vue-auto-target build
```

## 文件

- `src/tool/target.ts` —— ★ 新增：目标解析 + 按原语区分的候选 + 告警文案
- `src/core/types.ts` —— ★ `Fidelity` 增加 `auto`
- `src/tool/directive.ts` —— ★ 接入目标解析；新增 `target` / `autoTarget`；执行时按目标元素跑原语
- `src/core/runtime.ts` —— ★ `auto` 也如实回报保真度（但不告警）
- `src/components/ExportMenu.vue` —— ★ 新增：候选不唯一的对照控件
- `test/target-resolution.test.ts` —— ★ 新增：判定顺序 / 消歧 / 关掉自动定位 / 显式优先
- `docs/TUTORIAL.md` —— 本版教程
