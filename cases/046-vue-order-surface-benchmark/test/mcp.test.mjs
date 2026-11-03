import { describe, expect, it } from "vitest";
import { createMcpHandler } from "../lib/mcp.mjs";

function setup() {
  const calls = [];
  const bridge = {
    async describe() {
      return { protocol: "pling.surface/0.1", capabilities: [{ id: "search_query" }], context: { records: [] } };
    },
    async invoke(capability, input) {
      calls.push(["invoke", capability, input]);
      if (capability === "approve@order") {
        return {
          state: "pending_approval",
          requestId: "pling_demo_1",
          capability,
          approval: {
            description: "审批通过订单 SO-1001",
            args: input,
            kind: "write",
            expiresAt: 1_700_000_000_000,
            reviewUrl: "http://localhost:5203/demo/?approval=pling_demo_1",
            canApproveFromAgent: false,
          },
        };
      }
      return { state: "done", requestId: "pling_demo_2", capability, response: { ok: true, result: { ok: true } } };
    },
    status(requestId) {
      calls.push(["status", requestId]);
      return { state: "pending_approval", requestId, approval: { canApproveFromAgent: false } };
    },
  };
  return { mcp: createMcpHandler({ bridge }), calls };
}

describe("042 MCP facade", () => {
  it("只暴露 describe / invoke / approval_status，没有任何批准工具", async () => {
    const { mcp } = setup();
    const result = await mcp.handle("tools/list");
    const names = result.tools.map((tool) => tool.name);

    expect(names).toEqual(["pling_surface_describe", "pling_surface_invoke", "pling_surface_approval_status"]);
    expect(names.some((name) => /approve|confirm|allow/i.test(name))).toBe(false);
  });

  it("pending 结果明确要求用户回业务页确认，且不能声称已批准", async () => {
    const { mcp } = setup();
    const result = await mcp.handle("tools/call", {
      name: "pling_surface_invoke",
      arguments: { capability: "approve@order", input: { record: "SO-1001" } },
    });
    const text = result.content[0].text;

    expect(text).toContain("reviewUrl:");
    expect(text).toContain("不要声称已经批准");
    expect(text).toContain("不要另开标签页");
    expect(text).toContain("pling_surface_approval_status");
  });

  it("approval_status 只查询，不提供任何批准参数", async () => {
    const { mcp, calls } = setup();
    await mcp.handle("tools/call", {
      name: "pling_surface_approval_status",
      arguments: { requestId: "pling_demo_1" },
    });

    expect(calls).toContainEqual(["status", "pling_demo_1"]);
  });

  it("重复 describe 使用能力增量，full:true 可强制完整清单", async () => {
    const calls = [];
    let seq = 0;
    const bridge = {
      async describe(input) {
        calls.push(input);
        seq += 1;
        return {
          protocol: "pling.surface/0.1",
          capabilities: seq === 1 ? [{ id: "search_query" }] : [],
          ...(seq === 1 ? {} : { capabilitiesUnchanged: true, capabilitiesTotal: 1 }),
          context: { records: [] },
        };
      },
    };
    const mcp = createMcpHandler({ bridge });

    await mcp.handle("tools/call", { name: "pling_surface_describe", arguments: {} });
    await mcp.handle("tools/call", { name: "pling_surface_describe", arguments: { limit: 3 } });
    await mcp.handle("tools/call", { name: "pling_surface_describe", arguments: { full: true } });

    expect(calls).toEqual([{}, { limit: 3, capabilities: "changed" }, {}]);
  });

  it("非法 capability / requestId 在 MCP 边界返回 isError", async () => {
    const { mcp } = setup();
    const invoke = await mcp.handle("tools/call", {
      name: "pling_surface_invoke",
      arguments: { capability: "  " },
    });
    const status = await mcp.handle("tools/call", {
      name: "pling_surface_approval_status",
      arguments: {},
    });

    expect(invoke.isError).toBe(true);
    expect(status.isError).toBe(true);
  });
});
