# 存在感：让用户看见它在动哪

> 一句话：agent 操作页面时，人得看得见目标是哪一个——而且这件事不该让开发者多写一行。

## 为什么需要

一次工具调用，对模型是一行 JSON，对用户只是“页面变了一下”。复杂页面里这会变成信任问题：

- 两个都叫「确认」的按钮，它点的是哪个？
- 它说要你上传发票，到底点哪里？
- 连续做了五步，我跟得上吗？

所以框架在每次执行时，把**当前目标元素**标出来。默认是蓝色光圈，颜色跟随 Pling 主题
（`#2e9df7`）；需要更强引导时换成聚光，压暗其余部分。

## 要写什么

**什么都不用写。** 现有的 `v-tool` 原样生效：

```vue
<button v-tool="{ id: 'save', desc: '保存' }" @click="save">保存</button>
```

执行时，这个按钮会自动亮一下。`handoff` 动作则一直亮着，直到用户完成：

```vue
<button
  v-tool="{
    id: 'upload_invoice',
    desc: '上传发票（需要用户自己选文件）',
    handoff: '请选择发票文件',
  }"
  @click="pickFile"
>上传发票</button>
```

用户看到的不是一段文字提示，而是**就落在那个按钮上的框**。

<video-placeholder caption="执行时光圈跟随目标；handoff 期间持续高亮" />

## 圈的是哪个元素

和执行用的是同一个目标解析（见[自动定位](/guide/derivation)），所以永远是真正被操作的元素：

```vue
<div class="shell" v-tool="{ id: 'save', desc: '保存' }">
  <button>保存</button>
</div>
<!-- 圈住内层 <button>：点击最终落在它身上 -->
```

如果显式写了 `run`（行为注入），圈的是声明元素本身——那才是行为的宿主。

## 三种状态

| 状态 | 何时 | 表现 |
| --- | --- | --- |
| `acting` | 正在执行动作 | 光圈，至少 700ms；连续动作复用同一个 overlay，不会闪 |
| `waiting` | 等待用户亲自完成 | 一直亮，用户完成才收 |
| `idle` | 结束 | 收掉 |

`waiting` 期间不挂 `requestAnimationFrame`（可能等 5 分钟），只监听滚动与窗口变化。

### 分步接力时，光圈跟着步骤走（S17）

`handoff.steps` 的每一步都可以指定一个 `highlight`。切换到下一步时，
上一步的目标收回、当前步骤的目标亮起；接力结束（完成 / 取消 / 超时）后全部收回。

```vue
<button
  v-tool="{
    id: 'upload_attachment',
    desc: '上传附件',
    handoff: {
      reason: '请按两步完成上传',
      steps: [
        { text: '点击高亮的上传按钮，选择文件', highlight: 'upload_attachment' },
        { text: '确认文件名', highlight: 'attachment_name' },
      ],
    },
  }"
>上传附件</button>

<span v-if="attachment" v-guide-target="'attachment_name'">{{ attachment.name }}</span>
```

`highlight` 先找 `v-guide-target`，再找已注册动作；省略时圈发起接力的动作元素。
找不到目标时不会退化成「圈整块页面」。

`v-guide-target` 是**纯视觉目标**：不产生动作、不进快照、不绕过权限。
验证码输入框这类「人不让 agent 碰，但必须指给用户看」的元素就该用它。

## 不干扰页面

- `pointer-events: none`：点不到它；
- `data-pling-ui`：L1 派生、覆盖率扫描、层叠遮挡判定都会跳过；
- `aria-hidden="true"`：不读给屏幕阅读器；
- `prefers-reduced-motion`：关动画，只留静态轮廓；
- Pling 自己的问答入口和面板始终在光圈之上：打开聊天后，高亮不会从面板里透出来。

## 换画法

```ts
import { createPling } from "@plingjs/vue";

const pling = createPling({
  presence: {
    effect: "spotlight",  // "ring"（默认）| "spotlight" | "none"
    minVisibleMs: 900,
    waiting: true,
    render: (el, state) => {
      const tip = document.createElement("div");
      tip.textContent = state === "waiting" ? "点这里" : "";
      return tip;
    },
  },
});
```

完全关掉：

```ts
const pling = createPling({ presence: false });
```

`render` 返回 `null` 时用默认画法；想加箭头、星星、文字气泡，都在这里接。

## 什么时候该用

只要 agent 会连续操作页面，就该开着（默认就开着）。它是**给人看的反馈**，
不参与任何业务判断——关掉不影响 agent 的能力。

## 已知限制

- open Shadow DOM 与同源 iframe 的坐标已经投影；旋转 / 3D transform 尚未覆盖；
- 祖先带 `transform` / `filter` 时，`position: fixed` 会改参照系，光圈可能偏移；
- 每一步只能高亮一个目标；箭头 / 粒子等内置画法还没做。

案例：`cases/035-vue-presence`（基础存在感）、`cases/040-vue-guided-handoff`（分步高亮）；
参数见[参考：presence](/reference/presence)。
