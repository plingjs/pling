import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createExecutor, createPolicy, createRegistry, describeDiff } from "@plingjs/core";
import { createAgentRuntime, createReplayLlm, resolveAgentConfig, toActivityRows } from "@plingjs/agent";
import { createPling } from "@plingjs/vue";
import TodoApp from "../src/components/TodoApp.vue";

/**
 * S3 · 变更证据：一次动作**执行前后**的快照差异。
 *
 * 019 的业务与 018 **逐字节相同**（只换了 localStorage 的 key；这一版是框架能力，业务不用改）——
 * 变的是每次成功回执里多了一段 `changed`，以及「运行」里多了一句「变更：…」。
 *
 * 这组用例钉的是四件**必须在真实页面上成立**的事：
 *   1. 改了一行 → 说得出是哪一行的哪个字段；
 *   2. 删了一行 → 说得出删的是谁（行数据 + 动作清单一起少）；
 *   3. **顺序变了** → 字段一个都没变，光比字段是看不出来的（018 拖拽场景）；
 *   4. 什么都没变 → 如实说「没观察到变化」，而不是回一句光秃秃的 ok。
 */
function setup() {
  localStorage.clear();
  const registry = createRegistry();
  const pi = createPling({ ui: { locale: "zh-CN" }, derive: true, onWarn: () => {}, registry });
  const wrapper = mount(TodoApp, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  const executor = createExecutor({
    registry,
    policy: createPolicy(async () => true),
    // 执行流水线取 after 快照前要等 DOM 落地：v-for / v-if 是下一 tick 才生效的
    settle: async () => {
      await nextTick();
    },
  });
  return { pi, wrapper, executor };
}

const okResult = (out: Awaited<ReturnType<ReturnType<typeof setup>["executor"]["execute"]>>) =>
  (out as { result: { ok: true; changed?: import("@plingjs/core").SnapshotDiff; warning?: string } }).result;

describe("020 · 自动派生动作的变更证据", () => {
  it("勾选一行 → 说出是「哪一行的哪个字段」变了", async () => {
    const { executor } = setup();
    const result = okResult(await executor.execute("toggle@t4", "{}"));

    expect(result.changed!.observed).toBe(true);
    expect(result.changed!.records!.updated).toEqual([{ id: "t4", fields: ["已完成"] }]);
    expect(describeDiff(result.changed!)).toBe("改了 1 条（t4 的 已完成）");
    expect(result.warning).toBeUndefined();
  });

  it("删掉一行 → 行数据与动作清单一起少，总数也报出来", async () => {
    const { executor } = setup();
    const result = okResult(await executor.execute("remove@t4", "{}"));

    expect(result.changed!.records!.removed).toEqual(["t4"]);
    expect(result.changed!.records!.total).toEqual({ from: 6, to: 5 });
    // 这一行的 toggle@t4 / edit@t4 / priority@t4 也跟着不可用了 —— 变动是全链路的
    expect(result.changed!.actions!.removed).toContain("toggle@t4");
  });

  it("顺序变了：字段一个都没动，只有位置换了 —— 拖拽场景不能报「无变化」", async () => {
    const { executor } = setup();
    const result = okResult(await executor.execute("reorder", JSON.stringify({ item: "t4", position: 1 })));

    expect(result.changed!.records!.reordered).toBe(true);
    expect(result.changed!.records!.updated).toEqual([]);
    expect(result.changed!.records!.added).toEqual([]);
    expect(describeDiff(result.changed!)).toBe("顺序变了");
  });

  it("点了「全部」但本来就在「全部」→ observed 为 false，并如实告警", async () => {
    const { executor } = setup();
    const result = okResult(await executor.execute("filter_all", "{}"));

    expect(result.changed!.observed).toBe(false);
    expect(result.warning).toContain("No change was observed between snapshots");
  });

  it("筛选真的换了 → 只报「哪些行不见了」，不报一整页动作 id 的流水", async () => {
    const { executor } = setup();
    const result = okResult(await executor.execute("filter_completed", "{}"));

    // 6 条里 2 条已完成：列表只剩这两条，其余 4 条的记录消失
    expect(result.changed!.records!.removed).toEqual(["t1", "t3", "t4", "t5"]);
    // 动作清单确实变了很多（成批的行内动作），但描述里只给数量 + 前几个，不刷屏
    expect(describeDiff(result.changed!)).toContain("个动作不可用 / 消失");
    expect(describeDiff(result.changed!).length).toBeLessThan(200);
  });
});

describe("变更证据：走一遍真实会话，「运行」里看得见", () => {
  it("一句话 → 勾掉一行 → 账本那一步的详情是「变更：改了 1 条（t4 的 已完成）」", async () => {
    localStorage.clear();
    const pi = createPling({ ui: { locale: "zh-CN" }, derive: true, onWarn: () => {} });
    const wrapper = mount(TodoApp, { attachTo: document.body, global: { plugins: [pi.plugin] } });
    const runtime = createAgentRuntime({
      registry: pi.registry,
      config: resolveAgentConfig({ config: { baseUrl: "/llm/v1", model: "replay-model" } }),
      llm: createReplayLlm([
        { calls: [{ tool: "toggle", args: { record: "t4" } }] },
        { content: "已经把「给猫买猫粮」标记完成。" },
      ]),
    });

    const answer = await runtime.session.send("把「给猫买猫粮」标记完成");
    expect(answer).toContain("标记完成");

    const rows = toActivityRows(runtime.session.events());
    expect(rows[0]).toMatchObject({ id: "toggle@t4", status: "ok" });
    expect(rows[0]!.detail).toContain("变更：改了 1 条（t4 的 已完成）");
    expect(wrapper.findAll("li.item.is-done")).toHaveLength(3);
  });
});
