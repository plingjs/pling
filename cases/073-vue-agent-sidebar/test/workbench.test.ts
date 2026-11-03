import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { createReplayLlm, type ReplayTurn } from "@plingjs/agent";
import { createPling } from "@plingjs/vue";
import App from "../demo/App.vue";

const mounted: Array<{ wrapper: ReturnType<typeof mount>; destroy: () => void }> = [];

function setup(turns: readonly ReplayTurn[]) {
  const llm = createReplayLlm(turns);
  const pi = createPling({
    onWarn: () => {},
    ui: { locale: "en-US" },
    agent: {
      config: { baseUrl: "/llm/v1", model: "test-model", limits: { maxTurns: 100 } },
      gate: () => true,
      llm,
    },
  });
  const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  mounted.push({ wrapper, destroy: () => pi.destroy() });
  return { pi, llm, wrapper };
}

async function waitFor(read: () => boolean, timeoutMs = 2_000): Promise<void> {
  const startedAt = Date.now();
  while (!read()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error("waitFor timed out");
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

afterEach(() => {
  while (mounted.length) {
    const item = mounted.pop();
    item?.wrapper.unmount();
    item?.destroy();
  }
});

describe("073 · sidebar smart actions", () => {
  it("sends a smart action to the shared sidebar and keeps it out of the tool list", async () => {
    const { pi, llm, wrapper } = setup([{ content: "Three pending orders need attention." }]);
    await waitFor(() => pi.registry.snapshot().actions.length > 0);

    const ids = pi.registry.snapshot().actions.map((action) => action.id);
    expect(ids).not.toContain("summary-task");
    expect(ids).not.toContain("review-task");
    expect(ids.some((id) => id.startsWith("approve@"))).toBe(true);

    await wrapper.find("#summary-task").trigger("click");
    await waitFor(() => wrapper.find(".dock__chat").text().includes("Three pending orders need attention."));

    expect(wrapper.find(".dock").classes()).toEqual(expect.arrayContaining(["dock--sidebar", "dock--right", "is-open"]));
    expect(llm.received).toHaveLength(1);
    expect(
      llm.received[0]?.some(
        (message) => message.role === "user" && message.content.includes("Summarize the pending orders"),
      ),
    ).toBe(true);
    expect(wrapper.findAll(".dock__chat .line.user")).toHaveLength(1);
  });

  it("v-task and pling.ask() share one conversation history", async () => {
    const { llm, wrapper } = setup([
      { content: "Risk summary prepared." },
      { content: "SO-2042 needs a manual review." },
    ]);

    await wrapper.find("#review-task").trigger("click");
    await waitFor(() => wrapper.find(".dock__chat").text().includes("Risk summary prepared."));

    await wrapper.find("#ask-risk-SO-2042").trigger("click");
    await waitFor(() => wrapper.find(".dock__chat").text().includes("SO-2042 needs a manual review."));

    expect(llm.received).toHaveLength(2);
    const second = llm.received[1] ?? [];
    expect(second.some((message) => message.role === "assistant" && message.content.includes("Risk summary prepared."))).toBe(true);
    expect(second.some((message) => message.role === "user" && message.content.includes("Explain the risk in order SO-2042"))).toBe(true);
  });

  it("a task prompt can lead to the shared approval gate", async () => {
    const { llm, wrapper } = setup([
      { calls: [{ tool: "approve@SO-2041" }] },
      { content: "Approved after confirmation." },
    ]);

    await wrapper.find("#approve-risk-task").trigger("click");
    await waitFor(() => wrapper.find(".confirm").exists());

    expect(wrapper.find(".dock").classes()).toContain("dock--sidebar");

    const order = wrapper.find('[data-order="SO-2041"]');
    expect(order.text()).toContain("Pending");
    expect(wrapper.find(".confirm").text()).toContain("Dangerous action");

    const approve = wrapper.findAll(".confirm button").find((button) => button.text().includes("Approve once"));
    expect(approve).toBeDefined();
    await approve!.trigger("click");

    await waitFor(() => order.text().includes("Approved"));
    expect(order.find(".approve").attributes("disabled")).toBeDefined();
    await waitFor(() => wrapper.find(".dock__chat").text().includes("Approved after confirmation."));
    expect(llm.received.length).toBeGreaterThanOrEqual(2);

    const activityTab = wrapper.findAll(".dock__tabs button").find((button) => button.text().includes("Activity"));
    await activityTab!.trigger("click");
    const activity = wrapper.find(".dock__activity").text();
    expect(activity).toContain("Changed:");
    expect(activity).toContain("SO-2041");
    expect(activity).not.toMatch(/[\u4e00-\u9fff]/);
  });
});
