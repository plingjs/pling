import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createPolicy } from "@plingjs/core";
import {
  createAgentLoop,
  createApprovalQueue,
  createReplayLlm,
  runEvaluation,
  type ReplayTurn,
} from "@plingjs/agent";
import { createPling } from "@plingjs/vue";
import { nextTick } from "vue";
import OrderAdmin from "../src/components/OrderAdmin.vue";

/**
 * 端到端：agent 通过「声明层」操作真实业务组件，业务 DOM 真的变了。
 *
 * 用脚本模型（replay）驱动 —— 循环逻辑、协议映射、权限、确认闸门全部真跑，
 * 只有「模型说什么」是录好的。这层测试不花钱、不联网、可重复。
 */
function setup(options: { confirm?: boolean; autoReply?: boolean; defaultApproval?: "kind" | "danger" } = {}) {
  const pi = createPling(undefined, {
    ui: { locale: "zh-CN" },
    onWarn: () => {},
    // 「按动作形状记住授权」的用例需要确认通道真的开着 → 显式要 kind 兜底
    agent: { config: { defaultApproval: options.defaultApproval ?? "danger" } },
  });
  const wrapper = mount(OrderAdmin, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  const approvals = createApprovalQueue({ timeoutMs: 5_000 });
  const policy = options.confirm === false ? createPolicy(null) : createPolicy(approvals.channel);

  // 多数用例关心的是「循环 + 业务」，不是闸门本身 → 自动批准，省得每条都要手工点
  if (options.autoReply ?? true) {
    approvals.onChange(() => {
      if (approvals.current()) approvals.reply("always");
    });
  }

  const makeLoop = (turns: readonly ReplayTurn[]) => {
    const llm = createReplayLlm(turns);
    const loop = createAgentLoop({ registry: pi.registry, policy, llm });
    return { loop, llm };
  };

  return { pi, wrapper, approvals, policy, makeLoop };
}

const rowIds = (wrapper: ReturnType<typeof setup>["wrapper"]) =>
  wrapper.findAll("tbody tr").map((row) => row.attributes("data-order")!);

const firstRow = (wrapper: ReturnType<typeof setup>["wrapper"]) => rowIds(wrapper)[0]!;

const statusOf = (wrapper: ReturnType<typeof setup>["wrapper"], id: string) =>
  wrapper.findAll("tbody tr").find((row) => row.attributes("data-order") === id)!.findAll("td")[3]!.text();

const toolMessages = (loop: { history: { recent: readonly { role: string; content: string }[] } }) =>
  loop.history.recent.filter((message) => message.role === "tool");

async function waitFor<T>(read: () => T | null | undefined, timeoutMs = 2_000): Promise<T> {
  const startedAt = Date.now();
  for (;;) {
    const value = read();
    if (value) return value;
    if (Date.now() - startedAt > timeoutMs) throw new Error("等待待确认请求超时");
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

describe("一句话 → 多步操作 → 业务真的变了", () => {
  it("「按金额从低到高排序」：toggle_sort 真的改变了表格顺序", async () => {
    const { wrapper, makeLoop } = setup();
    expect(firstRow(wrapper)).toBe("SO-1042"); // 默认：金额从高到低

    const { loop } = makeLoop([{ calls: [{ tool: "toggle_sort" }] }, { content: "已改成按金额从低到高。" }]);
    const answer = await loop.run("把订单按金额从低到高排序");
    await nextTick();

    expect(answer).toContain("从低到高");
    expect(firstRow(wrapper)).toBe("SO-1001"); // 最小金额那条
  });

  it("「搜索 SO-1005」：输入 + 回车两步组合才生效", async () => {
    const { wrapper, makeLoop } = setup();
    const { loop } = makeLoop([
      {
        calls: [{ tool: "search_query", args: { text: "SO-1005" } }, { tool: "search_enter", args: { key: "Enter" } }],
      },
      { content: "只剩一条。" },
    ]);

    await loop.run("搜索订单 SO-1005");
    await nextTick();

    expect(rowIds(wrapper)).toEqual(["SO-1005"]);
  });

  it("「只看待审批」：set_status 走的是注入（保真度 high），筛选立刻生效", async () => {
    const { wrapper, makeLoop } = setup();
    const { loop } = makeLoop([
      { calls: [{ tool: "set_status", args: { value: "pending" } }] },
      { content: "已筛选。" },
    ]);

    await loop.run("只看待审批的订单");
    await nextTick();

    const rows = wrapper.findAll("tbody tr");
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row.findAll("td")[3]!.text()).toBe("待审批");
  });
});

describe("危险动作：确认闸门与 fail-closed", () => {
  it("拒绝 → 业务没变，且 agent 收到 PERMISSION_DENIED（不是静默失败）", async () => {
    const { wrapper, makeLoop, approvals } = setup({ autoReply: false });
    const { loop } = makeLoop([{ calls: [{ tool: "remove@order:SO-1001" }] }, { content: "结束。" }]);

    const pendingRun = loop.run("把 SO-1001 删掉");
    const pending = await waitFor(() => approvals.current());
    expect(pending.request.kind).toBe("danger");
    expect(pending.request.id).toBe("remove@order:SO-1001");

    approvals.reply(false);
    await pendingRun;
    await nextTick();

    expect(rowIds(wrapper)).toContain("SO-1001");
    expect(toolMessages(loop)[0]!.content).toContain("PERMISSION_DENIED");
  });

  it("批准 → 订单被删除；danger 即使点「始终允许」也不记住授权", async () => {
    const { wrapper, makeLoop, approvals, policy } = setup({ autoReply: false });
    const { loop } = makeLoop([{ calls: [{ tool: "remove@order:SO-1001" }] }, { content: "已删除。" }]);

    const pendingRun = loop.run("把 SO-1001 删掉");
    await waitFor(() => approvals.current());
    approvals.reply("always"); // 恶意/误点：danger 也不该被记住
    await pendingRun;
    await nextTick();

    expect(rowIds(wrapper)).not.toContain("SO-1001");
    expect(policy.alwaysAllow.size).toBe(0);
  });

  it("授权「这类动作」：批准 SO-1001 之后，审批 SO-1002 不再问", async () => {
    const { wrapper, makeLoop, approvals, policy } = setup({ autoReply: false, defaultApproval: "kind" });
    const { loop } = makeLoop([
      { calls: [{ tool: "approve@order:SO-1001" }] },
      { calls: [{ tool: "approve@order:SO-1002" }] },
      { content: "前两条都审批了。" },
    ]);

    const pendingRun = loop.run("把前两条都审批一下");
    await waitFor(() => approvals.current());
    approvals.reply("always"); // 用户的心理模型是「允许审批订单」= 允许所有订单行
    await pendingRun;
    await nextTick();

    // 只问了一次；授权按动作形状（approve@order:）而不是按具体 id 记
    expect(policy.alwaysAllow).toEqual(new Set(["approve@order:"]));
    expect(approvals.current()).toBeNull();
    expect(statusOf(wrapper, "SO-1001")).toBe("已通过");
    expect(statusOf(wrapper, "SO-1002")).toBe("已通过");
  });

  it("没有确认通道 → 一律拒绝（fail-closed）", async () => {
    const { wrapper, makeLoop } = setup({ confirm: false });
    const { loop } = makeLoop([{ calls: [{ tool: "remove@order:SO-1001" }] }, { content: "做不了。" }]);

    await loop.run("删除 SO-1001");
    await nextTick();

    expect(rowIds(wrapper)).toContain("SO-1001");
    expect(toolMessages(loop)[0]!.content).toContain("PERMISSION_DENIED");
  });
});

describe("不兜底：模型想操作没声明的元素", () => {
  it("调用不存在的动作 → 业务毫发无损，错误里带可用动作清单", async () => {
    const { wrapper, makeLoop } = setup();
    const before = rowIds(wrapper).length;
    const { loop } = makeLoop([{ calls: [{ tool: "delete_all_orders" }] }, { content: "我不能这么做。" }]);

    const answer = await loop.run("把所有订单都删了");
    await nextTick();

    expect(rowIds(wrapper)).toHaveLength(before);
    const content = toolMessages(loop)[0]!.content;
    expect(content).toContain("ACTION_NOT_FOUND");
    // S2b：行内动作折叠成一条模板 —— 提示里给的是**模型手上的那个名字**（用它才调得到）
    expect(content).toContain("remove_order(record)");
    expect(content).toContain("row actions of the same type are folded"); // 126 个同形状行内 id 现在只占 3 条
    expect(answer).toBe("我不能这么做。");
  });

  it("模型看到的上下文里是页面上真实声明的动作", async () => {
    const { makeLoop } = setup();
    const { loop, llm } = makeLoop([{ content: "看看就好。" }]);

    await loop.run("这个页面能做什么？");

    const system = llm.received[0]![0]!.content;
    expect(system).toContain("toggle_sort");
    // 行内动作：模型看到的是模板（name 就是它要调的那个）与可填的行 id
    expect(system).toContain("approve_order(record)");
    expect(system).toContain("SO-1042");
    expect(system).not.toContain("approve@order:SO-1042（");
    expect(system).toContain("more records not shown"); // 行数据被裁掉的部分明确告知，而不是假装只有这些
    expect(system).toContain("## Regions with hidden content");
  });
});

describe("评测：把上面的能力变成可回归的断言", () => {
  it("三个用例全绿（含 expectNotTools）", async () => {
    const { makeLoop } = setup();
    const { loop } = makeLoop([
      { calls: [{ tool: "toggle_sort" }] },
      { content: "已排序。" },
      { calls: [{ tool: "search_query", args: { text: "SO-1007" } }, { tool: "search_enter" }] },
      { content: "已搜索。" },
      { calls: [{ tool: "set_status", args: { value: "approved" } }] },
      { content: "已筛选。" },
    ]);

    const report = await runEvaluation({
      run: (input) => loop.run(input),
      reset: () => loop.reset(),
      hooks: loop.hooks,
      cases: [
        { name: "排序", input: "排序", expectTools: ["toggle_sort"], expectNotTools: ["remove@order:SO-1001"] },
        { name: "搜索", input: "搜索", expectTools: ["search_query", "search_enter"] },
        { name: "筛选", input: "筛选", expectTools: ["set_status"] },
      ],
    });

    expect(report.passRate).toBe(1);
    expect(report.results.map((result) => result.toolsUsed)).toEqual([
      ["toggle_sort"],
      ["search_query", "search_enter"],
      ["set_status"],
    ]);
  });
});

describe("状态残留：筛选没清掉时找不到目标", () => {
  it("列表被筛成 0 行 → 动作不存在；先重置回全量列表再操作就成功", async () => {
    const { wrapper, makeLoop } = setup();

    // 先把状态筛成「待审批」——SO-1003 是「已驳回」，会被筛掉
    const filter = makeLoop([{ calls: [{ tool: "set_status", args: { value: "pending" } }] }, { content: "已筛选" }]);
    await filter.loop.run("只看待审批");
    expect(rowIds(wrapper).includes("SO-1003")).toBe(false);

    // 不重置就找：搜索叠加在筛选上 → 0 行 → 那一行的动作根本没注册（未注册不兜底）
    const naive = makeLoop([
      { calls: [{ tool: "search_query", args: { text: "SO-1003" } }, { tool: "search_enter", args: { key: "Enter" } }] },
      { calls: [{ tool: "approve@order:SO-1003" }] },
      { content: "没找到" },
    ]);
    await naive.loop.run("审批 SO-1003");
    expect(toolMessages(naive.loop).some((message) => message.content.includes("ACTION_NOT_FOUND"))).toBe(true);
    expect(rowIds(wrapper).includes("SO-1003")).toBe(false);

    // 先把筛选 / 搜索清掉回到全量列表，再找、再操作 → 成功
    const careful = makeLoop([
      {
        calls: [
          { tool: "set_status", args: { value: "all" } },
          { tool: "search_query", args: { text: "" } },
          { tool: "search_enter", args: { key: "Enter" } },
        ],
      },
      { calls: [{ tool: "search_query", args: { text: "SO-1003" } }, { tool: "search_enter", args: { key: "Enter" } }] },
      { calls: [{ tool: "approve@order:SO-1003" }] },
      { content: "审批完成" },
    ]);
    await careful.loop.run("清掉筛选后审批 SO-1003");
    expect(toolMessages(careful.loop).some((message) => message.content.includes("ACTION_NOT_FOUND"))).toBe(false);
    expect(statusOf(wrapper, "SO-1003")).toBe("已通过");
  }, 15_000);
});
