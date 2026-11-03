import { afterEach, describe, expect, it } from "vitest";
import { fillToStep3, setup } from "./helpers";

let active: ReturnType<typeof setup> | null = null;
afterEach(() => {
  active?.wrapper.unmount();
  active = null;
});

describe("case047：审批链拖拽排序", () => {
  it("拖拽第一项到最后一项，业务顺序真的变化", async () => {
    active = setup();
    await fillToStep3(active.executor);

    const items = active.wrapper.findAll(".chain__item");
    expect(items.map((item) => item.text())[0]).toContain("林财务");

    const dataTransfer = {
      data: "",
      effectAllowed: "",
      setData(_type: string, value: string) {
        this.data = value;
      },
      getData() {
        return this.data;
      },
    };
    await items[0]!.trigger("dragstart", { dataTransfer });
    await items[2]!.trigger("drop", { dataTransfer });

    const after = active.wrapper.findAll(".chain__item").map((item) => item.text());
    expect(after[0]).toContain("周法务");
    expect(after[2]).toContain("林财务");
  });

  it("agent 用 move_up@approver:legal 也能达到同样效果", async () => {
    active = setup();
    await fillToStep3(active.executor);
    const { run } = await import("./helpers");
    await run(active.executor, "move_up@approver:legal");
    expect(active.wrapper.findAll(".chain__item")[0]!.text()).toContain("周法务");
  });
});
