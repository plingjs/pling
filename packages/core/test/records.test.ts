import { describe, expect, it, vi } from "vitest";
import { createRegistry, DEFAULT_RECORD_LIMITS } from "../src/registry";

/**
 * record（记录 / 行数据）：`v-for` 的每一行成为可读的一等公民。
 *
 * 它是**读**：只往快照里加字段，不产生任何可执行动作 ——
 * 「未注册不兜底」说的是动作，不是数据。
 */
describe("记录：行数据进快照", () => {
  it("声明了就出现在快照里，带字段与来源", () => {
    const registry = createRegistry();
    registry.declareRecord({
      id: "SO-1001",
      label: "订单 SO-1001",
      fields: { 客户: "华远科技", 金额: 3200, 状态: "待审批" },
    });

    const snapshot = registry.snapshot();
    expect(snapshot.records).toEqual([
      {
        id: "SO-1001",
        label: "订单 SO-1001",
        fields: { 客户: "华远科技", 金额: 3200, 状态: "待审批" },
        scope: undefined,
        source: "declared",
      },
    ]);
    expect(snapshot.recordsTotal).toBe(1);
  });

  it("字段是有界序列化的：长字符串截断、字段过多折叠（读一眼就够，不是搬数据库）", () => {
    const registry = createRegistry();
    const many: Record<string, unknown> = {};
    for (let index = 0; index < 20; index += 1) many[`f${index}`] = index;
    registry.declareRecord({
      id: "r1",
      fields: { 备注: "长".repeat(500), ...many, 函数: () => 1, 空: undefined },
    });

    const fields = registry.snapshot().records[0]!.fields;
    expect((fields.备注 as string).length).toBe(DEFAULT_RECORD_LIMITS.fields.maxString! + 1); // 结尾一个「…」
    expect(fields.函数).toBeUndefined();
    expect(fields.空).toBeUndefined();
    expect(Object.keys(fields).length).toBeLessThanOrEqual(DEFAULT_RECORD_LIMITS.fields.maxKeys! + 1); // +1 是「…」
  });

  it("条数上限：列表截断，总数照实报（模型不会以为「就这些」）", () => {
    const registry = createRegistry({ recordLimits: { maxRecords: 3 } });
    for (let index = 1; index <= 10; index += 1) registry.declareRecord({ id: `SO-100${index}`, fields: { i: index } });

    const snapshot = registry.snapshot();
    expect(snapshot.records.map((record) => record.id)).toEqual(["SO-1001", "SO-1002", "SO-1003"]);
    expect(snapshot.recordsTotal).toBe(10);
  });

  it("作用域：区域不活跃 → 这行数据不进快照，但计入总数；激活后进来", () => {
    const registry = createRegistry();
    registry.declareRecord({ id: "r1", scope: "orders", fields: { a: 1 } });

    let snapshot = registry.snapshot();
    expect(snapshot.records).toEqual([]);
    expect(snapshot.recordsTotal).toBe(1);

    registry.setActiveScopes(["orders"]);
    snapshot = registry.snapshot();
    expect(snapshot.records.map((record) => record.id)).toEqual(["r1"]);
    expect(snapshot.records[0]!.scope).toBe("orders");
  });

  it("重复 id：先到先得；注销只删得掉自己那一条", () => {
    const registry = createRegistry();
    registry.declareRecord({ id: "dup", fields: { 谁: "先来的" } });
    const unbindSecond = registry.declareRecord({ id: "dup", fields: { 谁: "后来的" } });
    const unbindFirst = registry.declareRecord({ id: "other", fields: {} });

    expect(registry.snapshot().records[0]!.fields.谁).toBe("先来的");
    unbindSecond();
    expect(registry.snapshot().records[0]!.fields.谁).toBe("先来的"); // 后来的没登记过，注销它不该动到先来的
    unbindFirst();
    expect(registry.snapshot().records.map((record) => record.id)).toEqual(["dup"]);
  });

  it("字段读不出来也不能把快照搞崩（一行的 getter 抛异常只影响这一行）", () => {
    const registry = createRegistry();
    const boom: Record<string, unknown> = {};
    Object.defineProperty(boom, "坏字段", {
      enumerable: true,
      get() {
        throw new Error("读不动");
      },
    });
    registry.declareRecord({ id: "r1", fields: boom });

    expect(() => registry.snapshot()).not.toThrow();
    expect(registry.snapshot().records[0]!.fields).toEqual({ "（读取失败）": "读不动" });
  });

  it("声明 / 注销都会通知（面板与快照跟着刷新）", () => {
    const registry = createRegistry();
    const onChange = vi.fn();
    registry.onChange(onChange);

    const unbind = registry.declareRecord({ id: "r1", fields: {} });
    expect(onChange).toHaveBeenCalledTimes(1);
    unbind();
    expect(onChange).toHaveBeenCalledTimes(2);
  });
});
