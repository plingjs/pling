import { mount } from "@vue/test-utils";
import { nextTick } from "vue";
import { createExecutor, createPolicy, type ExecResult } from "@plingjs/core";
import { createPling } from "@plingjs/vue";
import TicketBoard from "../src/components/TicketBoard.vue";

export function setup(options: { diagnostics?: boolean } = {}) {
  const warnings: string[] = [];
  const pi = createPling({
    diagnostics: options.diagnostics ?? false,
    onWarn: (message) => warnings.push(message),
    presence: false,
  });
  const wrapper = mount(TicketBoard, {
    attachTo: document.body,
    global: { plugins: [pi.plugin] },
  });
  const executor = createExecutor({ registry: pi.registry, policy: createPolicy(null) });

  return {
    pi,
    wrapper,
    warnings,
    ids: () => pi.registry.snapshot().actions.map((action) => action.id),
    row: (id: string) => wrapper.find(`[data-ticket="${id}"]`),
    visibleIds: () =>
      wrapper.findAll("[data-ticket]").map((row) => row.attributes("data-ticket") ?? ""),
    async run(id: string, args: Record<string, unknown> = {}): Promise<ExecResult> {
      const result = await executor.execute(id, JSON.stringify(args));
      await nextTick();
      return result;
    },
    cleanup() {
      wrapper.unmount();
      pi.destroy();
    },
  };
}
