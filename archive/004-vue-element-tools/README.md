# 004 · 元素级 v-tool 声明

> 由 `cases/001-m1-core-vue` 复制而来（copy-forward）。
> 目标：验证「把 tool 声明贴在交互元素上」——像 `@click` 一样，**每元素一行，业务代码零改动**。

## 心智模型

tool ≈ 给元素的 `@click` 加一个「名字 + 说明」：

- `@click` 说「点这个元素时执行 X」
- `v-tool` 说「这个元素对 agent 来说叫什么、能做什么」

声明贴在元素上；执行默认走 **DOM 模拟**（元素本来就有原生绑定），不可靠时就地升级为**注入**（`run`）。

## 开发者改动（这就是全部）

```html
<input v-model="draft" @keydown.enter="addTodo"
  v-tool="{ id: 'draft_input', desc: '待办内容输入框' }" />
<button @click="addTodo" v-tool="{ id: 'add_todo', desc: '把输入框内容添加为一条待办' }">添加</button>
```

- **业务代码（`<script setup>` 里的函数、`v-model`、`@click`）一行没动。**
- 每元素只加 `v-tool="{ desc }"`；`id` 可省（列表项建议显式给）。
- 风险等级默认 `write`（fail-closed）；`kind: 'danger'` 强制确认。
- DOM 模拟不可靠时，就地注入：`v-tool="{ desc, run: handler }"`（示例见 `complete_all`）。

## 关键结论

- **参数消失了**：不需要函数形参。「搜索笔记本」= `元素(输入框).type("笔记本") + 元素(按钮).click()`。
  业务流程 = **元素级原子操作的组合**（对应最早定的「UI 原子操作」）。
- 右栏面板**自动**从 `v-tool` 收集工具，无需手写对照表。
- 未声明 = 不可见（`ACTION_NOT_FOUND`），不兜底。

## 运行

```bash
pnpm dev      # 打开 /demo/，左右对照着点
pnpm test     # 18 个用例
pnpm build
```

## 文件

- `src/tool/directive.ts` —— `v-tool` 指令 + `createPageelf()` + `usePageelf()`
- `src/components/TodoApp.vue` —— 存量风格 todo（业务逻辑没动，只加了 `v-tool`）
- `src/components/ToolPanel.vue` —— 自动生成的面板 + 组合示例
- `test/element-tools.test.ts` —— 声明收集 / 组合新增 / 注入 / danger 确认 / 不兜底 / 卸载清理
