# 从普通门店后台到 Pling 助手

## 介绍

这个案例以「冰草约课商家端」为参照，做出一个本地可运行的课程与教务工作台。它分为两个入口：原始工作台没有助手；Pling 版保留同一套业务页面，只在右侧增加与页面共同工作的助手。课程、老师、排课、学员与会员卡数据都由同一个模拟服务提供，因此可以直接比较两种版本。

真实产品只用于只读观察。本案例所有数据均为虚构，接口由 `setTimeout` 模拟等待，写入由 `localStorage` 保存，不会调用真实门店服务。

## 快速上手

```bash
pnpm --filter @plingjs/case-079-vue-bingcao-admin dev
```

- Pling 版：<http://127.0.0.1:5258/demo/?lang=zh>
- 原始版：<http://127.0.0.1:5258/demo/?mode=baseline&lang=zh>

两版可以通过页面顶部的对比按钮切换，改动共用同一份 localStorage。页面底部可以恢复初始数据。

## 详细功能

### 普通工作台

普通版包含经营概况、课程管理、简化排课、老师、学员、会员卡、预约、爽约和店铺资料页面。创建课程、老师和排课时使用同一份 `src/domain/mock-api.ts`。这些流程覆盖本案例的数据模型，尚未覆盖真实产品的全部规则。

2026 年 11 月 10 日已通过浏览器核对真实产品。课程默认规则、会员卡种类和私教可约时间等存在实质差异，详见 [真实产品复核记录](./REAL-PRODUCT-REVIEW.md)。

### 助手如何接入

入口在 `demo/main.ts`：只有访问集成版时才安装 Pling 插件。助手与数据登记集中在 `src/components/IntegratedAgent.vue`：

```ts
useAgentState("merchant_workspace", () => ({
  page: props.page,
  courseCount: props.data.courses.length,
  activeTeacherCount: props.data.teachers.filter((teacher) => teacher.status === "active").length,
}), { description: "当前门店工作区摘要" });

useAgentTool({
  id: "merchant.find_students",
  desc: "按姓名或手机号末四位查找学员；重名时用脱敏手机号区分。",
  kind: "read",
  params: [{ name: "query", label: "姓名或手机号", minLength: 2 }],
  run: ({ query }) => props.api.findStudents(String(query)),
});
```

当前公开给 Pling 的能力是窄业务动作，不是通用 HTTP 请求：

| 动作 | 用途 | 边界 |
| --- | --- | --- |
| `merchant.find_students` | 按姓名或手机号查询学员 | 返回脱敏手机号，不返回内部 ID |
| `merchant.get_student_cards` | 查询会员卡次数与有效期 | 同名时要求补充手机号信息 |
| `merchant.create_course` | 创建并发布课程 | 老师 / 卡片只从本店候选中选，写入前确认 |
| `merchant.add_teacher` | 新增老师档案 | 业务服务校验手机号唯一性，写入前确认 |
| `merchant.check_teacher_slot` | 查询老师档期 | 只读，返回冲突课程 |
| `merchant.schedule_group_lesson` | 安排团课 | 写入前确认，服务端模拟层再次校验冲突 |
| `merchant.schedule_private_lesson` | 安排私教课 | 只接受私教课程，名额固定为 1，写入前确认并检查冲突 |

四个 `pling.task.goal()` 声明为「创建课程」「安排团课」「安排私教课」「查询学员会员卡」提供可由 Agent 发起的目标、边界和成功判据。它们不复制页面表单，也不创建第二套任务 UI；执行仍落到上述业务服务。

### 查找学员而不让用户提供 ID

助手的输入是姓名或手机号末四位，内部服务再将查询映射到记录。重名时先返回脱敏号码供确认；确定唯一学员后才读取其会员卡。模型不会收到 PIN、完整会员档案或整份 store。

### 原始版与接入版的成本怎么比较

两版共用业务页面和模拟服务，接入 Pling 不需要重写后台页面。当前实现的 Pling 适配文件 `IntegratedAgent.vue` 为 267 行，入口 `demo/main.ts` 为 20 行；页面只在助手栏挂载该组件。

适配文件声明了 7 个窄业务动作、4 个任务目标和 1 个只读状态视图。代码主要用于说明参数、候选项、风险、确认条件和业务服务调用。Pling 负责会话、工具调用和确认流程，开发者仍要把业务能力逐项接进来；本案例没有自动扫描或生成动作。

比较接入成本时，可以按以下口径审查：

1. `demo/main.ts` 的插件安装与共享配置；
2. `IntegratedAgent.vue` 中的七个动作、四个目标和一个只读状态视图；
3. 模拟业务服务里仍然保留的唯一校验与写入逻辑。

目前没有真实项目的自动 AST 改造，也没有让 Agent 自行修改业务源码。自动改造应先生成补丁供开发者审核，再通过原业务测试和 Pling 能力边界检查；不应直接自动提交或部署。

## API 参考

本案例的业务 API 位于 `src/domain/mock-api.ts`：

- `read()`：读取门店工作区快照。
- `findStudents(query)`：姓名或手机号搜索，返回脱敏候选。
- `getStudentCards(query)`：查询会员卡；结果区分唯一命中、同名和无结果。
- `createCourse(input)`：校验课程名称、老师、会员卡与时长后创建课程。
- `createTeacher(input)`：校验姓名、手机号格式与唯一性后新增老师。
- `checkTeacherSlot(...)`：检查指定老师的时间重叠。
- `createLesson(input)`：重新检查课程、老师、教室、名额和档期后写入。
- 私教排期调用同一个 `createLesson(input)`，并将名额设为 1；团课动作不会暴露私教课程。
- `reset()`：清除本地修改，恢复 seed 数据。

## 验证

```bash
pnpm --filter @plingjs/case-079-vue-bingcao-admin test
pnpm --filter @plingjs/case-079-vue-bingcao-admin typecheck
pnpm --filter @plingjs/case-079-vue-bingcao-admin build
```

测试验证模拟业务边界和持久化，不等于真实模型质量评测。需要评估自然语言理解时，再使用固定任务集、受控模型回答、完成率 / 澄清率 / 错误写入率 / 接管率做端到端记录。

## 已知限制

- 已核对课程创建、团课日历、老师创建、学员详情、卡片创建和私教时间表。本案例仍为简化模拟，未复刻这些页面的完整规则与布局。
- 本案例将私教排期简化为名额为 1 的课时；真实产品先设置老师可约时间，再处理学员预约。
- 当前菜单使用组件内状态切换；真实后台包含路由切换和新标签页详情。本案例的测试不能证明跨页面任务体验。
- 店铺基本设置为只读展示；卡片模板、预约和爽约暂不支持新增 / 编辑。
- 本地模拟没有登录鉴权、真实后端、跨店权限或并发写冲突控制。
- 实际写操作都由 Pling 确认闸门与模拟 API 校验；生产环境仍必须由服务器重新鉴权和验证。
