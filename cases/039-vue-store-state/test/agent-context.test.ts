import { mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { describe, expect, it } from "vitest";
import { autoApprove, createAgentLoop, createReplayLlm } from "@plingjs/agent";
import { createPolicy } from "@plingjs/core";
import { createPling } from "@plingjs/vue";
import TodoPinia from "../src/components/TodoPinia.vue";
import TodoVuex from "../src/components/TodoVuex.vue";

function setup(kind: "pinia" | "vuex") {
  const pi = createPling(undefined, { onWarn: () => {} });
  const plugins = kind === "pinia" ? [createPinia(), pi.plugin] : [pi.plugin];
  const wrapper = mount(kind === "pinia" ? TodoPinia : TodoVuex, {
    attachTo: document.body,
    global: { plugins },
  });
  const llm = createReplayLlm([
    { calls: [{ tool: "filter_active" }] },
    { content: "已切到未完成。" },
  ]);
  const loop = createAgentLoop({
    registry: pi.registry,
    policy: createPolicy(autoApprove),
    llm,
  });
  return { pi, wrapper, llm, loop };
}

const systems = (llm: ReturnType<typeof createReplayLlm>): string[] =>
  llm.received.map((messages) => messages.find((message) => message.role === "system")?.content ?? "");

describe.each(["pinia", "vuex"] as const)("agent 看到的 store 视图 · %s", (kind) => {
  it("点击筛选后，下一轮 system 里的状态从 all 变成 active", async () => {
    const { loop, llm } = setup(kind);
    const answer = await loop.run("只看未完成的待办");
    const [before, after] = systems(llm);

    expect(answer).toContain("未完成");
    expect(before).toContain('"filter":"all"');
    expect(after).toContain('"filter":"active"');
    expect(after).toContain('"isFiltered":true');
    expect(after).not.toContain('"items"');
  });
});
