import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createExecutor, createPolicy, type HandoffGate } from "@plingjs/core";
import { createAgentLoop, createHandoffQueue, createReplayLlm, autoApprove } from "@plingjs/agent";
import { createPling } from "@plingjs/vue";
import TodoApp from "../src/components/TodoApp.vue";
import { EXPORT_CODE } from "../src/composables/todos";

function setup() {
  const pi = createPling(undefined, { ui: { locale: "zh-CN" }, onWarn: () => {} });
  const wrapper = mount(TodoApp, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  return { pi, wrapper };
}

async function waitFor<T>(read: () => T | null | undefined, timeoutMs = 10_000): Promise<T> {
  const startedAt = Date.now();
  for (;;) {
    const value = read();
    if (value) return value;
    if (Date.now() - startedAt > timeoutMs) throw new Error("等待超时");
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

const rect = (left: number, top: number, width: number, height: number): DOMRect =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = "";
});

describe("S17：附件上传的两步指引", () => {
  it("第 1 步圈上传按钮；文件选好后第 2 步圈文件名；最后仍由 expect 验收", async () => {
    const { pi, wrapper } = setup();
    const zone = wrapper.find(".attach__zone").element as HTMLElement;
    zone.getBoundingClientRect = () => rect(200, 300, 220, 40);

    const gate = async (request: Parameters<HandoffGate>[0]) => {
      expect(request.steps?.map((step) => step.text)).toEqual([
        "点击高亮的「上传附件」，选择要上传的文件",
        "确认文件名和大小无误，然后点「我已完成」",
      ]);

      const first = document.querySelector<HTMLElement>("[data-pling-presence]");
      expect(first?.style.left).toBe("194px");

      const input = wrapper.find("input[type=file]").element as HTMLInputElement;
      const file = new File(["invoice"], "invoice-2026-10.pdf", { type: "application/pdf" });
      Object.defineProperty(input, "files", { value: [file], configurable: true });
      await wrapper.find("input[type=file]").trigger("change");
      await nextTick();

      const name = wrapper.find(".attach__name").element as HTMLElement;
      name.getBoundingClientRect = () => rect(260, 302, 140, 24);
      request.onStep?.(1);
      const second = document.querySelector<HTMLElement>("[data-pling-presence]");
      expect(second?.style.left).toBe("254px");
      return "done" as const;
    };

    const out = await createExecutor({
      registry: pi.registry,
      policy: createPolicy(async () => true),
      handoff: gate,
    }).execute("upload_attachment", "{}");

    expect(out).toMatchObject({ result: { ok: true, handoff: { actor: "user" } } });
    expect(wrapper.find(".attach__name").text()).toBe("invoice-2026-10.pdf");

    wrapper.unmount();
  });
});

describe("S17：验证码导出的两步指引", () => {
  it("流程打开面板后，队列给出两步；切到第 2 步后完成导出", async () => {
    const { pi, wrapper } = setup();
    const handoffs = createHandoffQueue({ timeoutMs: 5_000 });
    const loop = createAgentLoop({
      registry: pi.registry,
      policy: createPolicy(autoApprove),
      llm: createReplayLlm([{ calls: [{ tool: "export_todos" }] }, { content: "导出完成。" }]),
      handoff: handoffs.channel,
      settle: async () => {
        await nextTick();
        await new Promise((resolve) => setTimeout(resolve, 0));
      },
    });

    const running = loop.run("导出待办");
    const pending = await waitFor(() => handoffs.current());
    expect(pending.request.steps).toHaveLength(2);
    expect(pending.step).toBe(0);
    expect(wrapper.find(".export__code").text()).toBe(EXPORT_CODE);

    await wrapper.find(".export__input").setValue(EXPORT_CODE);
    expect(handoffs.nextStep()).toBe(true);
    expect(handoffs.current()?.step).toBe(1);

    await wrapper.find(".export__submit").trigger("click");
    handoffs.reply(true);
    expect(await running).toBe("导出完成。");
    expect(wrapper.text()).toContain("已导出 6 条待办");

    wrapper.unmount();
  });
});
