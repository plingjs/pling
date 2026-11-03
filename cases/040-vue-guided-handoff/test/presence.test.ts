import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import { createExecutor, createPolicy } from "@plingjs/core";
import { createPling } from "@plingjs/vue";
import TodoApp from "../src/components/TodoApp.vue";

/**
 * 案例 040：存在感（S13）与分步指引（S17）在真实业务页面里的样子。
 *
 * 验的不是「有没有一个 div」，而是三件产品上的事：
 *   1. 接手人工步骤时，**高亮的就是要点的那个控件**（不是整块、不是页面中心）；
 *   2. 人真的选了文件，`expect` 才算通过 —— 点「我已完成」不能替代事实；
 *   3. 业务代码里**没有一行**高亮代码：`v-tool` 写了 handoff 就自动有。
 */

const allowAll = createPolicy(async () => true);

function setup() {
  const pi = createPling(undefined, { ui: { locale: "zh-CN" }, onWarn: () => {} });
  const wrapper = mount(TodoApp, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  return { pi, wrapper };
}

beforeEach(() => {
  localStorage.clear();
});

describe("存在感：人工步骤指向具体控件", () => {
  it("handoff 期间光圈落在「上传附件」按钮上，并用 waiting 形态", async () => {
    const { pi, wrapper } = setup();
    const zone = wrapper.find(".attach__zone").element as HTMLElement;
    zone.getBoundingClientRect = () =>
      ({ left: 200, top: 300, width: 220, height: 40, right: 420, bottom: 340, x: 200, y: 300, toJSON: () => ({}) }) as DOMRect;

    let ring: HTMLElement | null = null;
    const executor = createExecutor({
      registry: pi.registry,
      policy: allowAll,
      handoff: async () => {
        ring = document.querySelector<HTMLElement>("[data-pling-presence]");
        // 人在接力期间真的选了文件
        const input = wrapper.find("input[type=file]").element as HTMLInputElement;
        const file = new File(["invoice"], "invoice.pdf", { type: "application/pdf" });
        Object.defineProperty(input, "files", { value: [file], configurable: true });
        await wrapper.find("input[type=file]").trigger("change");
        return "done";
      },
    });

    const out = await executor.execute("upload_attachment", "{}");

    expect(ring).not.toBeNull();
    expect(ring!.classList.contains("is-waiting")).toBe(true);
    // 6px 外扩：位置必须来自那个按钮
    expect(ring!.style.left).toBe("194px");
    expect(ring!.style.top).toBe("294px");
    expect(ring!.style.width).toBe("232px");

    expect(out).toMatchObject({ result: { ok: true, handoff: { actor: "user" } } });
    expect(wrapper.find(".attach__zone").text()).toContain("invoice.pdf");

    wrapper.unmount();
    document.body.innerHTML = "";
  });

  it("没选文件就点完成 → expect 不通过，不假装成功", async () => {
    const { pi, wrapper } = setup();
    const executor = createExecutor({
      registry: pi.registry,
      policy: allowAll,
      handoff: async () => "done",
    });

    const out = await executor.execute("upload_attachment", "{}");

    expect(out).toMatchObject({ error: { code: "HANDOFF_FAILED" } });

    wrapper.unmount();
    document.body.innerHTML = "";
  }, 10_000);
});
