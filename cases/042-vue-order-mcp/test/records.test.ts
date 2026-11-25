import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createRegistry } from "@plingjs/core";
import { renderPageContext, renderRecords } from "@plingjs/agent";
import { createPling } from "@plingjs/vue";
import OrderAdmin from "../src/components/OrderAdmin.vue";
import { makeOrders } from "../src/data/orders";

/**
 * 016 的主角：`v-record` 把 `v-for` 的每一行变成模型**读得到**的记录。
 *
 * 业务只加了一行（`<tr v-record="order">`），换来的是：模型知道每一行的客户 / 金额 / 状态，
 * 于是能「基于数据判断」（找出金额最高的那一笔），而不是只能照着动作清单点名。
 */
function setup(options: { recordLimits?: { maxRecords?: number } } = {}) {
  const registry = createRegistry({ recordLimits: options.recordLimits });
  const pi = createPling({ ui: { locale: "zh-CN" }, onWarn: () => {}, registry });
  const wrapper = mount(OrderAdmin, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  return { pi, wrapper };
}

const snapshotOf = (pi: ReturnType<typeof setup>["pi"]) => pi.registry.snapshot();
const recordsOf = (pi: ReturnType<typeof setup>["pi"]) => snapshotOf(pi).records;

describe("v-record：42 行的订单列表", () => {
  it("每一行都进了快照，字段就是那一行的业务数据", () => {
    const { pi } = setup({ recordLimits: { maxRecords: 100 } });
    const rows = recordsOf(pi);

    expect(rows).toHaveLength(42);
    // 表格是按金额从高到低排的，DOM 顺序 = 记录顺序
    expect(rows[0]).toMatchObject({ id: "SO-1042", source: "declared", scope: "orders" });
    // 036 起行数据是**显式挑字段**：敏感值在这里就换掉，模型只看得到代号
    expect(rows[0]!.fields).toMatchObject({ 客户: "Globex", 金额: 5717, 状态: "已驳回", 备注: "—" });
    expect(rows[0]!.fields.手机).toMatch(/^\{\{p:[0-9a-z]{7}\}\}$/);
    expect(rows[0]!.fields.证件).toMatch(/^\{\{p:[0-9a-z]{7}\}\}$/);
    expect(rows.map((row) => row.id)).toContain("SO-1001");
  });

  it("默认只列 30 条，但总数照实报（读一眼够用，不能把上下文顶爆）", () => {
    const { pi } = setup();
    expect(recordsOf(pi)).toHaveLength(30);
    expect(snapshotOf(pi).recordsTotal).toBe(42);
  });

  it("字段跟着业务变（实时读，不是登记那一刻的快照）", async () => {
    const { pi, wrapper } = setup({ recordLimits: { maxRecords: 100 } });
    const statusOf = (id: string) => recordsOf(pi).find((row) => row.id === id)!.fields.状态;

    expect(statusOf("SO-1001")).toBe("待审批");
    // 走业务自己的按钮（agent 不在场）：审批 SO-1001（第 3 个按钮：编辑 / 打电话 / 审批 / 删除）
    await wrapper.find('tr[data-order="SO-1001"] button:nth-of-type(3)').trigger("click");
    await nextTick();

    expect(statusOf("SO-1001")).toBe("已通过");
  });

  it("列表被搜索收窄时，记录跟着 DOM 一起收窄（看到的就是此刻这一页）", async () => {
    const { pi, wrapper } = setup();

    expect(recordsOf(pi)).toHaveLength(30);
    await wrapper.find('input[placeholder="订单号 / 客户"]').setValue("SO-1005");
    await wrapper.find('input[placeholder="订单号 / 客户"]').trigger("keydown.enter");
    await nextTick();

    expect(recordsOf(pi).map((row) => row.id)).toEqual(["SO-1005"]);
    expect(snapshotOf(pi).recordsTotal).toBe(1);
  });

  it("区域滚出视口 → 行数据不进快照（但计入总数，模型不会以为「就这些」）", () => {
    const { pi } = setup();
    pi.scopes.setScopeInView("orders", false);

    expect(recordsOf(pi)).toEqual([]);
    expect(snapshotOf(pi).recordsTotal).toBe(42);
  });
});

describe("模型上下文里的行数据", () => {
  it("有「这一页的行数据」段，且明说行内动作怎么对上记录 id（S2b 起是「用 record 填」）", () => {
    const { pi } = setup();
    const context = renderPageContext(snapshotOf(pi));

    // 行数上限是 20、字符预算 1500：036 每行字段更多，实际列出的条数会少于 20
    expect(context).toMatch(/## Records on this page \(42 total, showing \d+\)/);
    // S2b：行内动作已经按类折叠 → 提示不再是「看 id 的后半截」，而是「用 record 参数填这些 id」；
    // 例子仍然从快照里现取（第一行），不是写死的文案
    expect(context).toContain(
      "Row actions are folded by type: pass a row id as the record argument (for example, record: SO-1042 acts on the row with id SO-1042). Offscreen targets are scrolled into view automatically.",
    );
    // 行首带序号：位置类参数（「挪到第 N 位」）要能直接对上，不用模型去数
    expect(context).toMatch(/- \d+\. SO-\d+.*: 客户 [^;]+; 金额 \d+; 状态 \S+/);
    // 每行字段更多（6 个），字符预算内列出的条数随之变少 —— 只断言「报出了没列全」
    expect(context).toMatch(/\(\d+ more records not shown in full/);
  });

  it("体量对照：清单从 O(行 × 动作) 收敛成 O(动词)（S2b 折叠的收益），行数据是 O(字段)", () => {
    const { pi } = setup();
    const snapshot = snapshotOf(pi);
    const context = renderPageContext(snapshot);

    // 注册表里仍然是 42 行 × 3 个行内动作（+ 几个全局动作）：id 一个都没少，折叠只发生在**展示层**
    expect(snapshot.actions.length).toBeGreaterThan(120);

    const actionsSection = context.slice(context.indexOf("## Available actions on this page"), context.indexOf("## Records on this page"));
    const lines = actionsSection.split("\n").filter((line) => line.startsWith("- "));
    expect(lines).toHaveLength(11); // 7 个全局动作 + 4 条行内模板
    expect(lines.filter((line) => line.includes("(record)"))).toHaveLength(4); // edit / call / approve / remove

    // 行数据仍然是「20 行 + 字段」——「读」那一半依然是 O(行)，只是不再靠截断
    expect(renderRecords(snapshot).split("\n").length).toBeGreaterThan(10);
  });

  it("没有 v-record 的页面：整段不出现（不占 token，也不给一个空的世界观）", () => {
    const pi = createPling({ ui: { locale: "zh-CN" }, onWarn: () => {} });
    expect(renderPageContext(pi.registry.snapshot())).not.toContain("## Records on this page");
  });
});

async function waitFor(read: () => boolean, timeoutMs = 20_000): Promise<void> {
  const startedAt = Date.now();
  while (!read()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error("等待超时");
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

describe("演示页面：一条由「数据」驱动的任务", () => {
  it("「审批金额最高的那一笔订单」：先按记录算出目标，再操作它", async () => {
    const { default: App } = await import("../demo/App.vue");
    const { pacing } = await import("../demo/pacing");
    pacing.stepDelayMs = 0;
    pacing.minActionIntervalMs = 0;

    const pi = createPling({ ui: { locale: "zh-CN" }, onWarn: () => {} });
    const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pi.plugin] } });

    const top = [...makeOrders()].sort((a, b) => b.amount - a.amount)[0]!;
    const statusOf = (id: string) =>
      wrapper.findAll("tbody tr").find((row) => row.attributes("data-order") === id)?.findAll("td")[3]?.text();

    await wrapper.find(".dock__launcher").trigger("click");
    await wrapper.find(".pling-dock__action-wrap > button").trigger("click");
    const task = wrapper.findAll('.pling-dock__actions-menu [role="menuitem"]')
      .find((item) => item.text().includes("金额最高"));
    expect(task).toBeDefined();
    await task!.trigger("click");
    await waitFor(() => wrapper.find(".dock__chat").text().includes(`${top.id} 已审批通过`));

    // 业务真的变了：金额最高的那一笔（SO-1042）从「待审批」变成「已通过」
    expect(statusOf(top.id)).toBe("已通过");

    // 浮窗「运行」里能看到它：数据驱动决策 → 搜索 → 审批
    await wrapper.findAll(".dock__tabs button").find((item) => item.text().includes("运行"))!.trigger("click");
    const ids = wrapper.findAll(".dock__activity li code").map((code) => code.text());
    expect(ids).toContain(`approve@order:${top.id}`);
  }, 30_000); // 整条演示链路（挂 App + 多轮脚本 + 落定）在 CI 上会超过 vitest 的默认 5s
});
