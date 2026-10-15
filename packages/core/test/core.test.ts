import { describe, expect, it, vi } from "vitest";
import type { Llm, LlmMessage } from "../src/llm";
import { createPolicy } from "../src/policy";
import { createRegistry } from "../src/registry";
import { createRuntime } from "../src/runtime";
import type { Binding } from "../src/types";

function makeBinding(overrides: Partial<Binding> = {}): Binding {
  return {
    descriptor: { id: "submit_report", primitive: "click", description: "提交报销单", kind: "danger" },
    isAvailable: () => true,
    run: vi.fn(async () => {}),
    ...overrides,
  };
}

const neverCalls: Llm = async () => ({ content: "" });

describe("core 执行流水线", () => {
  it("未声明的动作 → ACTION_NOT_FOUND，且不兜底", async () => {
    const runtime = createRuntime({
      registry: createRegistry(),
      policy: createPolicy(async () => true),
      llm: neverCalls,
    });
    const out = await runtime.execute("nope", "{}");
    expect(out).toMatchObject({ error: { code: "ACTION_NOT_FOUND" } });
  });

  it("非法 JSON 参数 → INVALID_ARGS", async () => {
    const registry = createRegistry();
    registry.bind(makeBinding());
    const runtime = createRuntime({ registry, policy: createPolicy(async () => true), llm: neverCalls });
    const out = await runtime.execute("submit_report", "{not json");
    expect(out).toMatchObject({ error: { code: "INVALID_ARGS" } });
  });

  it("read 自动放行；write/danger 需要确认，拒绝则 PERMISSION_DENIED", async () => {
    const registry = createRegistry();
    const run = vi.fn(async () => {});
    registry.bind(
      makeBinding({ descriptor: { id: "scroll_list", primitive: "scroll", description: "滚到列表", kind: "read" } }),
    );
    registry.bind(makeBinding({ run }));

    const confirm = vi.fn(async () => false as const);
    const runtime = createRuntime({ registry, policy: createPolicy(confirm), llm: neverCalls });

    expect(await runtime.execute("scroll_list", "{}")).toEqual({ result: { ok: true } });
    expect(confirm).not.toHaveBeenCalled();

    const denied = await runtime.execute("submit_report", "{}");
    expect(denied).toMatchObject({ error: { code: "PERMISSION_DENIED" } });
    expect(run).not.toHaveBeenCalled();
  });

  it("无确认通道时 fail-closed", async () => {
    const registry = createRegistry();
    registry.bind(makeBinding());
    const runtime = createRuntime({ registry, policy: createPolicy(null), llm: neverCalls });
    expect(await runtime.execute("submit_report", "{}")).toMatchObject({
      error: { code: "PERMISSION_DENIED" },
    });
  });

  it("元素不可用 → ACTION_UNAVAILABLE", async () => {
    const registry = createRegistry();
    registry.bind(makeBinding({ isAvailable: () => false }));
    const runtime = createRuntime({ registry, policy: createPolicy(async () => true), llm: neverCalls });
    expect(await runtime.execute("submit_report", "{}")).toMatchObject({
      error: { code: "ACTION_UNAVAILABLE" },
    });
  });

  it("danger 动作不提供「始终允许」", async () => {
    const registry = createRegistry();
    registry.bind(makeBinding());
    const policy = createPolicy(async () => "always");
    const runtime = createRuntime({ registry, policy, llm: neverCalls });
    await runtime.execute("submit_report", "{}");
    expect(policy.alwaysAllow.has("submit_report")).toBe(false);
  });

  it("「始终允许」按动作**形状**记：授权一行 = 授权同一类动作的所有行", async () => {
    const calls: string[] = [];
    const registry = createRegistry();
    for (const id of ["approve@order:SO-1", "approve@order:SO-2", "remove@order:SO-1"]) {
      registry.bind({
        descriptor: { id, primitive: "click", description: id, kind: id.startsWith("remove") ? "danger" : "write" },
        isAvailable: () => true,
        run: async () => {
          calls.push(id);
        },
      });
    }

    const asked: string[] = [];
    const policy = createPolicy(async (request) => {
      asked.push(request.id);
      return request.kind === "danger" ? true : "always"; // danger 上「始终允许」本来就不该被接受
    });
    const runtime = createRuntime({ registry, policy, llm: async () => ({ content: "" }) });

    await runtime.execute("approve@order:SO-1", "{}");
    await runtime.execute("approve@order:SO-2", "{}"); // 同一形状 → 不再问
    await runtime.execute("remove@order:SO-1", "{}"); // danger → 即使回 always 也不记住

    expect(calls).toEqual(["approve@order:SO-1", "approve@order:SO-2", "remove@order:SO-1"]);
    expect(asked).toEqual(["approve@order:SO-1", "remove@order:SO-1"]);
    expect(policy.alwaysAllow).toEqual(new Set(["approve@order:"]));
  });

  it("缺失必填参数 → INVALID_PARAMS", async () => {
    const registry = createRegistry();
    registry.bind(
      makeBinding({
        descriptor: { id: "search", primitive: "type", description: "搜索框", kind: "write" },
      }),
    );
    const runtime = createRuntime({ registry, policy: createPolicy(async () => true), llm: neverCalls });
    expect(await runtime.execute("search", "{}")).toMatchObject({ error: { code: "INVALID_PARAMS" } });
    expect(await runtime.execute("search", JSON.stringify({ text: "笔记本" }))).toEqual({ result: { ok: true } });
  });
});

describe("core tool-calling 循环", () => {
  it("完整闭环：模型发起动作 → 执行 → 回填 → 给出最终回答", async () => {
    const registry = createRegistry();
    const run = vi.fn(async () => {});
    registry.bind(makeBinding({ run }));
    const confirm = vi.fn(async () => true);

    let round = 0;
    const roles: string[] = [];
    const llm: Llm = async (messages: LlmMessage[]) => {
      roles.push(messages[messages.length - 1]!.role);
      round += 1;
      if (round === 1) {
        return { toolCalls: [{ id: "call_1", name: "submit_report", arguments: "{}" }] };
      }
      return { content: "报销单已提交完成" };
    };

    const runtime = createRuntime({ registry, policy: createPolicy(confirm), llm });
    const answer = await runtime.run("帮我提交报销单");

    expect(run).toHaveBeenCalledOnce();
    expect(confirm).toHaveBeenCalledOnce();
    expect(answer).toBe("报销单已提交完成");
    expect(roles).toEqual(["user", "tool"]);
  });

  it("死循环保护：同一动作重复触发达到阈值 → LOOP_DETECTED", async () => {
    const registry = createRegistry();
    registry.bind(makeBinding({ descriptor: { id: "tap", primitive: "click", description: "点一下", kind: "read" } }));

    const seenErrors: string[] = [];
    const llm: Llm = async () => ({ toolCalls: [{ id: "c", name: "tap", arguments: "{}" }] });
    const runtime = createRuntime({
      registry,
      policy: createPolicy(async () => true),
      llm,
      maxTurns: 5,
      onEvent: (event) => {
        if (event.result && "error" in event.result) seenErrors.push(event.result.error.code);
      },
    });

    const answer = await runtime.run("一直点");
    expect(seenErrors).toContain("LOOP_DETECTED");
    expect(answer).toContain("最大轮数");
  });

  it("「填内容 → 提交」连着四次不算打转；同一批里的重复提交才跳过", async () => {
    // 语义与 @pageelf/agent 的循环对齐：判重只拦「原地打转」，
    // 不能误伤天生要重复的流程（`composer_submit{}` 的参数每次都是空对象）。
    const registry = createRegistry();
    const ran: string[] = [];
    registry.bind(
      makeBinding({
        descriptor: { id: "composer_text", primitive: "type", description: "填内容", kind: "write" },
        run: async (args) => void ran.push(`text:${String(args.text)}`),
      }),
    );
    registry.bind(
      makeBinding({
        descriptor: { id: "composer_submit", primitive: "click", description: "提交", kind: "write" },
        run: async () => void ran.push("submit"),
      }),
    );

    const batches = [
      [{ name: "composer_text", arguments: '{"text":"A"}' }, { name: "composer_submit", arguments: "{}" }],
      [{ name: "composer_text", arguments: '{"text":"B"}' }, { name: "composer_submit", arguments: "{}" }],
      [
        { name: "composer_text", arguments: '{"text":"C"}' },
        { name: "composer_submit", arguments: "{}" },
        { name: "composer_submit", arguments: "{}" },
      ],
      [{ name: "composer_text", arguments: '{"text":"D"}' }, { name: "composer_submit", arguments: "{}" }],
    ];
    let turn = 0;
    const llm: Llm = async () => {
      turn += 1;
      const batch = batches[turn - 1];
      if (!batch) return { content: "四条都加好了" };
      return { toolCalls: batch.map((call, index) => ({ id: `c${turn}_${index}`, ...call })) };
    };

    const runtime = createRuntime({ registry, policy: createPolicy(async () => true), llm });
    const answer = await runtime.run("连加四条");

    expect(answer).toBe("四条都加好了");
    expect(ran).toEqual(["text:A", "submit", "text:B", "submit", "text:C", "submit", "text:D", "submit"]);
  });
});
