# 视口外记录（offscreen）

这一页列出 S12 暴露的声明面与快照字段。用法与背景见[长列表：直接操作视口外的行](/guide/offscreen)。

## `Binding.reveal?()`

适配器提供的可选方法：把动作目标带到可见区。

```ts
interface Binding {
  reveal?(): void | Promise<void>;
}
```

| 属性 | 说明 |
| --- | --- |
| 调用时机 | `isVisible()` 返回 `false`，且权限检查已通过 |
| 返回值 | 同步或异步；异步会被 `await` |
| 失败 | 抛错 → `ACTION_UNAVAILABLE`，不会执行动作 |
| 之后 | 执行器调用 `settle()`，再重新检查可见性与可用性 |

没有 `reveal`、`reveal` 抛错、滚完仍不可见，三者都 fail-closed。

## `Snapshot`

```ts
interface Snapshot {
  actions: ActionView[];
  records: RecordView[];
  recordsTotal: number;
  recordIds: string[];
  recordIdsTotal: number;
  offscreenRecordActions: ActionView[];
  // …其余字段
}
```

| 字段 | 说明 |
| --- | --- |
| `recordIds` | 当前活跃区域内可引用的记录 id，按页面顺序；受 `maxRecordIds` 限制 |
| `recordIdsTotal` | 活跃区域内可引用记录总数（含被 `maxRecordIds` 裁掉的） |
| `offscreenRecordActions` | 活跃区域内、`isVisible()` 为 false 的**行内动作**；每条带 `offscreen: true` |

`offscreenRecordActions` 不会混进 `actions`。它的成员仍然参与折叠模板和协议映射，
因此模型可以看到一条覆盖整类动作的 `record` 模板。

## `ActionView.offscreen`

```ts
interface ActionView {
  offscreen?: true;
}
```

只在 `offscreenRecordActions` 里出现。表示“动作存在，但执行前需要先滚动到目标”。

## `RecordLimits.maxRecordIds`

```ts
const registry = createRegistry({
  recordLimits: {
    maxRecords: 30,     // 字段列表上限
    maxRecordIds: 200,  // 可引用 id 上限
  },
});
```

| 选项 | 默认 | 说明 |
| --- | --- | --- |
| `maxRecords` | `30` | `snapshot.records` 的字段条数上限 |
| `maxRecordIds` | `200` | `snapshot.recordIds` 的 id 条数上限 |

两者相互独立。提示词里的 id 索引另有 40 条的展示上限，超出会写“还有 N 条”。

## Vue 适配器

普通原子 `v-tool` 与 L1 派生动作自动提供（复合 `steps` 动作不在此列）：

```ts
reveal: async () => scrollElementIntoView(target)
```

`scrollElementIntoView(element)` 会先登记滚动，再调用：

```ts
element.scrollIntoView({ block: "center", inline: "nearest", behavior });
```

`behavior` 在用户开启 `prefers-reduced-motion: reduce` 时为 `"auto"`，否则为 `"smooth"`。
