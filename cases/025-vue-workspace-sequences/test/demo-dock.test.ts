import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import { createPling } from "@plingjs/vue";
import App from "../demo/App.vue";
import { pacing } from "../demo/pacing";
import { activity } from "../src/data/activity";

/**
 * 端到端（不联网）：演示页面 + 脚本模型。
 * 每条任务对模型都是 **1 次流程调用**；页面真的变，「运行」只有 1 行。
 */
function setup() {
  pacing.stepDelayMs = 0;
  pacing.minActionIntervalMs = 0;
  // 测试不联网：即使 .env.local 里有真模型配置，也走脚本模型
  pacing.preferRealModel = false;
  const pi = createPling({ ui: { locale: "zh-CN" }, onWarn: () => {} });
  const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  return { wrapper };
}

type Wrapper = ReturnType<typeof setup>["wrapper"];
const launcher = (wrapper: Wrapper) => wrapper.find(".dock__launcher");
const chatText = (wrapper: Wrapper) => wrapper.find(".dock__chat").text();
const tab = (wrapper: Wrapper, name: string) =>
  wrapper.findAll(".dock__tabs button").find((button) => button.text().includes(name))!;
const quick = (wrapper: Wrapper, label: string) =>
  wrapper.findAll(".dock__quick button").find((button) => button.text().includes(label))!;
const runFullTask = async (wrapper: Wrapper, label: string) => {
  await wrapper.find(".pling-dock__action-wrap > button").trigger("click");
  const task = wrapper.findAll('.pling-dock__actions-menu [role="menuitem"]')
    .find((button) => button.text().includes(label));
  expect(task).toBeDefined();
  await task!.trigger("click");
};

async function waitFor(read: () => boolean, timeoutMs = 20_000): Promise<void> {
  const startedAt = Date.now();
  while (!read()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error("等待超时");
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

beforeEach(() => {
  activity.splice(0, activity.length);
  document.body.innerHTML = "";
});

describe("演示页面：五类单元素操作", () => {
  it("拖拽的 agent 路径：move_ticket 一次调用、2 步，卡片换列", async () => {
    const { wrapper } = setup();
    await launcher(wrapper).trigger("click");
    await quick(wrapper, "移到").trigger("click");
    await waitFor(() => chatText(wrapper).includes("已把 T-1002"));

    expect(wrapper.find('[data-ticket="T-1002"]').element.closest("[data-column]")?.getAttribute("data-column")).toBe("doing");
    await tab(wrapper, "运行").trigger("click");
    const rows = wrapper.findAll(".dock__activity li");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.text()).toContain("move_ticket");
    expect(rows[0]!.text()).toContain("流程 2/2 步");
  });

  it("hover 后才出现菜单项：archive_current 一次调用、2 步，卡片消失", async () => {
    const { wrapper } = setup();
    expect(wrapper.find('[data-ticket="T-1001"]').exists()).toBe(true);

    await launcher(wrapper).trigger("click");
    await quick(wrapper, "归档").trigger("click");
    await waitFor(() => chatText(wrapper).includes("已归档"));

    expect(wrapper.find('[data-ticket="T-1001"]').exists()).toBe(false);
    await tab(wrapper, "运行").trigger("click");
    const row = wrapper.find(".dock__activity li");
    expect(row.text()).toContain("archive_current");
    expect(row.text()).toContain("流程 2/2 步");
  });

  it("日期选择器：set_due_date 一次调用、5 步，回款日写入", async () => {
    const { wrapper } = setup();
    await launcher(wrapper).trigger("click");
    await quick(wrapper, "回款").trigger("click");
    await waitFor(() => chatText(wrapper).includes("回款日已设为"));

    expect(wrapper.find("#due-open").text()).toBe("2026-11-30");
    await tab(wrapper, "运行").trigger("click");
    const row = wrapper.find(".dock__activity li");
    expect(row.text()).toContain("set_due_date");
    expect(row.text()).toContain("流程 5/5 步");
  });

  it("上传：upload_attachment 一次调用、3 步，附件标记已上传", async () => {
    const { wrapper } = setup();
    await launcher(wrapper).trigger("click");
    await runFullTask(wrapper, "上传附件");
    await waitFor(() => chatText(wrapper).includes("已上传"));

    expect(wrapper.find(".attachments").text()).toContain("invoice.pdf");
    expect(wrapper.find(".attachments").text()).toContain("已上传");
    await tab(wrapper, "运行").trigger("click");
    const row = wrapper.find(".dock__activity li");
    expect(row.text()).toContain("upload_attachment");
    expect(row.text()).toContain("流程 3/3 步");
  });

  it("图表点选：inspect_month 一次调用、2 步，明细打开", async () => {
    const { wrapper } = setup();
    await launcher(wrapper).trigger("click");
    await runFullTask(wrapper, "10 月");
    await waitFor(() => chatText(wrapper).includes("10 月金额"));

    expect(wrapper.find(".detail-box").text()).toContain("¥24100");
    await tab(wrapper, "运行").trigger("click");
    const row = wrapper.find(".dock__activity li");
    expect(row.text()).toContain("inspect_month");
    expect(row.text()).toContain("流程 2/2 步");
  });

  it("流程续跑：第 4 步失败后自动调用 pling_resume_flow，前 3 步不重放", async () => {
    const { wrapper } = setup();
    await launcher(wrapper).trigger("click");
    await runFullTask(wrapper, "第一次选日失败");
    await waitFor(() => chatText(wrapper).includes("pling_resume_flow"));

    expect(wrapper.find("#due-open").text()).toBe("2026-11-30");

    await tab(wrapper, "运行").trigger("click");
    const rows = wrapper.findAll(".dock__activity li");
    const ids = rows.map((row) => row.find(".dock__row-head code").text());
    const texts = rows.map((row) => row.text());
    // 一次失败 + 一次续跑成功：两条工具回执，而不是从头再跑一遍整条流程
    expect(rows).toHaveLength(2);
    expect(ids.sort()).toEqual(["pling_resume_flow", "set_due_date"]);
    expect(texts.some((text) => text.includes("流程 5/5 步"))).toBe(true);
  });
});
