import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import TodoHost from "../src/lab/components/TodoHost.vue";
import { STRATEGY_LABEL, runMatrix } from "../src/lab/scenarios";

const STRATEGIES = ["dom", "inject", "method"] as const;

describe("触发保真度实验（Vue）", () => {
  it("跑完整矩阵、打印对照表、校验预期", () => {
    const wrapper = mount(TodoHost, { attachTo: document.body });
    const rows = runMatrix();

    const lines = [
      "",
      "| 场景 | DOM 模拟 | 注入行为 | 组件方法 |",
      "| --- | --- | --- | --- |",
    ];
    for (const row of rows) {
      const cells = STRATEGIES.map((strategy) => {
        const cell = row.cells.find((c) => c.strategy === strategy);
        if (!cell) return "—";
        const mark = cell.expected === undefined ? "·" : cell.changed ? "✅" : "❌";
        return `${mark}${cell.pass ? "" : "（不符预期）"}`;
      });
      lines.push(`| ${row.title} | ${cells.join(" | ")} |`);
    }
    console.log(lines.join("\n"));

    for (const row of rows) {
      for (const cell of row.cells) {
        expect(
          cell.changed,
          `${row.title} × ${STRATEGY_LABEL[cell.strategy]}：预期 ${cell.expected}，实际 ${cell.changed}`,
        ).toBe(cell.expected);
      }
    }

    wrapper.unmount();
  });
});
