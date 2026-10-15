import { describe, expect, it } from "vitest";
// @ts-expect-error —— 纯 JS 的量化脚本，无类型声明（它就是一把尺子，不是框架代码）
import { measureMigration } from "../scripts/measure-migration.mjs";

interface Measurement {
  business: {
    totalFiles: number;
    changedFiles: number;
    changed: { path: string; codeAdded: number; declarationsAdded: number }[];
    unchanged: string[];
    added: number;
    removed: number;
    codeAdded: number;
    declarationsAdded: number;
  };
  entry: { codeAdded: number; declarationsAdded: number };
  newFiles: { path: string }[];
  wiringDeclarations: number;
}

const result = measureMigration() as Measurement;

// 把「迁移成本」钉成回归测试。
//
// 这些数字一旦涨上去，要么是框架变啰嗦了，要么是这套演练偷偷加了没必要的改造 ——
// 两种都值得在 CI 上拦下来（顺便也是给用户的**可信数字**，不是口头承诺）。
describe("迁移成本（量化并钉住）", () => {
  it("业务文件 13 个，只有 2 个被改动", () => {
    expect(result.business.totalFiles).toBe(13);
    expect(result.business.changedFiles).toBe(2);
    expect(result.business.changed.map((entry) => entry.path).sort()).toEqual([
      "legacy/components/OrderTable.vue",
      "legacy/components/OrderToolbar.vue",
    ]);
  });

  it("store / 组件库 / 数据层：逐字节零改动（脚本按内容比对得出）", () => {
    const untouched = [
      "legacy/stores/orderStore.ts",
      "legacy/stores/activityStore.ts",
      "legacy/data/orders.ts",
      "legacy/components/ui/PEButton.vue",
      "legacy/components/ui/PEIconButton.vue",
      "legacy/components/ui/PEInput.vue",
      "legacy/components/ui/PESelect.vue",
      "legacy/components/PageHeader.vue",
      "legacy/components/OrderStats.vue",
      "legacy/components/ActivityLog.vue",
      "legacy/components/OrderWorkspace.vue",
    ];
    for (const file of untouched) expect(result.business.unchanged, file).toContain(file);
    expect(result.business.unchanged).toHaveLength(11);
  });

  it("整个迁移就是 7 个声明点（业务）+ 1 个（接线），净代码不到 70 行", () => {
    expect(result.business.declarationsAdded).toBe(7);
    expect(result.wiringDeclarations).toBe(1);
    expect(result.business.codeAdded + result.entry.codeAdded).toBeLessThanOrEqual(70);
  });

  it("agent 入口落在 demo/（新增代码），没有被算进业务改造", () => {
    const added = result.newFiles.map((file) => file.path);
    expect(added).toContain("demo/App.vue");
    expect(added).toContain("demo/expose.ts");
    expect(result.business.changed.map((entry) => entry.path)).not.toContain("demo/App.vue");
  });
});
