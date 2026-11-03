import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { history, resetHistory } from "../src/data/history";
import { fillAndSubmit, fillToStep3, run, setup } from "./helpers";

let active: ReturnType<typeof setup> | null = null;

beforeEach(() => resetHistory());
afterEach(() => {
  active?.wrapper.unmount();
  active = null;
});

describe("case047：供应商入驻向导（业务本身）", () => {
  it("异步行业选项：打开后先加载，加载完才出现可选项", async () => {
    active = setup();
    expect(active.wrapper.text()).not.toContain("软件与信息服务");

    const result = await run(active.executor, "industry_open");
    expect(result).toMatchObject({ result: { ok: true } });
    expect(active.wrapper.text()).toContain("软件与信息服务");
    expect(active.wrapper.text()).toContain("制造业");
  });

  it("分三步填写，材料齐了才能打开审核；提交后锁定并进入审核中", async () => {
    active = setup();
    await fillToStep3(active.executor);

    expect(active.wrapper.text()).toContain("材料与审批链");
    expect(active.wrapper.text()).toContain("license-2026.pdf");
    expect(active.wrapper.text()).toContain("authorization-2026.pdf");

    await run(active.executor, "open_review");
    expect(active.wrapper.find('[role="dialog"]').exists()).toBe(true);
    expect(active.wrapper.text()).toContain("确认提交供应商入驻申请");

    await run(active.executor, "review_confirm");
    await nextTick();
    expect(active.wrapper.text()).toContain("申请已提交，等待审批");
    expect(active.wrapper.text()).toContain("审核中");
    expect(history.some((entry) => entry.text.includes("申请已提交"))).toBe(true);
  });

  it("审批链支持上移 / 下移；提交后动作变为不可用并给出原因", async () => {
    active = setup();
    await fillToStep3(active.executor);

    await run(active.executor, "move_up@approver:legal");
    const ids = active.wrapper.findAll(".chain__item").map((item) => item.text());
    expect(ids[0]).toContain("周法务");

    await fillAndSubmit(active.executor);
    const unavailable = active.pi.registry.snapshot().unavailable;
    expect(unavailable.some((item) => item.id.startsWith("move_up@approver"))).toBe(false);
    expect(active.wrapper.text()).toContain("撤回申请");
  });

  it("缺少材料时 open_review 不可用，原因可读", async () => {
    active = setup();
    await run(active.executor, "company_name", { text: "北京晨光科技有限公司" });
    await run(active.executor, "industry_open");
    await run(active.executor, "choose_industry@industry:manufacturing");
    await run(active.executor, "employee_count", { text: "120" });
    await run(active.executor, "step_next");
    await run(active.executor, "contact_name", { text: "王小明" });
    await run(active.executor, "contact_email", { text: "xiaoming.wang@example.com" });
    await run(active.executor, "contact_phone", { text: "13800001234" });
    await run(active.executor, "step_next");

    const result = await run(active.executor, "open_review");
    expect(result).toMatchObject({ error: { code: "ACTION_UNAVAILABLE" } });
    expect("error" in result ? result.error.message : "").toContain("先上传");
  });

  it("撤回申请恢复为草稿，已填资料保留", async () => {
    active = setup();
    await fillAndSubmit(active.executor);
    await run(active.executor, "withdraw_application");
    expect(active.wrapper.text()).toContain("草稿");
    expect(active.wrapper.text()).toContain("企业信息");
    expect(history.some((entry) => entry.text.includes("撤回申请"))).toBe(true);
  });
});
