import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import TodoApp from "../src/components/TodoApp.vue";
import { createPolicy } from "../src/core/policy";
import { createRuntime } from "../src/core/runtime";
import { createPageelf } from "../src/tool/directive";
import type { ConfirmRequest } from "../src/core/policy";

type Confirm = (request: ConfirmRequest) => Promise<boolean | "always">;

function setup(confirm: Confirm = async () => true) {
  const pageelf = createPageelf();
  const wrapper = mount(TodoApp, { attachTo: document.body, global: { plugins: [pageelf.plugin] } });
  const runtime = createRuntime({
    registry: pageelf.registry,
    policy: createPolicy(confirm),
    llm: async () => ({ content: "" }),
  });
  return { pageelf, wrapper, runtime };
}

describe("元素级 v-tool 声明", () => {
  it("声明自动进入 registry（含列表项各自的 id）", () => {
    const { pageelf, wrapper } = setup();
    const ids = pageelf.registry.snapshot().actions.map((a) => a.id);
    expect(ids).toContain("draft_input");
    expect(ids).toContain("add_todo");
    expect(ids).toContain("clear_completed");
    expect(ids).toContain("complete_all");
    wrapper.unmount();
  });

  it("组合两个原子操作 = 新增一条待办（业务代码零改动）", async () => {
    const { wrapper, runtime } = setup();
    expect(await runtime.execute("draft_input", JSON.stringify({ text: "买牛奶" }))).toEqual({
      result: { ok: true },
    });
    expect(await runtime.execute("add_todo", "{}")).toEqual({ result: { ok: true } });
    expect(wrapper.text()).toContain("买牛奶");
    wrapper.unmount();
  });

  it("注入（run）覆盖 DOM 模拟，保证触发", async () => {
    const { wrapper, runtime } = setup();
    await runtime.execute("draft_input", JSON.stringify({ text: "A" }));
    await runtime.execute("add_todo", "{}");
    await runtime.execute("draft_input", JSON.stringify({ text: "B" }));
    await runtime.execute("add_todo", "{}");

    await runtime.execute("complete_all", "{}");
    expect(wrapper.text()).toContain("剩余 0 项");
    wrapper.unmount();
  });

  it("danger 动作走确认；拒绝则 PERMISSION_DENIED（fail-closed）", async () => {
    const seen: string[] = [];
    const { wrapper, runtime } = setup(async (request) => {
      seen.push(`${request.id}:${request.kind}`);
      return request.kind !== "danger";
    });

    await runtime.execute("draft_input", JSON.stringify({ text: "X" }));
    await runtime.execute("add_todo", "{}");

    const denied = await runtime.execute("remove@t1", "{}");
    expect(denied).toMatchObject({ error: { code: "PERMISSION_DENIED" } });
    expect(seen).toContain("remove@t1:danger");
    expect(wrapper.text()).toContain("X");
    wrapper.unmount();
  });

  it("未声明 = 不可见（不兜底）", async () => {
    const { pageelf, wrapper, runtime } = setup();
    expect(pageelf.registry.snapshot().actions.map((a) => a.id)).not.toContain("add_todo_manual");
    expect(await runtime.execute("add_todo_manual", "{}")).toMatchObject({
      error: { code: "ACTION_NOT_FOUND" },
    });
    wrapper.unmount();
  });

  it("卸载后工具被移除", () => {
    const { pageelf, wrapper } = setup();
    expect(pageelf.registry.snapshot().actions.map((a) => a.id)).toContain("add_todo");
    wrapper.unmount();
    expect(pageelf.registry.snapshot().actions.map((a) => a.id)).not.toContain("add_todo");
  });
});
