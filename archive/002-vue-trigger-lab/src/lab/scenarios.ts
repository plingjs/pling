import { controls, counterStore, incrementStore, lab } from "./state";

/** 三种触发路径 */
export type Strategy = "dom" | "inject" | "method";

export const STRATEGY_LABEL: Record<Strategy, string> = {
  dom: "DOM 模拟",
  inject: "注入行为",
  method: "组件方法",
};

export interface Scenario {
  id: string;
  title: string;
  strategies: Strategy[];
  reset(): void;
  read(): unknown;
  run: Partial<Record<Strategy, () => void>>;
  /** 我们的预期（跑出来若不符，测试会失败并逼我们更新认知） */
  expected: Partial<Record<Strategy, boolean>>;
}

function element(testId: string): Element {
  const found = document.querySelector(`[data-testid="${testId}"]`);
  if (!found) throw new Error(`找不到元素: [data-testid="${testId}"]`);
  return found;
}

/** 常见的 DOM 模拟：用原生 setter 赋值 + 派发 input/change（React 兼容写法） */
function nativeSetValue(input: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), "value")?.set;
  if (setter) setter.call(input, value);
  else input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

export const scenarios: Scenario[] = [
  {
    id: "native-input",
    title: "原生 <input v-model>",
    strategies: ["dom", "inject"],
    reset: () => {
      lab.text = "";
    },
    read: () => lab.text,
    run: {
      dom: () => nativeSetValue(element("sc1-input") as HTMLInputElement, "来自 DOM"),
      inject: () => {
        lab.text = "来自注入";
      },
    },
    expected: { dom: true, inject: true },
  },
  {
    id: "button-click",
    title: "原生 <button @click>",
    strategies: ["dom", "inject"],
    reset: () => {
      lab.clicks = 0;
    },
    read: () => lab.clicks,
    run: {
      dom: () => (element("sc2-btn") as HTMLElement).click(),
      inject: () => {
        lab.clicks += 1;
      },
    },
    expected: { dom: true, inject: true },
  },
  {
    id: "custom-input",
    title: "自定义输入组件（失焦才提交）",
    strategies: ["dom", "inject"],
    reset: () => {
      lab.custom = "";
    },
    read: () => lab.custom,
    run: {
      dom: () => nativeSetValue(element("sc3-input") as HTMLInputElement, "来自 DOM"),
      inject: () => {
        lab.custom = "来自注入";
      },
    },
    expected: { dom: false, inject: true },
  },
  {
    id: "custom-select",
    title: "自定义下拉（非原生 select）",
    strategies: ["dom", "inject", "method"],
    reset: () => {
      lab.priority = "";
    },
    read: () => lab.priority,
    run: {
      dom: () => {
        // 把它当成原生 select 去赋值 + 派发 change —— 对 div 无效
        const trigger = element("sc4-trigger") as HTMLElement & { value?: string };
        trigger.value = "高";
        trigger.dispatchEvent(new Event("change", { bubbles: true }));
      },
      inject: () => {
        lab.priority = "高";
      },
      method: () => {
        controls.choosePriority?.("高");
      },
    },
    expected: { dom: false, inject: true, method: true },
  },
  {
    id: "enter-submit",
    title: "回车提交（@keydown.enter）",
    strategies: ["dom", "inject"],
    reset: () => {
      lab.enters = 0;
    },
    read: () => lab.enters,
    run: {
      dom: () =>
        element("sc5-input").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
      inject: () => {
        lab.enters += 1;
      },
    },
    expected: { dom: true, inject: true },
  },
  {
    id: "store",
    title: "状态在独立 store 里",
    strategies: ["dom", "inject"],
    reset: () => {
      counterStore.count = 0;
    },
    read: () => counterStore.count,
    run: {
      dom: () => {
        // 最接近的"DOM 模拟"：把显示的数字改掉（但 store 不知道）
        element("sc6-count").textContent = "999";
      },
      inject: () => incrementStore(),
    },
    expected: { dom: false, inject: true },
  },
  {
    id: "contenteditable",
    title: "contenteditable 备注",
    strategies: ["dom", "inject"],
    reset: () => {
      lab.note = "";
    },
    read: () => lab.note,
    run: {
      dom: () => {
        const note = element("sc7-note") as HTMLElement;
        note.textContent = "来自 DOM";
        note.dispatchEvent(new Event("input", { bubbles: true }));
      },
      inject: () => {
        lab.note = "来自注入";
      },
    },
    expected: { dom: true, inject: true },
  },
];

export interface CellResult {
  strategy: Strategy;
  changed: boolean;
  expected: boolean | undefined;
  pass: boolean;
}

export interface RowResult {
  id: string;
  title: string;
  cells: CellResult[];
}

/** 跑一个格子：重置 → 记录前值 → 触发 → 看状态是否真的变了 */
export function runCell(scenario: Scenario, strategy: Strategy): CellResult {
  scenario.reset();
  const before = JSON.stringify(scenario.read());
  scenario.run[strategy]?.();
  const changed = JSON.stringify(scenario.read()) !== before;
  const expected = scenario.expected[strategy];
  return { strategy, changed, expected, pass: expected === undefined || expected === changed };
}

export function runMatrix(): RowResult[] {
  return scenarios.map((scenario) => ({
    id: scenario.id,
    title: scenario.title,
    cells: scenario.strategies.map((strategy) => runCell(scenario, strategy)),
  }));
}
