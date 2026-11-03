import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createExecutor, createPolicy, RESUME_FLOW_ACTION_ID, type ExecResult } from "@plingjs/core";
import { createPling } from "@plingjs/vue";
import Workspace from "../src/components/Workspace.vue";
import { failNextDayPick } from "../src/data/demo-flags";

/**
 * S6b-2：复杂控件的序列化。
 *
 * 这些用例走的是**真实 DOM + 真实执行流水线**：
 * hover 真的发事件、日期选择器真的点开、上传走业务注入、图表真的选中柱子。
 * 不是拿假 binding 证明「步骤能跑」。
 */
function setup() {
  const pi = createPling({ ui: { locale: "zh-CN" }, onWarn: () => {} });
  const wrapper = mount(Workspace, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  return { pi, wrapper };
}

const allowAll = createPolicy(async () => true);
const executorOf = (pi: ReturnType<typeof setup>["pi"]) => createExecutor({ registry: pi.registry, policy: allowAll });
const run = (pi: ReturnType<typeof setup>["pi"], id: string, args: Record<string, unknown> = {}): Promise<ExecResult> =>
  executorOf(pi).execute(id, JSON.stringify(args));

type Wrapper = ReturnType<typeof setup>["wrapper"];
const card = (wrapper: Wrapper, id: string) => wrapper.find(`[data-ticket="${id}"]`);
const columnOf = (wrapper: Wrapper, id: string): string | null => card(wrapper, id).element.closest("[data-column]")?.getAttribute("data-column") ?? null;

describe("注册：hover 与四条流程", () => {
  it("hover 是 read 原语；拖拽 / 归档 / 日期 / 上传 / 图表都是流程", () => {
    const { pi } = setup();
    const actions = pi.registry.snapshot().actions;
    const hover = actions.find((action) => action.id === "open_more_menu")!;
    expect(hover).toMatchObject({ primitive: "hover", kind: "read", approval: "none" });

    expect(actions.find((action) => action.id === "move_ticket")).toMatchObject({ primitive: "flow", flowSteps: 2 });
    expect(actions.find((action) => action.id === "archive_current")).toMatchObject({ primitive: "flow", flowSteps: 2 });
    expect(actions.find((action) => action.id === "set_due_date")).toMatchObject({ primitive: "flow", flowSteps: 5 });
    expect(actions.find((action) => action.id === "upload_attachment")).toMatchObject({ primitive: "flow", flowSteps: 3 });
    expect(actions.find((action) => action.id === "inspect_month")).toMatchObject({ primitive: "flow", flowSteps: 2 });
  });
});

describe("拖拽：人工拖拽与 agent 共用 moveTicket", () => {
  it("move_ticket = 选中 → 放入；DOM 里真的换了列", async () => {
    const { pi, wrapper } = setup();
    expect(columnOf(wrapper, "T-1002")).toBe("todo");

    const out = await run(pi, "move_ticket", { ticket: "T-1002", column: "doing" });
    await nextTick();

    expect(out).toMatchObject({ result: { ok: true, flow: { completed: 2, total: 2 } } });
    expect(columnOf(wrapper, "T-1002")).toBe("doing");
    // 选中态跟着走：后续动作作用在它身上
    expect(wrapper.find(".detail").attributes("data-selected")).toBe("T-1002");

    // 变更证据：卡片上的 v-record 让模型看得见「column 变了」，而不是只有一句 ok。
    const payload = out as {
      result: { changed: { observed: boolean; records: { updated: Array<{ id: string; fields: string[] }> } } };
    };
    expect(payload.result.changed.observed).toBe(true);
    expect(payload.result.changed.records.updated).toEqual([{ id: "T-1002", fields: ["column"] }]);
  });

  it("卡片本身支持人工拖拽（draggable + dragstart 处理器）", () => {
    const { wrapper } = setup();
    expect(card(wrapper, "T-1002").attributes("draggable")).toBe("true");
  });
});

describe("hover：菜单项在 hover 之前不存在", () => {
  it("archive_current 的第 2 步要等第 1 步 hover 之后才解析得到", async () => {
    const { pi, wrapper } = setup();
    expect(pi.registry.snapshot().actions.map((action) => action.id)).not.toContain("archive_ticket");

    const out = await run(pi, "archive_current");
    await nextTick();

    expect(out).toMatchObject({ result: { ok: true, flow: { completed: 2, total: 2 } } });
    expect(card(wrapper, "T-1001").exists()).toBe(false);
    expect(wrapper.find(".archived").text()).toContain("已归档");
  });
});

describe("日期选择器：打开 → 年 → 月 → 日 → 确认", () => {
  it("5 步走完，回款日真的写进业务数据", async () => {
    const { pi, wrapper } = setup();
    const out = await run(pi, "set_due_date", { year: "2026", month: "11", day: 30 });
    await nextTick();

    expect(out).toMatchObject({ result: { ok: true, flow: { completed: 5, total: 5 } } });
    expect(wrapper.find("#due-open").text()).toBe("2026-11-30");
    expect(wrapper.find(".picker").exists()).toBe(false);
  });

  it("动态边界在流程内部也生效：2026-02-30 在第 4/5 步被拒绝，回款日不变", async () => {
    const { pi, wrapper } = setup();
    const out = await run(pi, "set_due_date", { year: "2026", month: "2", day: 30 });
    await nextTick();

    expect(out).toMatchObject({ error: { code: "STEP_FAILED" } });
    expect((out as { error: { message: string } }).error.message).toContain("failed at step 4/5");
    expect((out as { error: { message: string } }).error.message).toContain("must be <= 28");
    expect(wrapper.find("#due-open").text()).toBe("选择日期");
  });

  it("执行中失败且该步幂等：拿到 resume，续跑从第 4 步继续并成功", async () => {
    const { pi, wrapper } = setup();
    failNextDayPick.value = true;

    const failed = (await run(pi, "set_due_date", { year: "2026", month: "11", day: 30 })) as {
      error: { code: string; resume?: { runId: string; failedAt: number; from: number } };
    };
    await nextTick();

    expect(failed.error.code).toBe("STEP_FAILED");
    expect(failed.error.resume).toMatchObject({ failedAt: 4, from: 4 });
    expect(wrapper.find("#due-open").text()).toBe("选择日期");
    // 只有「现在真的有失败流程」时，续跑动作才进快照
    expect(pi.registry.snapshot().actions.map((action) => action.id)).toContain(RESUME_FLOW_ACTION_ID);

    const resumed = await run(pi, RESUME_FLOW_ACTION_ID, { runId: failed.error.resume!.runId });
    await nextTick();

    expect(resumed).toMatchObject({ result: { ok: true, flow: { completed: 5, total: 5 } } });
    expect(wrapper.find("#due-open").text()).toBe("2026-11-30");
    expect(pi.registry.snapshot().actions.map((action) => action.id)).not.toContain(RESUME_FLOW_ACTION_ID);
  });
});

describe("上传：业务注入，不伪造 file input", () => {
  it("upload_attachment = 打开 → attach_file → 确认；附件真的挂上并标记已上传", async () => {
    const { pi, wrapper } = setup();
    const out = await run(pi, "upload_attachment", { name: "invoice.pdf" });
    await nextTick();

    expect(out).toMatchObject({ result: { ok: true, flow: { completed: 3, total: 3 } } });
    expect(wrapper.find(".attachments").text()).toContain("invoice.pdf");
    expect(wrapper.find(".attachments").text()).toContain("已上传");
  });
});

describe("归档后的详情记录：上传 / 打印也有证据", () => {
  it("卡片记录随归档卸载后，详情区的 v-record 接棒", async () => {
    const { pi, wrapper } = setup();

    await run(pi, "archive_current");
    await nextTick();
    expect(card(wrapper, "T-1001").exists()).toBe(false);

    const upload = (await run(pi, "upload_attachment", { name: "after.pdf" })) as {
      result: { changed: { observed: boolean; records: { updated: Array<{ id: string; fields: string[] }> } } };
    };
    await nextTick();
    expect(upload.result.changed.observed).toBe(true);
    expect(upload.result.changed.records.updated).toEqual([{ id: "T-1001", fields: ["attachments"] }]);
    expect(wrapper.find(".attachments").text()).toContain("after.pdf");

    const print = (await run(pi, "print_current")) as {
      result: { changed: { observed: boolean; records: { updated: Array<{ id: string; fields: string[] }> } } };
    };
    await nextTick();
    expect(print.result.changed.observed).toBe(true);
    expect(print.result.changed.records.updated).toEqual([{ id: "T-1001", fields: ["printed"] }]);
  });
});

describe("图表点选：一条带参数的动作，不是 N 个点动作", () => {
  it("inspect_month = 点 10 月 → 打开明细；明细按钮在点选之前不存在", async () => {
    const { pi, wrapper } = setup();
    expect(wrapper.find("#month-detail").exists()).toBe(false);

    const out = await run(pi, "inspect_month", { month: 10 });
    await nextTick();

    expect(out).toMatchObject({ result: { ok: true, flow: { completed: 2, total: 2 } } });
    expect(wrapper.find(".detail-box").text()).toContain("¥24100");
    expect(wrapper.find(".bar.is-active").attributes("data-month")).toBe("10");
  });
});
