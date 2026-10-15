import { reactive } from "vue";

/** 实验的可观测状态：每个场景对应一个字段 */
export const lab = reactive({
  text: "",
  clicks: 0,
  custom: "",
  priority: "",
  draft: "",
  enters: 0,
  note: "",
});

/** 独立 store：值活在 DOM 之外，DOM 改不动它 */
export const counterStore = reactive({ count: 0 });

export function incrementStore(): void {
  counterStore.count += 1;
}

/** 组件对外暴露的方法（defineExpose），用于「组件方法」这条触发路径 */
export const controls: { choosePriority?: (value: string) => void } = {};

export function setPriorityChooser(fn: (value: string) => void): void {
  controls.choosePriority = fn;
}
