import { afterEach, describe, expect, it } from "vitest";
import { modelActions } from "@plingjs/agent";
import { fillToStep3, run, setup } from "./helpers";

let active: ReturnType<typeof setup> | null = null;
afterEach(() => {
  active?.wrapper.unmount();
  active = null;
});

const ids = (pi: ReturnType<typeof setup>["pi"]) => pi.registry.snapshot().actions.map((action) => action.id);

describe("case047：页面能力声明", () => {
  it("初始只暴露当前步骤的动作；未注册的下一步动作不可见", () => {
    active = setup();
    const visible = ids(active.pi);
    expect(visible).toEqual(expect.arrayContaining(["company_name", "industry_open", "employee_count"]));
    expect(visible).not.toContain("contact_name");
    expect(visible).not.toContain("upload_license");
  });

  it("异步行业选项加载后，每个选项成为带记录的动作，并可折叠", async () => {
    active = setup();
    await run(active.executor, "industry_open");
    const visible = ids(active.pi);
    expect(visible).toEqual(
      expect.arrayContaining([
        "choose_industry@industry:manufacturing",
        "choose_industry@industry:software",
        "choose_industry@industry:logistics",
      ]),
    );
    const folded = modelActions(active.pi.registry.snapshot()).find(
      (item) => item.type === "fold" && item.folded.template.startsWith("choose_industry@industry:"),
    );
    expect(folded?.type).toBe("fold");
    if (folded?.type === "fold") expect(folded.folded.records.length).toBeGreaterThanOrEqual(5);
  });

  it("第三步行内动作折叠成 move_up / move_down，材料上传动作都在清单里", async () => {
    active = setup();
    await fillToStep3(active.executor);
    const visible = ids(active.pi);
    expect(visible).toEqual(expect.arrayContaining(["upload_license", "upload_authorization", "move_up@approver:legal"]));
    const folded = modelActions(active.pi.registry.snapshot())
      .filter((item) => item.type === "fold")
      .map((item) => (item.type === "fold" ? item.folded.template : ""));
    expect(folded).toContain("move_up@approver:");
    expect(folded).toContain("move_down@approver:");
  });

  it("提交后业务表单动作从清单里消失，只保留审核记录和撤回", async () => {
    active = setup();
    await fillToStep3(active.executor);
    await run(active.executor, "open_review");
    await run(active.executor, "review_confirm");
    const visible = ids(active.pi);
    expect(visible).toContain("withdraw_application");
    expect(visible).not.toContain("company_name");
    expect(visible).not.toContain("upload_license");
  });
});
