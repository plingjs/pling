import { mount } from "@vue/test-utils";
import type { ExecResult } from "@plingjs/core";
import { SURFACE_PROTOCOL } from "@plingjs/surface";
import { createPling } from "@plingjs/vue";
import { afterEach, describe, expect, it } from "vitest";
import OrderAdmin from "../src/components/OrderAdmin.vue";
import { createExternalApproval } from "../demo/surface/approval";
import { installOrderSurface } from "../demo/surface/install";
import { createSurfaceClient, type SurfaceClient } from "../demo/surface/protocol";
import { highestPending } from "../demo/surface/tasks";
import { createMemoryTransportPair } from "../demo/surface/transport";

interface Harness {
  client: SurfaceClient;
  statusOf: (id: string) => string;
  approval: ReturnType<typeof createExternalApproval>;
  cleanup: () => void;
}

function setup(): Harness {
  const pi = createPling({ ui: { locale: "zh-CN" }, onWarn: () => {} });
  const wrapper = mount(OrderAdmin, {
    attachTo: document.body,
    global: { plugins: [pi.plugin] },
  });
  const approval = createExternalApproval();
  const [pageTransport, agentTransport] = createMemoryTransportPair();
  const bridge = installOrderSurface({
    registry: pi.registry,
    approval,
    transport: pageTransport,
  });
  const client = createSurfaceClient({ transport: agentTransport, timeoutMs: 2_000 });

  return {
    client,
    statusOf: (id) =>
      String(pi.registry.snapshot().records.find((record) => record.id === id)?.fields["状态"] ?? ""),
    approval,
    cleanup: () => {
      client.close();
      bridge.close();
      approval.close();
      wrapper.unmount();
    },
  };
}

async function waitFor<T>(read: () => T | null | undefined | false, timeoutMs = 2_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = read();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error("等待条件超时");
}

const resultError = (result: ExecResult): string =>
  "error" in result ? result.error.code : "";

let active: Harness | null = null;
afterEach(() => {
  active?.cleanup();
  active = null;
});

describe("case046：页面侧 Surface 能力面", () => {
  it("describe 暴露页面全部能力：基准两组必须看到同一组允许操作", async () => {
    active = setup();
    const description = await active.client.describe();
    const ids = description.capabilities.map((capability) => capability.id);

    expect(description.protocol).toBe(SURFACE_PROTOCOL);
    expect(ids).toEqual(
      expect.arrayContaining(["search_query", "search_enter", "search_submit", "set_status", "toggle_sort"]),
    );
    expect(ids.some((id) => id.startsWith("remove@order"))).toBe(true);
    expect(ids.some((id) => id.startsWith("edit@order"))).toBe(true);
    expect(ids.some((id) => id.startsWith("call_customer@order"))).toBe(true);
  });

  it("describe 默认分页，但可引用 id 仍覆盖整张活跃列表", async () => {
    active = setup();
    const description = await active.client.describe();

    expect(description.context.records).toHaveLength(8);
    expect(description.context.recordIdsTotal).toBe(42);
    expect(description.context.recordWindow).toMatchObject({ offset: 0, limit: 8, returned: 8, next: 8 });
    expect(description.context.records.some((record) => record.id === "SO-1001")).toBe(false);
    expect(JSON.stringify(description).length).toBeLessThan(8_000);
  });

  it("筛选改变记录集合时，能力形状未变仍返回增量", async () => {
    active = setup();
    await active.client.describe({ capabilities: "changed" });
    await active.client.invoke("set_status", { value: "pending" });

    const description = await active.client.describe({ capabilities: "changed" });
    expect(description.capabilities).toEqual([]);
    expect(description).toMatchObject({ capabilitiesUnchanged: true, capabilitiesTotal: 11 });
  });

  it("按记录 id 精读目标行，不要求先翻完整张表", async () => {
    active = setup();
    const description = await active.client.describe({ record: "SO-1001" });
    const record = description.context.records.find((item) => item.id === "SO-1001");

    expect(record?.fields["备注"]).toBe("—");
    expect(description.context.recordWindow).toMatchObject({ returned: 1, total: 42 });
  });

  it("同类审批动作折叠成一条 approve@order(record)，上下文仍能引用具体订单", async () => {
    active = setup();
    const description = await active.client.describe();
    const approve = description.capabilities.find((capability) => capability.id === "approve@order");

    expect(approve).toMatchObject({
      effect: "write",
      approval: "ask",
      record: { param: "record" },
    });
    expect(approve).not.toHaveProperty("inputSchema");
    expect(approve!.record!.total).toBeGreaterThan(1);
    expect(description.context.recordIds.length).toBeGreaterThan(1);
  });

  it("用户拒绝：返回 PERMISSION_DENIED，订单仍是待审批", async () => {
    active = setup();
    const description = await active.client.describe();
    const top = highestPending(description)!;
    const before = active.statusOf(top.id);

    const invocation = active.client.invoke("approve@order", { record: top.id });
    const request = await waitFor(() => active!.approval.current.value);
    expect(request.description).toContain("审批");
    active.approval.decide(false);

    expect(resultError(await invocation)).toBe("PERMISSION_DENIED");
    expect(active.statusOf(top.id)).toBe(before);
  });

  it("用户允许：订单真的变成已通过，而不是只回一句 ok", async () => {
    active = setup();
    const description = await active.client.describe();
    const top = highestPending(description)!;
    expect(active.statusOf(top.id)).toBe("待审批");

    const invocation = active.client.invoke("approve@order", { record: top.id });
    await waitFor(() => active!.approval.current.value);
    active.approval.decide(true);
    const result = await invocation;

    expect(result).toMatchObject({ result: { ok: true } });
    expect(result.after?.records).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: top.id, fields: expect.objectContaining({ 状态: "已通过" }) })]),
    );
    await waitFor(() => active!.statusOf(top.id) === "已通过");
  });

  it("打开弹窗的 invoke 回执直接补上新能力，避免为拿 schema 再 describe 一次", async () => {
    active = setup();
    const result = await active.client.invoke("edit@order", { record: "SO-1002" });
    const ids = result.after?.capabilities?.map((capability) => capability.id) ?? [];

    expect(ids).toEqual(expect.arrayContaining(["dialog_note", "dialog_save"]));
  });

  it("审批等待期间，describe 不会被 invoke 队列堵住", async () => {
    active = setup();
    const description = await active.client.describe();
    const top = highestPending(description)!;

    const invocation = active.client.invoke("approve@order", { record: top.id });
    await waitFor(() => active!.approval.current.value);
    const duringApproval = await active.client.describe({ timeoutMs: 500 });
    expect(duringApproval.context.records.length).toBeGreaterThan(0);

    active.approval.decide(true);
    await expect(invocation).resolves.toMatchObject({ result: { ok: true } });
  });

  it("非法 record 在协议边界 fail-closed，不弹确认、不改业务", async () => {
    active = setup();
    const description = await active.client.describe();
    const top = highestPending(description)!;

    await expect(active.client.invoke("approve@order", { record: "SO-9999" })).rejects.toMatchObject({
      code: "INVALID_REQUEST",
    });
    expect(active.approval.current.value).toBeNull();
    expect(active.statusOf(top.id)).toBe("待审批");
  });

  it("未暴露能力在协议层拒绝，不会交给 executor 碰运气", async () => {
    active = setup();
    const description = await active.client.describe();
    const target = description.context.recordIds[0]!;

    await expect(active.client.invoke(`remove@order:${target}`)).rejects.toMatchObject({
      code: "CAPABILITY_NOT_EXPOSED",
    });
  });

  it("任务从 context.records 算目标：金额最高的待审批订单", async () => {
    active = setup();
    const description = await active.client.describe();
    const top = highestPending(description);
    const pending = description.context.records.filter((record) => record.fields["状态"] === "待审批");
    const max = Math.max(...pending.map((record) => Number(record.fields["金额"])));

    expect(top).not.toBeNull();
    expect(top!.amount).toBe(max);
  });
});
