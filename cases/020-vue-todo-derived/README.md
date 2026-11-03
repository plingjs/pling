# Todo：从原生控件自动派生动作

**一句话**：**把一个按钮的 `v-tool` 删掉，agent 照样能点它。**

框架自己去 DOM 里认「这里有个能点的东西」（原生 `<button>` / `<a href>` / `<input type=submit>`），
按文案推出 id 与说明，标上 `source: "derived"`。业务代码从此**看不出自己跟 agent 有关系**。

前置：`cases/019-vue-todo-evidence`（同一份业务 + 变更证据）。
本案例业务侧只做了一件事：**删掉 5 个 `v-tool`**（外加 `localStorage` 的 key 换成 `pling:case-020:todos`）。

## 跑起来

```bash
pnpm install
cp .env.example .env.local                          # 想用真模型就填 VITE_AGENT_API_KEY，然后重启 dev server
pnpm --filter @plingjs/case-020-vue-todo-derived dev     # 打开 /demo/
pnpm --filter @plingjs/case-020-vue-todo-derived test    # 99 个用例（真模型那 2 个默认跳过）
```

打开页面，右下角浮窗里点一句推荐指令（比如「把『给猫买猫粮』标记为已完成」「删除第二条」）。
右上角演示控制台可以看 `pling.derived().ids()` —— 那 13 个 id 里，没有一个字写在业务代码里。

## 本案例验证了什么

| 结论 | 对应文件 |
| --- | --- |
| 5 个 `v-tool` 删掉，能力一个不少 | `test/derive.test.ts`（编辑 → 填文本 → 保存，三个动作全是派生的） |
| 派生的 id 能带上**行身份**（`remove@t4`），不是「第几个删除按钮」 | `packages/vue/src/derive.ts` 的 `nearestRecordId`（行身份来自 `v-record`） |
| 危险文案照样标 `danger`，确认闸门照样拦 | `test/derive.test.ts`（`remove@t4` → `ask-always`） |
| 派生**不牵连子树**：`<ul v-tool="reorder">` 里的 12 个按钮照样派生 | 同上（这条规则见教程「踩坑」） |
| 模型侧的清单里看得出「这条是猜的」 | `packages/agent/src/prompt.ts`（`派生` 标签）+ `docs/GUIDE.md` §3.7 |

教程：本案例 `docs/TUTORIAL.md`；**框架怎么用**看主教程 [`docs/GUIDE.md`](../../docs/GUIDE.md) §3.7；
设计取舍见 [`docs/PERCEPTION-01.md`](../../docs/PERCEPTION-01.md) §18。

## 能力边界

- **输入类**（`<input>` / `<textarea>` / `<select>`）：它们不是「点一下」，而是 `fill` / `select` 原语，
  还得说清「填什么」—— 那是 `v-tool` 该管的事（019 里 `composer_text` / `priority@t4` 仍然手写）。
- **`[role=button]` 之类的假按钮**：002 的结论是 DOM 模拟在它们身上**静默失效**，
  一个不报错也不做事的动作混进清单，比清单短更糟 —— 所以不派生。
- **字段自动派生**：从 DOM 猜「这一行的金额是多少」是幻觉的来源（`PERCEPTION-01` §13），刻意不做。
- **默认关**：自动派生需要显式写 `createPling({ derive: true })`；未显式开启时，页面只使用已声明的动作。
