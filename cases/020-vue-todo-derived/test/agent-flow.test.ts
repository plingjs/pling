import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createPolicy } from "@plingjs/core";
import {
  autoApprove,
  createAgentLoop,
  createApprovalQueue,
  createReplayLlm,
  type ReplayTurn,
} from "@plingjs/agent";
import { createPling } from "@plingjs/vue";
import TodoApp from "../src/components/TodoApp.vue";

/**
 * 端到端：**一句话 → 连续几步操作 → 业务真的变了**。
 *
 * 用脚本模型（replay）驱动：循环、上下文组装、协议映射（id ↔ function name）、
 * 权限、闸门、错误回填全都是真跑的，只有「模型说了什么」是录好的。
 * 这样这层验证不联网、不花钱、可重复。
 */
/** 等待某个异步状态出现（确认请求是循环里异步发出来的） */
async function waitFor<T>(read: () => T | null | undefined, timeoutMs = 2_000): Promise<T> {
  const startedAt = Date.now();
  for (;;) {
    const value = read();
    if (value) return value;
    if (Date.now() - startedAt > timeoutMs) throw new Error("等待确认请求超时");
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function setup() {
  // 020 起：那 5 个按钮的 v-tool 没了，靠 L1 自动派生补 —— 测试按同样的接线来才等价
  const pi = createPling(undefined, { ui: { locale: "zh-CN" }, derive: true, onWarn: () => {} });
  const wrapper = mount(TodoApp, { attachTo: document.body, global: { plugins: [pi.plugin] } });

  // 多数用例关心的是「循环 + 业务」，确认闸门单独测 → 这里直接放行。
  // 注意是 `autoApprove`（框架给的标准决策），不是自己写个 `() => true` 之类的简化版：
  // 权限层认的是三态决策，形状不对会被 fail-closed 拒掉，而且**动作会静默不生效**。
  const policy = createPolicy(autoApprove);

  const makeLoop = (turns: readonly ReplayTurn[]) => {
    const llm = createReplayLlm(turns);
    const loop = createAgentLoop({ registry: pi.registry, policy, llm });
    return { loop, llm };
  };

  return { pi, wrapper, makeLoop };
}

const texts = (wrapper: ReturnType<typeof setup>["wrapper"]) =>
  wrapper.findAll("li.item").map((row) => row.find(".item__text").text());
const rowOf = (wrapper: ReturnType<typeof setup>["wrapper"], text: string) =>
  wrapper.findAll("li.item").find((row) => row.find(".item__text").text() === text)!;

beforeEach(() => {
  localStorage.clear();
});

describe("一句话 → 多步操作", () => {
  it("「标记完成 + 新增一条」：三步动作，列表真的变了", async () => {
    const { wrapper, makeLoop } = setup();
    const { loop } = makeLoop([
      {
        content: "好，先勾掉它，再新增一条。",
        calls: [
          { tool: "toggle@t4" },
          { tool: "composer_text", args: { text: "周五团建" } },
          { tool: "composer_priority", args: { value: "high" } },
          { tool: "composer_submit" },
        ],
      },
      { content: "已完成：勾掉了「给猫买猫粮」，并新增「周五团建」（高优先级）。" },
    ]);

    const answer = await loop.run("把「给猫买猫粮」标记为完成，然后新增一条「周五团建」");
    await nextTick();

    expect(answer).toContain("周五团建");
    expect(rowOf(wrapper, "给猫买猫粮").classes()).toContain("is-done");
    expect(texts(wrapper)[0]).toBe("周五团建");
    expect(texts(wrapper)).toHaveLength(7);
  });

  it("先搜索缩小范围，再操作目标（两步搜索 + 一步勾选）", async () => {
    const { wrapper, makeLoop } = setup();
    const { loop } = makeLoop([
      {
        content: "我先搜出来再操作。",
        calls: [
          { tool: "search_query", args: { text: "牙医" } },
          { tool: "toggle@t5" },
        ],
      },
      { content: "已把「预约牙医」标记为完成。" },
    ]);

    await loop.run("把「预约牙医」标记为完成");
    await nextTick();

    expect(texts(wrapper)).toEqual(["预约牙医"]);
    expect(rowOf(wrapper, "预约牙医").classes()).toContain("is-done");
  });

  it("「把『给猫买猫粮』拖到最前面」：模型填两个参数，一次到位（不用一步步挪）", async () => {
    const { wrapper, makeLoop } = setup();
    const { loop, llm } = makeLoop([
      { content: "好，我把它排到最前面。", calls: [{ tool: "reorder", args: { item: "t4", position: 1 } }] },
      { content: "已经把「给猫买猫粮」排到最前面了。" },
    ]);

    await loop.run("把「给猫买猫粮」拖到最前面");
    await nextTick();

    expect(texts(wrapper)[0]).toBe("给猫买猫粮");

    // 模型看到的这份动作清单里，`reorder` 是**一条**带参数的（不是每行一个 id）
    const tool = llm.toolsSeen[0]!.map((item) => item.function).find((item) => item.name === "reorder")!;
    expect(tool.parameters).toMatchObject({
      properties: { item: { type: "string" }, position: { type: "number" } },
      required: ["item", "position"],
    });
  });

  it("模型填错位置（超出范围）：夹到两头，而不是报错或排到列表外面去", async () => {
    const { wrapper, makeLoop } = setup();
    const { loop } = makeLoop([
      { content: "我放到最后。", calls: [{ tool: "reorder", args: { item: "t1", position: 99 } }] },
      { content: "好了。" },
    ]);

    await loop.run("把第一条挪到最后");
    await nextTick();

    expect(texts(wrapper)).toHaveLength(6);
    expect(texts(wrapper)[5]).toBe("读完《设计数据密集型应用》第 3 章");
  });

  it("折叠后认目标靠「模板说明 + 行数据」：说明是这一类做什么，哪一条由 record 参数定", async () => {
    const { makeLoop } = setup();
    const { loop, llm } = makeLoop([{ content: "我看看能做什么。" }]);

    await loop.run("你能做什么？");

    const tools = llm.toolsSeen[0]!.map((tool) => tool.function);
    const toggle = tools.find((tool) => tool.name === "toggle")!;
    expect(toggle).toBeDefined();
    // 说明对**所有行**都适用：逐行的小名换成了 {record} 占位符
    expect(toggle.description).toContain("把「{record}」标记为已完成");
    // 哪一条：参数说明里给例子，值域就是行数据里的 id
    const params = toggle.parameters as { properties?: Record<string, { description?: string }>; required?: string[] };
    expect(params.properties!.record!.description).toContain("t1");
    expect(params.required).toContain("record");
    expect(tools.every((tool) => tool.description.length > 0)).toBe(true);
    // 没写 v-tool 的东西不在里面（不兜底）
    expect(tools.some((tool) => tool.description.includes("进度"))).toBe(false);
  });

  it("真模型实测的翻车：删完「把周报发给团队」之后，那一行从快照里消失，模型不该改口说「没删」", async () => {
    const { wrapper, makeLoop } = setup();
    const { loop, llm } = makeLoop([
      { content: "我来删掉它。", calls: [{ tool: "remove@t2" }] },
      { content: "已删除「把周报发给团队」。" },
    ]);

    await loop.run("删除发周报");
    await nextTick();

    // 页面真的删了
    expect(texts(wrapper)).toHaveLength(5);
    expect(texts(wrapper)).not.toContain("把周报发给团队");

    // 关键：第二轮模型看到的 tool 结果里有「刚执行的那一步是什么」——
    // 没有它，模型只能看到「列表里没有这条待办」，就会回头说自己没做到
    const second = llm.received[1]!.filter((message) => message.role === "tool");
    // 020 起 `remove@t2` 是**派生**出来的（那个按钮没有 v-tool 了）：
    // id 还是同一行（`remove@t2`），说明退化成文案本身 —— 这是 L1 的取舍，不是 bug
    expect(JSON.parse(second[0]!.content)).toMatchObject({
      result: { ok: true, action: { id: "remove@t2", description: 'Click "删除"' } },
    });
  });

  it("S2b：6 行 × 5 个行内动作在清单里只占 5 条模板，说明里的「哪一条」是 {record} 占位符", async () => {
    const { makeLoop } = setup();
    const { loop, llm } = makeLoop([{ content: "看看能做什么。" }]);

    await loop.run("你能做什么？");

    const tools = llm.toolsSeen[0]!.map((tool) => tool.function);
    const templates = tools.filter(
      (tool) => (tool.parameters as { properties?: Record<string, unknown> }).properties?.record,
    );
    expect(templates.map((tool) => tool.name).sort()).toEqual([
      "edit",
      "priority",
      "remove",
      "start_edit",
      "toggle",
    ]);
    // 每一行的 id 不再各占一条工具
    expect(tools.map((tool) => tool.name)).not.toContain("remove_t1");
    const remove = tools.find((tool) => tool.name === "remove")!;
    // 声明出来的那些（toggle / start_edit / priority）说明里嵌着行小名 → 折叠成 {record} 占位符；
    // 派生的 remove 说明是 `Click "删除"`：引号里是**按钮文案**，各行一字不差 → 不该被换掉
    expect(tools.find((tool) => tool.name === "toggle")!.description).toContain("标记为");
    expect(remove.description).toContain('Click "删除"');
    // 没写 v-tool 的东西不在里面（不兜底）——注意这里说的是「不在**业务**代码里声明」，
    // 但 L1 派生出来的仍然在（`reset` 就是），所以只查一个业务专属的词
    expect(tools.some((tool) => tool.description.includes("进度"))).toBe(false);
  });

  it("S2b：模型用 `{ record }` 指哪一条 → 执行的是拼回来的真实 id，业务真的变了", async () => {
    const { wrapper, makeLoop } = setup();
    const { loop, llm } = makeLoop([
      { content: "删掉它。", calls: [{ tool: "remove", args: { record: "t2" } }] },
      { content: "已删除。" },
    ]);

    await loop.run("删掉第二条待办");
    await nextTick();

    // 业务真的删了
    expect(texts(wrapper)).toHaveLength(5);
    expect(texts(wrapper)).not.toContain("把周报发给团队");
    // 但面板 / 审计 / 回执里仍然是**元素级的真相**（人看得懂的那个 id + 模型原样给的参数）
    const toolMessages = llm.received[1]!.filter((message) => message.role === "tool");
    expect(JSON.parse(toolMessages[0]!.content)).toMatchObject({
      result: { ok: true, action: { id: "remove@t2" } },
    });
  });

  it("调用不存在的 id：错误回填给模型，模型能改用清单里的动作", async () => {
    const { wrapper, makeLoop } = setup();
    const { loop, llm } = makeLoop([
      { content: "试试。", calls: [{ tool: "remove@t9" }] },
      { content: "改用它自己的 id。", calls: [{ tool: "remove@t1" }] },
      { content: "删掉了。" },
    ]);

    await loop.run("删掉那条不存在的待办");
    await nextTick();

    const toolMessages = llm.received.flat().filter((message) => message.role === "tool");
    // 错误信息里带着当前可用动作（折叠后是模板名 —— 和模型手上的工具名对得上）
    expect(toolMessages[0]!.content).toContain("remove(record)");
    expect(toolMessages[0]!.content).toContain("row actions of the same type are folded");
    expect(texts(wrapper)).toHaveLength(5);
    expect(texts(wrapper)).not.toContain("读完《设计数据密集型应用》第 3 章");
  });
});

describe("确认闸门拦得住危险动作", () => {
  it("开着闸门：删除会停下来等确认，批准之前页面一点没变", async () => {
    const pi = createPling(undefined, { ui: { locale: "zh-CN" }, derive: true, onWarn: () => {} });
    const wrapper = mount(TodoApp, { attachTo: document.body, global: { plugins: [pi.plugin] } });
    const approvals = createApprovalQueue({ timeoutMs: 5_000 });
    const policy = createPolicy(approvals.channel);
    const llm = createReplayLlm([{ calls: [{ tool: "remove@t4" }] }, { content: "删掉了。" }]);
    const loop = createAgentLoop({ registry: pi.registry, policy, llm });

    const running = loop.run("删掉给猫买猫粮");
    const pending = await waitFor(() => approvals.current());
    await nextTick();

    expect(pending.request.id).toBe("remove@t4");
    expect(pending.request.kind).toBe("danger");
    expect(texts(wrapper)).toContain("给猫买猫粮"); // 还没批准 → 动作没执行

    approvals.reply(true);
    await running;
    await nextTick();

    expect(texts(wrapper)).not.toContain("给猫买猫粮");
  });
});
