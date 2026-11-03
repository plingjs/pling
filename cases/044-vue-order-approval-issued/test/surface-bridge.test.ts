import { mount } from "@vue/test-utils";
import type { ExecResult } from "@plingjs/core";
import { SURFACE_PROTOCOL } from "@plingjs/surface";
import { createPling } from "@plingjs/vue";
import { afterEach, describe, expect, it, vi } from "vitest";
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
  authorize: ReturnType<typeof vi.fn>;
  cleanup: () => void;
}

function setup(allow = true): Harness {
  const pi = createPling({ ui: { locale: "zh-CN" }, onWarn: () => {} });
  const wrapper = mount(OrderAdmin, {
    attachTo: document.body,
    global: { plugins: [pi.plugin] },
  });
  const authorize = vi.fn(async () => allow);
  const approval = createExternalApproval({ authorize });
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
    authorize,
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

describe("case044：后端签发一次性回执的页面侧 Surface", () => {
  it("describe 只返回 allowlist；删除 / 编辑 / 打电话完全不出现", async () => {
    active = setup();
    const description = await active.client.describe();
    const ids = description.capabilities.map((capability) => capability.id);

    expect(description.protocol).toBe(SURFACE_PROTOCOL);
    expect(ids).toEqual(
      expect.arrayContaining(["search_query", "search_enter", "search_submit", "set_status", "toggle_sort"]),
    );
    expect(ids.some((id) => id.startsWith("remove@order"))).toBe(false);
    expect(ids.some((id) => id.startsWith("edit@order"))).toBe(false);
    expect(ids.some((id) => id.startsWith("call_customer@order"))).toBe(false);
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
    expect(approve!.record!.total).toBeGreaterThan(1);
    expect(approve).not.toHaveProperty("inputSchema");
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
    await active.approval.decide(false);

    expect(resultError(await invocation)).toBe("PERMISSION_DENIED");
    expect(active.statusOf(top.id)).toBe(before);
    expect(active.authorize).not.toHaveBeenCalled();
  });

  it("receipt 校验成功：订单真的变成已通过，授权上下文完整", async () => {
    active = setup();
    const description = await active.client.describe();
    const top = highestPending(description)!;
    expect(active.statusOf(top.id)).toBe("待审批");

    const invocation = active.client.invoke("approve@order", { record: top.id });
    const request = await waitFor(() => active!.approval.current.value);
    await active.approval.decide(true);
    const result = await invocation;

    expect(result).toMatchObject({ result: { ok: true } });
    expect(active.authorize).toHaveBeenCalledWith(
      expect.objectContaining({
        requestId: expect.stringMatching(/^req_/),
        capability: "approve@order",
        record: top.id,
        agentId: expect.any(String),
        sessionId: expect.any(String),
        wireArgs: { record: top.id },
        expiresAt: request.expiresAt,
      }),
    );
    await waitFor(() => active!.statusOf(top.id) === "已通过");
  });

  it("receipt 校验失败：返回 PERMISSION_DENIED，业务不变", async () => {
    active = setup(false);
    const description = await active.client.describe();
    const top = highestPending(description)!;

    const invocation = active.client.invoke("approve@order", { record: top.id });
    await waitFor(() => active!.approval.current.value);
    await active.approval.decide(true);
    expect(resultError(await invocation)).toBe("PERMISSION_DENIED");
    expect(active.statusOf(top.id)).toBe("待审批");
    expect(active.approval.error.value).toContain("没有签发有效挑战或回执");
  });

  it("审批等待期间，describe 不会被 invoke 队列堵住", async () => {
    active = setup();
    const description = await active.client.describe();
    const top = highestPending(description)!;

    const invocation = active.client.invoke("approve@order", { record: top.id });
    await waitFor(() => active!.approval.current.value);
    const duringApproval = await active.client.describe({ timeoutMs: 500 });
    expect(duringApproval.context.records.length).toBeGreaterThan(0);

    await active.approval.decide(true);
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
