import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createPolicy } from "@plingjs/core";
import { createAgentLoop, createReplayLlm } from "@plingjs/agent";
import type { SessionEvent } from "@plingjs/agent";
import { createPling } from "@plingjs/vue";
import { nextTick } from "vue";
import OrderAdmin from "../src/components/OrderAdmin.vue";

/**
 * S12 的端到端证据：**模型不知道「视口」这件事，也能操作视口外的行。**
 *
 * 这里把 42 行的「删除」动作全部标成不可见（模拟它们滚在表格视口外），
 * 但快照仍然给出 recordIds 与折叠模板。模型只发一次 `remove { record: "SO-1001" }`：
 *   1. 协议层把它拼回 `remove@order:SO-1001`；
 *   2. 执行器发现目标不可见 → 调 Vue 适配器的 reveal；
 *   3. 滚动落定后重新检查可见性，再真正点击；
 *   4. 全程没有 search_query / scroll 动作。
 */

async function setup() {
  const pi = createPling({ ui: { locale: "zh-CN" }, onWarn: () => {} });
  const wrapper = mount(OrderAdmin, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  const targetRow = wrapper.findAll("tbody tr").find((row) => row.attributes("data-order") === "SO-1001")!;
  const targetButton = targetRow.findAll("button")[2]!.element as HTMLButtonElement;

  // 模拟「这一行的按钮在表格可视区之外」。其余行同理：让 remove 这一整类都不在 actions 里，
  // 从而验证折叠模板不是靠某一个可见成员才出现的。
  for (const row of wrapper.findAll("tbody tr")) {
    const remove = row.findAll("button")[2];
    if (remove) pi.scopes.setVisible(remove.element, false);
  }
  await nextTick();

  return { pi, wrapper, targetRow, targetButton };
}

describe("长列表：不搜索、不手动滚动，直接操作视口外的行", () => {
  it("折叠模板覆盖整类不可见动作；reveal 后业务行真的被删除", async () => {
    const { pi, wrapper, targetRow, targetButton } = await setup();
    const before = pi.registry.snapshot();

    expect(before.actions.some((action) => action.id.startsWith("remove@order:"))).toBe(false);
    expect(before.offscreenRecordActions.filter((action) => action.id.startsWith("remove@order:"))).toHaveLength(42);
    expect(before.recordIds).toContain("SO-1001");
    expect(before.recordIdsTotal).toBe(42);

    let scrolls = 0;
    targetButton.scrollIntoView = () => {
      scrolls += 1;
      pi.scopes.setVisible(targetButton, true);
    };

    const llm = createReplayLlm([
      { content: "SO-1001 在视口外，我直接按 record 操作。", calls: [{ tool: "remove_order", args: { record: "SO-1001" } }] },
      { content: "已删除。" },
    ]);
    const ids: string[] = [];
    const loop = createAgentLoop({
      registry: pi.registry,
      policy: createPolicy(async () => true),
      llm,
      onEvent: (event: SessionEvent) => {
        if (event.type === "tool_call") ids.push(event.id);
      },
    });

    await loop.run("不搜索，直接删除视口外的 SO-1001");
    await nextTick();

    // 工具清单里只有一条折叠模板，而它的说明明确说「视口外会自动滚动」。
    const removeTool = llm.toolsSeen[0]!.find((tool) => tool.function.name === "remove_order")!;
    expect(removeTool.function.description).toContain("outside the viewport");
    const params = removeTool.function.parameters as {
      properties?: Record<string, { description?: string }>;
    };
    expect(params.properties?.record?.description).toContain("scrolled into view");

    expect(ids).toEqual(["remove@order:SO-1001"]); // 没有 search_query / pling_scroll
    expect(scrolls).toBe(1);
    expect(wrapper.findAll("tbody tr").map((row) => row.attributes("data-order"))).not.toContain("SO-1001");

    wrapper.unmount();
    pi.destroy();
  });
});
