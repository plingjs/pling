import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createPolicy, createRegistry, type ConfirmRequest } from "@plingjs/core";
import { createAgentLoop, createReplayLlm, type ReplayTurn } from "@plingjs/agent";
import { createPling } from "@plingjs/vue";
import { nextTick } from "vue";
import OrderAdmin from "../src/components/OrderAdmin.vue";
import { DEFAULT_NOTE, applyInput } from "../demo/replay-args";

/**
 * 复合动作（S6a）在**真实业务页面**上跑。
 *
 * 前面的 022 已经证过：一条动作执行完要等页面停下（settle）再取快照。
 * 这一版把「顺序」从模型手里接过来，所以要证的四件事都在**同一件事**上：
 *
 *   1. **轮数**：同一次业务操作，模型自己拼是 5 轮往返，写成流程是 1 次工具调用；
 *   2. **逐步解析**：`dialog_note` / `dialog_save` 在弹窗打开之前**不存在**，
 *      流程照样能跑完 —— 因为第 N 步的 id 是执行到它跟前才查的；
 *   3. **一次业务操作一份账**：整条流程一份 `changed`，权限只问一次（风险取最严那档）；
 *   4. **失败如实**：中途失败时，前面已生效的步骤不会被说成「什么都没做」。
 */

/**
 * 页面用**和 demo 一样的接线**（见 `demo/main.ts`）：行数据上限调大，
 * 让整张列表都进快照 —— 否则「改了一条排在第 41 位的记录」这份证据根本看不见它，
 * 回执会如实说「没有观察到变化」（框架没错，只是没暴露）。
 */
function setup(options: { maxRecords?: number } = { maxRecords: 60 }) {
  const pi = createPling(createRegistry({ recordLimits: { maxRecords: options.maxRecords ?? 60 } }), {
    ui: { locale: "zh-CN" },
    onWarn: () => {},
  });
  const wrapper = mount(OrderAdmin, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  return { pi, wrapper };
}

type Wrapper = ReturnType<typeof setup>["wrapper"];

const rowsOf = (wrapper: Wrapper): string[] =>
  wrapper.findAll("tbody tr").map((row) => row.attributes("data-order")!);
const noteOf = (wrapper: Wrapper, id: string): string | undefined =>
  wrapper
    .findAll("tbody tr")
    .find((row) => row.attributes("data-order") === id)
    ?.findAll("td")[4]?.text();
const searchValue = (wrapper: Wrapper): string => (wrapper.find('input[placeholder="订单号 / 客户"]').element as HTMLInputElement).value;

const allowAll = createPolicy(async () => true);

describe("业务声明本身：两条流程注册成了什么", () => {
  it("v-tool 的 steps → primitive=flow、清单里带「流程: N 步」、不再有 run", () => {
    const { pi } = setup();
    const view = (id: string) => pi.registry.snapshot().actions.find((action) => action.id === id)!;

    expect(view("fill_note")).toMatchObject({
      primitive: "flow",
      flowSteps: 8,
      kind: "write",
      // 保真度是 high：流程不模拟任何 DOM，编排是开发者写死的（每一步的保真度由那一步自己负责）
      fidelity: "high",
    });
    expect(view("delete_order")).toMatchObject({ primitive: "flow", flowSteps: 6, kind: "danger" });
    // 复合动作没有 run —— 它的实现是 steps（注册结果和声明长得一样）
    expect(pi.registry.get("fill_note")!.run).toBeUndefined();
    // 起点的清单里没有弹窗里的按钮：它们要等弹窗打开才存在（这正是「逐步解析」的原因）
    expect(pi.registry.snapshot().actions.map((action) => action.id)).not.toContain("dialog_save");
  });
});

describe("★ 轮数：一次业务操作 = 1 次工具调用", () => {
  it("「把 SO-1002 的备注改成约吃饭」→ 1 次调用走完 8 步，业务真的变了、页面回到全量", async () => {
    const { pi, wrapper } = setup();
    const llm = createReplayLlm([
      { calls: [{ tool: "fill_note", args: { orderId: "SO-1002", note: "约吃饭" } }] },
      { content: "备注已改好。" },
    ] satisfies ReplayTurn[]);
    const loop = createAgentLoop({ registry: pi.registry, policy: allowAll, llm });

    const answer = await loop.run("把 SO-1002 的备注改成 约吃饭");
    await nextTick();

    expect(answer).toContain("备注");
    // 业务结果：备注写进去了、弹窗关了、搜索框清空了（收尾状态也是流程的一部分）
    expect(noteOf(wrapper, "SO-1002")).toBe("约吃饭");
    expect(wrapper.find(".overlay").exists()).toBe(false);
    expect(searchValue(wrapper)).toBe("");
    expect(rowsOf(wrapper)).toHaveLength(42);

    // 模型的「账」：只有一次工具调用，回执里是一份逐步账本
    const tools = loop.history.recent.filter((message) => message.role === "tool");
    expect(tools).toHaveLength(1);
    const payload = JSON.parse(tools[0]!.content) as { result: { flow: { completed: number; total: number; steps: unknown[] } } };
    expect(payload.result.flow).toMatchObject({ completed: 8, total: 8 });
    expect(payload.result.flow.steps).toHaveLength(8);
  });

  it("★ 对照组：同一件事让 agent 自己拼 → 5 轮往返、5 条工具消息", async () => {
    const { pi, wrapper } = setup();
    const llm = createReplayLlm([
      { calls: [{ tool: "set_status", args: { value: "all" } }, { tool: "search_query", args: { text: "SO-1002" } }, { tool: "search_enter", args: { key: "Enter" } }] },
      { calls: [{ tool: "edit@order:SO-1002" }] },
      { calls: [{ tool: "dialog_note", args: { text: "约吃饭" } }, { tool: "dialog_save" }] },
      { calls: [{ tool: "search_query", args: { text: "" } }, { tool: "search_enter", args: { key: "Enter" } }] },
      { content: "备注已改好。" },
    ] satisfies ReplayTurn[]);
    const loop = createAgentLoop({ registry: pi.registry, policy: allowAll, llm });

    await loop.run("一步步把 SO-1002 的备注改成 约吃饭");
    await nextTick();

    expect(noteOf(wrapper, "SO-1002")).toBe("约吃饭");
    // 结果一样，但模型被调用了 5 次、收到 8 份回执（有几次一轮里发了多个调用）
    // —— 这就是流程要省掉的东西
    expect(llm.received).toHaveLength(5);
    expect(loop.history.recent.filter((message) => message.role === "tool")).toHaveLength(8);
  });

  it("演示脚本里的那两条任务：一条 1 次调用、一条 5 轮（脚本模型按关键词挑）", async () => {
    const { pi, wrapper } = setup();
    const { createScriptedLlm, tasks } = await import("../demo/scripted-llm");
    const flowTask = tasks.find((task) => task.label.includes("一条流程"))!;
    const controlTask = tasks.find((task) => task.label.includes("对照"))!;
    expect(flowTask).toBeTruthy();
    expect(controlTask).toBeTruthy();

    const llm = createScriptedLlm({
      read: () => (pi.registry.snapshot().state.list ?? {}) as Record<string, unknown>,
      readRecords: () => pi.registry.snapshot().records,
    });
    const loop = createAgentLoop({ registry: pi.registry, policy: allowAll, llm });

    await loop.run(flowTask.label);
    await nextTick();
    // 按钮的文案里就写着「约吃饭」—— 脚本模型把它当成用户说的那句话（这是对的：点了这个按钮，
    // 等于把这句话说出去），所以结果就是文案里那个备注
    expect(noteOf(wrapper, "SO-1002")).toBe("约吃饭");
    expect(loop.history.recent.filter((message) => message.role === "tool")).toHaveLength(1);
    expect(searchValue(wrapper)).toBe("");
  });
});

describe("逐步解析：弹窗里的按钮要等弹窗打开", () => {
  it("流程跑到第 4 步才把弹窗打开，第 5/6 步才解析得到 dialog_note / dialog_save", async () => {
    const { pi, wrapper } = setup();
    const llm = createReplayLlm([
      { calls: [{ tool: "fill_note", args: { orderId: "SO-1042", note: "带票据" } }] },
      { content: "好了。" },
    ] satisfies ReplayTurn[]);
    const loop = createAgentLoop({ registry: pi.registry, policy: allowAll, llm });

    await loop.run("把 SO-1042 的备注改成 带票据");
    await nextTick();

    const payload = JSON.parse(loop.history.recent.filter((m) => m.role === "tool")[0]!.content) as {
      result: { flow: { steps: Array<{ id: string; ok: boolean; desc?: string }> } };
    };
    // 逐步账本里能看到它真的走了这几步（id 是替换后的真实 id）
    expect(payload.result.flow.steps.map((step) => step.id)).toEqual([
      "set_status",
      "search_query",
      "search_enter",
      "edit@order:SO-1042",
      "dialog_note",
      "dialog_save",
      "search_query",
      "search_enter",
    ]);
    expect(payload.result.flow.steps.every((step) => step.ok)).toBe(true);
    expect(noteOf(wrapper, "SO-1042")).toBe("带票据");
  });

  it("目标不在列表里 → 停在第 4 步，如实说「做到第几步、哪些已经生效」", async () => {
    const { pi, wrapper } = setup();
    const llm = createReplayLlm([
      { calls: [{ tool: "fill_note", args: { orderId: "SO-9999", note: "写不进去" } }] },
      { content: "没做成。" },
    ] satisfies ReplayTurn[]);
    const loop = createAgentLoop({ registry: pi.registry, policy: allowAll, llm });

    await loop.run("把 SO-9999 的备注改成 写不进去");
    await nextTick();

    const payload = JSON.parse(loop.history.recent.filter((m) => m.role === "tool")[0]!.content) as {
      error: { code: string; message: string };
    };
    expect(payload.error.code).toBe("STEP_FAILED");
    expect(payload.error.message).toContain("failed at step 4/8");
    expect(payload.error.message).toContain("3/8 steps");
    expect(payload.error.message).toContain("already taken effect");
    expect(payload.error.message).toContain("Do not restart from step one");
    // 前三步**真的生效了**：筛选清成 all、搜索框里是 SO-9999（这正是「不许从头再来」的根据）
    expect(searchValue(wrapper)).toBe("SO-9999");
    expect(((pi.registry.snapshot().state.list ?? {}) as { status?: string }).status).toBe("all");
    // 而没做到的部分一律没发生：没有弹窗、备注没被改
    expect(wrapper.find(".overlay").exists()).toBe(false);
    expect(noteOf(wrapper, "SO-9999")).toBeUndefined();
  });
});

describe("一次业务操作一份账：确认与证据都收敛", () => {
  it("整条流程只问一次：确认里是步骤最严的档位 + 这一下会走哪几步", async () => {
    const { pi } = setup();
    pi.registry.setDefaultApproval("kind"); // 让 write 也问（默认只有 danger 问）
    const requests: ConfirmRequest[] = [];
    const policy = createPolicy(async (request) => {
      requests.push(request);
      return true;
    });
    const llm = createReplayLlm([
      { calls: [{ tool: "fill_note", args: { orderId: "SO-1002", note: "约吃饭" } }] },
      { content: "好了。" },
    ] satisfies ReplayTurn[]);
    const loop = createAgentLoop({ registry: pi.registry, policy, llm });

    await loop.run("把 SO-1002 的备注改成 约吃饭");

    // 8 步，但只问了一次
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      id: "fill_note",
      kind: "write",
      args: { orderId: "SO-1002", note: "约吃饭" },
      flow: {
        steps: [
          "set_status",
          "search_query",
          "search_enter",
          "edit@order:{{orderId}}",
          "dialog_note",
          "dialog_save",
          "search_query",
          "search_enter",
        ],
      },
    });
  });

  it("删订单那条是 danger：全流程一次确认，而且不给「总是允许」", async () => {
    const { pi } = setup();
    const requests: ConfirmRequest[] = [];
    const policy = createPolicy(async (request) => {
      requests.push(request);
      return true;
    });
    const llm = createReplayLlm([
      { calls: [{ tool: "delete_order", args: { orderId: "SO-1001" } }] },
      { content: "删完了。" },
    ] satisfies ReplayTurn[]);
    const loop = createAgentLoop({ registry: pi.registry, policy, llm });

    await loop.run("删掉 SO-1001");

    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ id: "delete_order", kind: "danger", approval: "ask-always" });
  });

  it("整条流程只有一份 changed：说的是「这次业务操作改了什么」", async () => {
    const { pi, wrapper } = setup();
    const llm = createReplayLlm([
      { calls: [{ tool: "fill_note", args: { orderId: "SO-1002", note: "约吃饭" } }] },
      { content: "好了。" },
    ] satisfies ReplayTurn[]);
    const loop = createAgentLoop({ registry: pi.registry, policy: allowAll, llm });

    await loop.run("把 SO-1002 的备注改成 约吃饭");

    const payload = JSON.parse(loop.history.recent.filter((m) => m.role === "tool")[0]!.content) as {
      result: { changed: { observed: boolean; records: { updated: Array<{ id: string; fields: string[] }> } } };
    };
    expect(payload.result.changed.observed).toBe(true);
    // 字段名就是 `v-record` 登记进来的那个键（`v-record="order"` → 字段名取自订单对象）
    expect(payload.result.changed.records.updated).toEqual([{ id: "SO-1002", fields: ["note"] }]);
    // 证据里说的就是页面上看到的
    expect(noteOf(wrapper, "SO-1002")).toBe("约吃饭");
  });

  it("★ 记录没进快照时：证据如实说「没观察到变化」，但业务**真的变了**（不许因此否认成功）", async () => {
    // 默认上限 30 行，而 SO-1002 按金额排在 41 位 —— 它不在快照里。
    const { pi, wrapper } = setup({ maxRecords: 30 });
    const llm = createReplayLlm([
      { calls: [{ tool: "fill_note", args: { orderId: "SO-1002", note: "约吃饭" } }] },
      { content: "好了。" },
    ] satisfies ReplayTurn[]);
    const loop = createAgentLoop({ registry: pi.registry, policy: allowAll, llm });

    await loop.run("把 SO-1002 的备注改成 约吃饭");

    const payload = JSON.parse(loop.history.recent.filter((m) => m.role === "tool")[0]!.content) as {
      result: { ok: boolean; changed: { observed: boolean }; warning?: string };
    };
    expect(payload.result.ok).toBe(true);
    expect(payload.result.changed.observed).toBe(false);
    expect(payload.result.warning).toContain("No change was observed between snapshots");
    // 关键：业务**确实做到了**。框架如实说「我看不见」，而不是说「没做成」——
    // 模型据此该做的是「看一眼页面」，不是重做一遍。
    expect(noteOf(wrapper, "SO-1002")).toBe("约吃饭");
  });

  it("拒绝确认 → 页面一动不动（拒绝发生在第一步之前）", async () => {
    const { pi, wrapper } = setup();
    // 让 write 也要问（默认只有 danger 问 —— 见 resolveApproval 的 fail-closed 档位）
    pi.registry.setDefaultApproval("kind");
    const llm = createReplayLlm([
      { calls: [{ tool: "fill_note", args: { orderId: "SO-1002", note: "约吃饭" } }] },
      { content: "好。" },
    ] satisfies ReplayTurn[]);
    const loop = createAgentLoop({ registry: pi.registry, policy: createPolicy(async () => false), llm });

    await loop.run("把 SO-1002 的备注改成 约吃饭");
    await nextTick();

    expect(noteOf(wrapper, "SO-1002")).toBe("—");
    // 搜索也没被碰过（第一步都没走）
    expect(searchValue(wrapper)).toBe("");
    const payload = JSON.parse(loop.history.recent.filter((m) => m.role === "tool")[0]!.content) as {
      error: { code: string };
    };
    expect(payload.error.code).toBe("PERMISSION_DENIED");
  });
});

describe("演示脚本：用户说什么就做什么（参数替换）", () => {
  it("「SO-1042 备注改为 约吃饭」→ 流程改的是 SO-1042，备注是「约吃饭」", async () => {
    const { pi, wrapper } = setup();
    const scripted = applyInput(
      [
        { calls: [{ tool: "fill_note", args: { orderId: "SO-1002", note: DEFAULT_NOTE } }] },
        { content: "好了。" },
      ] satisfies ReplayTurn[],
      "SO-1042 备注改为 约吃饭",
    );
    const llm = createReplayLlm(scripted);
    const loop = createAgentLoop({ registry: pi.registry, policy: allowAll, llm });

    await loop.run("SO-1042 备注改为 约吃饭");
    await nextTick();

    expect(noteOf(wrapper, "SO-1042")).toBe("约吃饭");
    // 写死的那条一个字都不该动
    expect(noteOf(wrapper, "SO-1002")).toBe("—");
  });
});
