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
  const pi = createPling(undefined, { ui: { locale: "zh-CN" }, onWarn: () => {} });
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

  it("模型看到的动作里带说明，所以它认目标靠的是说明而不是猜", async () => {
    const { makeLoop } = setup();
    const { loop, llm } = makeLoop([{ content: "我看看能做什么。" }]);

    await loop.run("你能做什么？");

    const tools = llm.toolsSeen[0]!.map((tool) => tool.function);
    const toggle = tools.find((tool) => tool.description.includes("给猫买猫粮"));
    expect(toggle).toBeDefined();
    expect(tools.every((tool) => tool.description.length > 0)).toBe(true);
    // 没写 v-tool 的东西不在里面（不兜底）
    expect(tools.some((tool) => tool.description.includes("进度"))).toBe(false);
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
    expect(toolMessages[0]!.content).toContain("remove@t1"); // 错误信息里带着当前可用动作
    expect(texts(wrapper)).toHaveLength(5);
    expect(texts(wrapper)).not.toContain("读完《设计数据密集型应用》第 3 章");
  });
});

describe("确认闸门拦得住危险动作", () => {
  it("开着闸门：删除会停下来等确认，批准之前页面一点没变", async () => {
    const pi = createPling(undefined, { ui: { locale: "zh-CN" }, onWarn: () => {} });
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
