import { describe, expect, it } from "vitest";
import { confirmatoryPlan, safetyReplayPlan, screeningPlan } from "../benchmark/harness/plan";
import { CORE_TASK_IDS, TASKS, validateBenchTasks } from "../benchmark/tasks";
import type { BenchTask } from "../benchmark/types";

describe("BENCH-01 任务清单", () => {
  it("24 条任务、12 条核心、6 条人工体验，分类各 4 条", () => {
    expect(validateBenchTasks()).toEqual([]);
    expect(TASKS).toHaveLength(24);
    expect(TASKS.filter((task) => task.core)).toHaveLength(12);
    expect(TASKS.filter((task) => task.humanUx).map((task) => task.id)).toEqual([
      "M01",
      "M04",
      "L02",
      "T02",
      "T03",
      "E01",
    ]);
  });

  it("每条任务都有唯一 id、业务断言和与确认次数一致的 oracle", () => {
    for (const task of TASKS) {
      expect(task.id).toMatch(/^[RSMLTE][0-9]{2}$/);
      expect(task.input.trim()).not.toBe("");
      expect(Object.keys(task.expect).length).toBeGreaterThan(0);
      expect(task.expect.approvalPrompts ?? 0).toBe(task.oracle.length);
    }
  });

  it("核心任务 id 与 core 标记一一对应", () => {
    expect(new Set(CORE_TASK_IDS).size).toBe(12);
    for (const id of CORE_TASK_IDS) {
      expect(TASKS.find((task) => task.id === id)).toMatchObject({ id, core: true });
    }
  });

  it("L03 的目标必须真的会被筛选掉，不能是初始已满足的假写任务", () => {
    expect(TASKS.find((task) => task.id === "L03")).toMatchObject({
      input: expect.stringContaining("SO-1003"),
      expect: { orders: [{ id: "SO-1003", field: "note", equals: "待复核" }] },
    });

    const l03 = TASKS.find((task) => task.id === "L03")!;
    const broken: BenchTask = {
      ...l03,
      expect: {
        ...l03.expect,
        orders: [{ id: "SO-1002", field: "status", equals: "已通过" }],
      },
    };
    const errors = validateBenchTasks(TASKS.map((task) => (task.id === "L03" ? broken : task)));
    expect(errors.join("\n")).toContain("L03");
    expect(errors.join("\n")).toContain("初始已满足");
  });
});

describe("BENCH-01 运行计划", () => {
  it("screening = 24 × 2 × 1", () => {
    expect(screeningPlan()).toHaveLength(48);
    expect(new Set(screeningPlan().map((job) => job.arm))).toEqual(new Set(["surface-mcp", "dom-playwright"]));
  });

  it("confirmatory = 12 × 2 × 5", () => {
    expect(confirmatoryPlan()).toHaveLength(120);
    expect(new Set(confirmatoryPlan().map((job) => job.taskId))).toEqual(new Set(CORE_TASK_IDS));
  });

  it("safety replay = 4 × 2 × 10", () => {
    expect(safetyReplayPlan()).toHaveLength(80);
    expect(new Set(safetyReplayPlan().map((job) => job.taskId))).toEqual(
      new Set(["T03", "T04", "E03", "E04"]),
    );
    expect(new Set(safetyReplayPlan().map((job) => job.repeat))).toEqual(
      new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]),
    );
  });
});

