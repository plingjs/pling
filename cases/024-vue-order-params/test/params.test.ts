import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createExecutor, createPolicy, createRegistry, type ExecResult } from "@plingjs/core";
import { createPling } from "@plingjs/vue";
import OrderAdmin from "../src/components/OrderAdmin.vue";

/**
 * S6b-1：参数的语义 —— 值域、格式、动态选项。
 *
 * 这一版要证的不是「表单能填」，而是**模型看到的 schema 就是执行前的规则**：
 *   · 订单号来自当前列表（动态选项），删掉一条就少一个选项；
 *   · 状态只有三种，回款日必须 YYYY-MM-DD，备注最多 20 字；
 *   · 传错时在**执行前**就报错，且错误里能把合法值/格式说清楚（模型据此自救）；
 *   · 弹窗里的字段动作（dialog_status / dialog_due / dialog_note）带着同一套约束。
 */

function setup() {
  const pi = createPling(createRegistry({ recordLimits: { maxRecords: 60 } }), { ui: { locale: "zh-CN" }, onWarn: () => {} });
  const wrapper = mount(OrderAdmin, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  return { pi, wrapper };
}

type Wrapper = ReturnType<typeof setup>["wrapper"];
const allowAll = createPolicy(async () => true);
const executorOf = (pi: ReturnType<typeof setup>["pi"]) => createExecutor({ registry: pi.registry, policy: allowAll });

const rowOf = (wrapper: Wrapper, id: string) =>
  wrapper.findAll("tbody tr").find((row) => row.attributes("data-order") === id)!;
const textOf = (wrapper: Wrapper, id: string, column: number): string =>
  rowOf(wrapper, id).findAll("td")[column]?.text() ?? "";
const searchValue = (wrapper: Wrapper): string =>
  (wrapper.find('input[placeholder="订单号 / 客户"]').element as HTMLInputElement).value;

interface ParamRule {
  enum?: unknown[];
  description?: string;
  minimum?: number;
  maximum?: number;
  maxLength?: number;
  pattern?: string;
}
const propertiesOf = (pi: ReturnType<typeof setup>["pi"], id: string): Record<string, ParamRule> =>
  pi.registry.snapshot().actions.find((action) => action.id === id)!.params.properties as Record<string, ParamRule>;

const valid = { orderId: "SO-1002", status: "approved", due: "2026-11-30", note: "催款" };
const run = async (pi: ReturnType<typeof setup>["pi"], args: Record<string, unknown>): Promise<ExecResult> =>
  executorOf(pi).execute("update_order", JSON.stringify(args));

describe("声明：update_order 的四个参数各自带一种约束", () => {
  it("动态选项 / 值域 / 日期格式 / 长度上限，都出现在模型看到的 schema 里", () => {
    const { pi } = setup();
    const action = pi.registry.snapshot().actions.find((item) => item.id === "update_order")!;
    expect(action.flowSteps).toBe(10);
    expect(propertiesOf(pi, "update_order")).toMatchObject({
      orderId: {
        enum: expect.arrayContaining(["SO-1001", "SO-1002", "SO-1042"]),
        description: expect.stringContaining("42 options available: SO-1001 (ACME)"),
        pattern: "^SO-\\d{4}$",
      },
      status: { enum: ["pending", "approved", "rejected"] },
      due: { format: "date" },
      note: { maxLength: 20 },
    });
  });

  it("scroll_orders 的上界是动态的：列表有多少条，schema 就报到多少", () => {
    const { pi } = setup();
    expect(propertiesOf(pi, "scroll_orders").position).toMatchObject({ minimum: 1, maximum: 42 });
  });
});

describe("动态：页面数据变了，选项与边界跟着变", () => {
  it("删掉 SO-1001 → 订单号选项少一个、滚动上界变成 41", async () => {
    const { pi, wrapper } = setup();
    // 行内按钮顺序：编辑 / 审批 / 删除
    await rowOf(wrapper, "SO-1001").findAll("button")[2]!.trigger("click");
    await nextTick();

    const orderId = propertiesOf(pi, "update_order").orderId!;
    expect(orderId.enum).toHaveLength(41);
    expect(orderId.enum).not.toContain("SO-1001");
    expect(orderId.description).toContain("41 options available: SO-1002 (Globex)");
    expect(propertiesOf(pi, "scroll_orders").position).toMatchObject({ maximum: 41 });
  });
});

describe("执行前：四种约束各自报一条能自救的错", () => {
  it("订单号不在当前列表 → 列出前几个合法值并报总数", async () => {
    const { pi } = setup();
    const result = await run(pi, { ...valid, orderId: "SO-9999" });
    expect(result).toMatchObject({ error: { code: "INVALID_PARAMS" } });
    const message = (result as { error: { message: string } }).error.message;
    expect(message).toContain('Parameter "orderId" must be one of: SO-1001 / SO-1002 / SO-1003');
    expect(message).toContain("(42 total)");
  });

  it("状态不在三种之内 → 列出三个合法值", async () => {
    const { pi } = setup();
    const result = await run(pi, { ...valid, status: "done" });
    expect((result as { error: { message: string } }).error.message).toBe(
      'Parameter "status" must be one of: pending / approved / rejected; received "done"',
    );
  });

  it("回款日不是真实日期 → 当场拒绝（2026-13-40 也算错）", async () => {
    const { pi } = setup();
    for (const due of ["2026/11/30", "2026-13-40", "2026-02-30"]) {
      const result = await run(pi, { ...valid, due });
      expect((result as { error: { code: string } }).error.code).toBe("INVALID_PARAMS");
      expect((result as { error: { message: string } }).error.message).toContain(
        'Parameter "due" must be a real calendar date in YYYY-MM-DD format',
      );
    }
  });

  it("备注超过 20 字 → 报实际长度", async () => {
    const { pi } = setup();
    const result = await run(pi, { ...valid, note: "一二三四五六七八九十一二三四五六七八九十一" });
    expect((result as { error: { message: string } }).error.message).toContain(
      'Parameter "note" must be at most 20 characters (备注，最多 20 个字符); received "一二三四五六七八九十一二三四五六七八九十一" (21 characters)',
    );
  });

  it("这些错都在**动页面之前**：弹窗没开、搜索框没动", async () => {
    const { pi, wrapper } = setup();
    await run(pi, { ...valid, due: "明天" });
    await nextTick();
    expect(wrapper.find(".overlay").exists()).toBe(false);
    expect(searchValue(wrapper)).toBe("");
  });
});

describe("执行：一条流程把四个参数写进业务", () => {
  it("状态 / 回款日 / 备注都生效，弹窗关掉、搜索清空", async () => {
    const { pi, wrapper } = setup();
    const result = await run(pi, valid);
    await nextTick();

    expect(result).toMatchObject({ result: { ok: true, flow: { completed: 10, total: 10 } } });
    expect(textOf(wrapper, "SO-1002", 3)).toBe("已通过");
    expect(textOf(wrapper, "SO-1002", 4)).toBe("催款");
    expect(textOf(wrapper, "SO-1002", 5)).toBe("2026-11-30");
    expect(wrapper.find(".overlay").exists()).toBe(false);
    expect(searchValue(wrapper)).toBe("");
  });
});

describe("弹窗里的字段动作也带同一套约束（不只靠流程外层）", () => {
  async function openDialog(pi: ReturnType<typeof setup>["pi"], wrapper: Wrapper): Promise<void> {
    await executorOf(pi).execute("edit@order:SO-1001");
    await nextTick();
    expect(wrapper.find(".overlay").exists()).toBe(true);
  }

  it("dialog_status 只接受三种状态", async () => {
    const { pi, wrapper } = setup();
    await openDialog(pi, wrapper);
    const result = await executorOf(pi).execute("dialog_status", JSON.stringify({ value: "done" }));
    expect((result as { error: { code: string; message: string } }).error.code).toBe("INVALID_PARAMS");
    expect((result as { error: { message: string } }).error.message).toContain("pending / approved / rejected");
  });

  it("dialog_due 只接受真实存在的 YYYY-MM-DD", async () => {
    const { pi, wrapper } = setup();
    await openDialog(pi, wrapper);
    for (const text of ["2026-13-40", "2026/11/30"]) {
      const result = await executorOf(pi).execute("dialog_due", JSON.stringify({ text }));
      expect((result as { error: { code: string } }).error.code).toBe("INVALID_PARAMS");
    }
    expect(await executorOf(pi).execute("dialog_due", JSON.stringify({ text: "2026-02-28" }))).toMatchObject({
      result: { ok: true },
    });
  });

  it("dialog_note 最多 20 字", async () => {
    const { pi, wrapper } = setup();
    await openDialog(pi, wrapper);
    const result = await executorOf(pi).execute("dialog_note", JSON.stringify({ text: "x".repeat(21) }));
    expect((result as { error: { code: string; message: string } }).error.code).toBe("INVALID_PARAMS");
    expect((result as { error: { message: string } }).error.message).toContain("最多 20 个字符");
  });
});
