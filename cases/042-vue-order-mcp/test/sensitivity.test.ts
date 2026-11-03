import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import { createExecutor, createPolicy } from "@plingjs/core";
import { createPling } from "@plingjs/vue";
import OrderAdmin from "../src/components/OrderAdmin.vue";
import { activity } from "../src/data/activity";

/**
 * 案例 041 沿用 036 的敏感数据声明：模型知道字段存在，但看不到真值。
 *
 * 三件事一起验：
 *   1. 行数据里声明成敏感的手机号 / 证件号，**快照里没有真值**（都是 token）；
 *   2. 模型仍能干活：它把 {{p:…}} 原样填进参数，业务函数拿到的是真值；
 *   3. 模型编一个不存在的代号 → 直接报错，不猜、不执行。
 */

const allowAll = createPolicy(async () => true);

function setup() {
  const pi = createPling(undefined, { ui: { locale: "zh-CN" }, onWarn: () => {} });
  const wrapper = mount(OrderAdmin, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  return { pi, wrapper };
}

beforeEach(() => {
  activity.length = 0;
});

describe("快照：客户看得到，号码看不到", () => {
  it("手机 / 证件都是 {{p:…}}；整份快照不含真值", () => {
    const { pi, wrapper } = setup();
    const snapshot = pi.registry.snapshot();
    // 默认按金额降序，第一条是 SO-1042（记录只列前 30 条，别找 SO-1001）
    const row = snapshot.records[0]!;

    expect(row.id).toBe("SO-1042");
    expect(row.fields.客户).toBe("Globex");
    expect(row.fields.手机).toMatch(/^\{\{p:[0-9a-z]{7}\}\}$/);
    expect(row.fields.证件).toMatch(/^\{\{p:[0-9a-z]{7}\}\}$/);
    expect(row.fields.证件).not.toBe(row.fields.手机);

    // 代号在浏览器里能还原 —— 用户聊天时看到的是真值
    expect(pi.registry.tokens.resolve(String(row.fields.手机))).toBe("13810005754");
    expect(pi.registry.tokens.resolve(String(row.fields.证件))).toBe("110101199001421042");

    // 硬断言：整份快照（会原样进提示词）里没有一次真值
    const text = JSON.stringify(snapshot);
    expect(text).not.toContain("13810005754");
    expect(text).not.toContain("110101199001421042");

    wrapper.unmount();
  });
});

describe("执行：代号在最后一刻变回真值", () => {
  it("模型把 {{p:…}} 填进 phone → 业务拿到真号码（审计里是遮罩后的）", async () => {
    const { pi, wrapper } = setup();
    const row = pi.registry.snapshot().records[0]!;
    const token = String(row.fields.手机);

    const out = await createExecutor({ registry: pi.registry, policy: allowAll }).execute(
      `call_customer@order:${row.id}`,
      JSON.stringify({ phone: token }),
    );

    expect(out).toMatchObject({ result: { ok: true } });
    // 业务侧拿到的是 13810005754 —— 它按自己的规则展示成遮罩形式
    expect(activity[0]!.detail).toBe("已拨打 138****5754");

    wrapper.unmount();
  });

  it("编造的代号 → INVALID_ARGS，业务没有被调用", async () => {
    const { pi, wrapper } = setup();

    const out = await createExecutor({ registry: pi.registry, policy: allowAll }).execute(
      `call_customer@order:${pi.registry.snapshot().records[0]!.id}`,
      JSON.stringify({ phone: "{{p:madeup1}}" }),
    );

    expect(out).toMatchObject({ error: { code: "INVALID_ARGS" } });
    expect(activity).toHaveLength(0);

    wrapper.unmount();
  });
});

describe("人点按钮与 agent 调用走同一条业务路径", () => {
  it("人直接点「打电话」也能拨（用的是页面里的真值）", async () => {
    const { wrapper } = setup();

    const row = wrapper.findAll("tr[data-order]")[0]!;
    const call = row.findAll("button").find((button) => button.text() === "打电话")!;
    await call.trigger("click");

    expect(activity[0]!.detail).toBe("已拨打 138****5754");

    wrapper.unmount();
  });
});
