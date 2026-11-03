import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import { createPolicy } from "@plingjs/core";
import { createAgentLoop, createApprovalQueue, createReplayLlm, type ReplayTurn } from "@plingjs/agent";
import { createPling } from "@plingjs/vue";
import TodoApp from "../src/components/TodoApp.vue";

async function waitFor<T>(read: () => T | null | undefined, timeoutMs = 1_000): Promise<T> {
  const startedAt = Date.now();
  for (;;) {
    const value = read();
    if (value) return value;
    if (Date.now() - startedAt > timeoutMs) throw new Error("等待确认请求超时");
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function setup() {
  const pi = createPling({ ui: { locale: "zh-CN" }, agent: { config: { defaultApproval: "kind" } }, onWarn: () => {} });
  const wrapper = mount(TodoApp, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  const approvals = createApprovalQueue({ timeoutMs: 2_000 });
  const policy = createPolicy(approvals.channel);
  let prompts = 0;
  approvals.onChange(() => {
    if (approvals.current()) prompts += 1;
  });

  const run = (turns: readonly ReplayTurn[], text = "执行") => {
    const llm = createReplayLlm(turns);
    return createAgentLoop({ registry: pi.registry, policy, llm }).run(text);
  };

  const approvalOf = (id: string) =>
    pi.registry.snapshot().actions.find((action) => action.id === id)?.approval;

  return { pi, wrapper, approvals, run, approvalOf, promptCount: () => prompts };
}

beforeEach(() => {
  localStorage.clear();
});

describe("同一份 v-tool，解析出三档", () => {
  it("低风险显式 false；write 默认问一次；danger 每次问", () => {
    const { approvalOf } = setup();

    expect(approvalOf("search_query")).toBe("none");
    expect(approvalOf("filter_all")).toBe("none");
    expect(approvalOf("toggle@t4")).toBe("none");

    expect(approvalOf("toggle_all")).toBe("ask");
    expect(approvalOf("remove@t4")).toBe("ask-always");
    expect(approvalOf("clear_completed")).toBe("ask-always");
    expect(approvalOf("reset_all")).toBe("ask-always");
  });

  it("首次确认档：选「本次会话内始终允许」后，同形状动作不再打断", async () => {
    const { approvals, run, promptCount } = setup();
    const first = run([{ calls: [{ tool: "toggle_all" }] }, { content: "完成。" }], "全部完成");
    const pending = await waitFor(() => approvals.current());
    expect(pending.request.approval).toBe("ask");

    approvals.reply("always");
    await first;
    expect(promptCount()).toBe(1);

    await run([{ calls: [{ tool: "toggle_all" }] }, { content: "完成。" }], "再全部取消");
    expect(promptCount()).toBe(1);
  });

  it("每次确认档：danger 即使用户选「始终允许」也只在本次放行", async () => {
    const { approvals, run, promptCount } = setup();
    const first = run([{ calls: [{ tool: "remove@t4" }] }, { content: "完成。" }], "删掉猫粮");
    const firstPending = await waitFor(() => approvals.current());
    expect(firstPending.request.approval).toBe("ask-always");
    approvals.reply("always");
    await first;

    const second = run([{ calls: [{ tool: "remove@t1" }] }, { content: "完成。" }], "再删一条");
    const secondPending = await waitFor(() => approvals.current());
    expect(secondPending.request.id).toBe("remove@t1");
    approvals.reply(true);
    await second;

    expect(promptCount()).toBe(2);
  });
});
