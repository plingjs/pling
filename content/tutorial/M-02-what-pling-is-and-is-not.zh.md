---
id: M-02
title: Pling 是什么，不是什么
locale: zh
source_locale: en
translation_status: translated
status: drafted
---

# Pling 是什么，不是什么

**Pling 是 Web 应用的能力层。**它让应用把选定的业务操作描述成 Agent 能发现和调用的能力。操作仍由应用页面和已有业务逻辑执行。

接入原则很简单：围绕应用已经存在的行为，声明刚好够用的能力边界。业务规则和数据归属留在原处；让 Agent 能理解动作含义、目标对象和当前可用条件。

## 一次请求如何经过 Pling

假设用户让 Agent 修改一条订单备注。应用提供当前页面的必要事实和已声明动作；模型提出调用，Pling 根据声明和页面状态检查；页面运行已有处理逻辑；运行时再把可观察到的结果返回给 Agent。

```text
用户提出目标
    ↓
模型从已声明的动作中选择
    ↓
Pling 检查动作、参数、目标、可用状态和确认要求
    ↓
应用运行原有页面逻辑
    ↓
后端重新验证权限并提交业务变更
    ↓
Pling 把观察到的结果交还给 Agent
```

模型提出动作，但不能自行授予权限。Pling 按页面契约检查调用，但不决定业务规则。应用 handler 与后端仍负责原有校验和数据变更。

## 各部分做什么，由谁负责

| 部分 | 职责 | 归属 |
| --- | --- | --- |
| 页面声明与适配器 | 描述动作、目标和有限上下文，并连接页面行为 | Pling 运行时与应用代码 |
| 页面内助手 | 提供聊天入口并连接模型 | 可选，由应用配置 |
| Agent Surface | 将选定的页面能力提供给外部 Agent | 可选，由应用配置 |
| 模型网关 | 在服务端保管模型凭证并执行模型请求策略 | 应用负责；Pling 提供 Node 参考包 |
| 业务后端 | 验证身份、租户、资源权限并提交数据 | 应用负责 |

页面内助手和 Agent Surface 是使用页面能力的两种入口。它们可以共用声明和业务 handler；应用不必同时采用两者。

## 按操作选择执行方式

同一个应用可以混用页面控件和业务函数。开发者按操作本身选择路径，不必把所有任务改成 API，也不必让 Agent 为每次查询都点击页面。

| 操作 | 声明方式 | 实际执行位置 | 适合的情况 |
| --- | --- | --- | --- |
| 操作已有控件 | 在按钮、输入框或行记录上声明 `v-tool`、`v-record` | 页面原控件与事件处理函数 | 需要保留页面校验、组件行为或让用户看到操作过程 |
| 查询业务数据 | 用适配器注册窄范围只读动作，例如 `useAgentTool` | 应用已有查询函数或 BFF | 用户只想问结果，不必为了查数据跳页；输入可以是姓名或手机号，而不是内部 ID |
| 处理跨步骤任务 | 注册 `pling.task.goal()` 或 `pling.task.define()`，并引用页面动作 | Agent 按目标调用已声明的页面动作 | 需要收集多个字段、处理歧义、跨区域继续或在保存后核对 |

查询动作不是通用 `fetch`。开发者应定义明确的输入、返回字段和错误情况；后端仍按当前登录用户重新鉴权。比如学员查询动作接收姓名，应用在内部解析稳定 ID，遇到重名时返回脱敏候选；模型结果不应包含数据库行或整个 store。精确写法见[Vue 快速上手](/zh/vue/quick-start-add-pling-to-a-vue-app)和[冰草工作台案例](/zh/examples/bingcao-merchant-workflows-vue3)。

下面是冰草案例中的实际动作结构。`props.api.getStudentCards()` 在应用侧按姓名或手机号查找学员；动作只把模型回答问题需要的字段放进结果：

```ts
useAgentTool({
  id: "merchant.get_student_cards",
  label: "查询会员卡",
  desc: "按姓名或手机号查会员卡；重名时先确认身份。",
  kind: "read",
  params: [{ name: "query", label: "学员姓名或手机号", minLength: 2, maxLength: 80 }],
  run: async ({ query }) => {
    const result = await props.api.getStudentCards(String(query));
    if (result.kind === "none") {
      return { found: false, message: "没有找到学员，请核对姓名或手机号。" };
    }
    if (result.kind === "many") {
      return {
        found: false,
        needsClarification: true,
        candidates: result.candidates.map(({ name, phone }) => ({ name, phone })),
      };
    }
    return {
      found: true,
      student: { name: result.student.name, phone: result.student.phone },
      cards: result.cards.map(({ name, remaining, balance, expiresOn, status }) => ({
        name, remaining, balance, expiresOn, status,
      })),
    };
  },
});
```

这里的三个分支是业务契约的一部分：无匹配时不继续猜；重名时只给出姓名和脱敏手机号，让用户明确选择；唯一匹配时返回卡片摘要。应用用稳定的 `studentId` 定位记录，但会在返回动作结果前去掉它。生产环境还应让服务端根据当前登录用户和门店重新鉴权，并限制查询结果字段；前端声明不能代替后端授权。

任务声明也不是另一套执行器。它描述目标、边界和完成条件；实际写入仍由已声明动作及应用后端完成。若一张表单已经足够清楚，直接声明控件通常更省事，不必添加任务层。

## 对不同使用者有什么改变

- **开发者**在现有控件或业务函数附近添加声明，再决定开放哪些字段和动作。原有表单、业务处理函数和后端接口可以继续使用。
- **业务用户**用日常语言说出目标。助手可以询问缺少的信息、引导定位字段、请求确认，或在人需要操作时交还控制权。
- **企业团队**决定开放哪些路由和动作，并把身份、后端授权和审计保留接入自己的系统。

这种方式希望减少重复集成工作，但不会消除工程工作。开发者仍需选择稳定的目标、提供合适上下文，并核实业务流程。

## Pling 不负责什么

- **不提供模型推理。**应用选择模型，模型提出下一步动作。
- **不替代后端授权。**后端必须根据当前用户、租户、记录和业务状态重新校验。
- **不承诺每次调用都成功。**网络故障、模型错误、并发修改和业务冲突仍可能发生。
- **不自动保存完整审计记录。**Pling 可以提供结构化调用与结果元数据；应用决定在哪里、如何持久化。
- **不阻止 Agent 绕过声明路径。**拥有浏览器底层权限的 Agent 仍可能绕过 Pling；Pling 约束经过自身运行时的调用。

## 根据产品选择接入入口

当用户需要在应用内部直接描述任务时，使用**页面内助手**。应用选择模型；生产环境通常通过自己的模型网关转发请求。

当用户需要让外部 Agent 操作已经打开的页面时，使用 **Agent Surface**。外部 Agent 通常使用自己的模型；Surface 网关负责转发作用域受限的页面请求，不代理模型流量。

从 [Vue 3 快速上手](/zh/vue/quick-start-add-pling-to-a-vue-app)、[React 快速上手](/zh/react/quick-start-add-pling-to-a-react-app)或[原生 JavaScript 快速上手](/zh/vanilla/quick-start-add-pling-to-a-vanilla-page)开始。外部 Agent 的边界见[什么是 Agent Surface](/zh/surface/)。
