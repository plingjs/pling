// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createLlmChain, createOpenAiLlm, Telemetry } from "@plingjs/agent";
import { createPlingGateway } from "@plingjs/server";
import type { LlmToolSchema } from "@plingjs/core";
import { gatewayAgentConfig } from "../demo/agent-config";
import { createDemoAuth } from "../src/demo-auth.mjs";

const TOOLS: LlmToolSchema[] = [
  {
    type: "function",
    function: {
      name: "add_todo",
      description: "新增一条待办",
      parameters: { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
    },
  },
];

const auth = createDemoAuth({
  username: "test-user",
  password: "unit-test-password-long-enough",
  publicOrigin: "http://localhost:5191",
});
const session = auth.login("test-user", "unit-test-password-long-enough");
if (!session.ok) throw new Error("test session setup failed");
const sessionCookie = session.cookie.split(";", 1)[0]!;

function gatewayFetch(gateway: ReturnType<typeof createPlingGateway>): typeof fetch {
  return ((input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    headers.set("origin", auth.origin);
    headers.set("cookie", sessionCookie);
    return gateway.handle(new Request(input, { ...init, headers }));
  }) as typeof fetch;
}

describe("浏览器 → @plingjs/server → 模型", () => {
  it("浏览器配置只有路径，没有密钥", () => {
    const config = gatewayAgentConfig({ VITE_AGENT_MODEL: "demo-model" });
    expect(config).toEqual({ baseUrl: "/api/llm/v1", model: "demo-model", apiKey: "" });
  });

  it("现有 createOpenAiLlm 无需改动即可穿过网关（含 tool_call）", async () => {
    let seenAuth = "";
    let seenBody = "";
    const gateway = createPlingGateway({
      upstream: { baseUrl: "https://llm.example/v1", apiKey: "gateway-only-key" },
      model: "server-model",
      authorize: auth.authorize,
      fetch: (async (_input: RequestInfo | URL, init?: RequestInit) => {
        seenAuth = new Headers(init?.headers).get("authorization") ?? "";
        seenBody = String(init?.body);
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: "",
                  tool_calls: [
                    {
                      id: "call_1",
                      type: "function",
                      function: { name: "add_todo", arguments: '{"text":"买牛奶"}' },
                    },
                  ],
                },
              },
            ],
          }),
          { headers: { "content-type": "application/json" } },
        );
      }) as typeof fetch,
    });

    const llm = createOpenAiLlm({
      baseUrl: "http://gateway.local/v1",
      model: "client-model",
      apiKey: "",
      fetch: gatewayFetch(gateway),
      stream: false,
    });
    const result = await llm([{ role: "user", content: "加一条买牛奶" }], TOOLS);

    expect(result.toolCalls?.[0]).toMatchObject({
      name: "add_todo",
      arguments: '{"text":"买牛奶"}',
    });
    expect(seenAuth).toBe("Bearer gateway-only-key");
    expect(JSON.parse(seenBody).model).toBe("server-model");
  });

  it("流式 SSE 穿过网关，onDelta 照常收到增量", async () => {
    const sse = [
      'data: {"choices":[{"delta":{"content":"你"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"好"}}]}\n\n',
      "data: [DONE]\n\n",
    ].join("");
    const gateway = createPlingGateway({
      upstream: "https://llm.example/v1",
      authorize: auth.authorize,
      fetch: (async () =>
        new Response(sse, { headers: { "content-type": "text/event-stream" } })) as typeof fetch,
    });
    const llm = createOpenAiLlm({
      baseUrl: "http://gateway.local/v1",
      model: "server-model",
      fetch: gatewayFetch(gateway),
    });
    const deltas: string[] = [];

    const result = await llm([{ role: "user", content: "hi" }], [], {
      onDelta: (text) => deltas.push(text),
    });

    expect(deltas).toEqual(["你", "好"]);
    expect(result.content).toBe("你好");
  });

  it("网关重试耗尽后，Agent 不再放大同一次失败", async () => {
    let upstreamCalls = 0;
    const gateway = createPlingGateway({
      upstream: "https://llm.example/v1",
      authorize: auth.authorize,
      retry: { maxRetries: 1, baseDelayMs: 0 },
      fetch: (async () => {
        upstreamCalls += 1;
        return new Response("gateway timeout", { status: 504 });
      }) as typeof fetch,
    });
    const base = createOpenAiLlm({
      baseUrl: "http://gateway.local/v1",
      model: "server-model",
      fetch: gatewayFetch(gateway),
    });
    let clientSleeps = 0;
    const { llm } = createLlmChain({
      base,
      model: "server-model",
      telemetry: new Telemetry(),
      maxRetries: 3,
      baseDelayMs: 0,
      sleep: async () => {
        clientSleeps += 1;
      },
    });

    await expect(llm([{ role: "user", content: "hi" }], [])).rejects.toMatchObject({
      retryable: false,
      retryExhausted: true,
    });
    expect(upstreamCalls).toBe(2);
    expect(clientSleeps).toBe(0);
  });

  it("连续两次瞬时故障后恢复：网关重试成功，Agent 不重复放大", async () => {
    let upstreamCalls = 0;
    const audits: Array<Record<string, unknown>> = [];
    const gateway = createPlingGateway({
      upstream: "https://llm.example/v1",
      authorize: auth.authorize,
      retry: { maxRetries: 2, baseDelayMs: 0, maxDelayMs: 0 },
      fetch: (async () => {
        upstreamCalls += 1;
        if (upstreamCalls === 1) return new Response("busy", { status: 503 });
        if (upstreamCalls === 2) return new Response("gateway timeout", { status: 504 });
        return new Response(
          JSON.stringify({ choices: [{ message: { content: "recovered" } }] }),
          { headers: { "content-type": "application/json" } },
        );
      }) as typeof fetch,
      onAudit: (event) => void audits.push(event as unknown as Record<string, unknown>),
    });
    const base = createOpenAiLlm({
      baseUrl: "http://gateway.local/v1",
      model: "server-model",
      stream: false,
      fetch: gatewayFetch(gateway),
    });
    const telemetry = new Telemetry();
    const { llm } = createLlmChain({
      base,
      model: "server-model",
      telemetry,
      maxRetries: 3,
      baseDelayMs: 0,
      maxDelayMs: 0,
    });

    const result = await llm([{ role: "user", content: "hi" }], []);

    expect(result.content).toBe("recovered");
    expect(upstreamCalls).toBe(3);
    expect(telemetry.summary()).toMatchObject({ llmCalls: 1, retries: 0, retryExhausted: 0 });
    await Promise.resolve();
    expect(audits.at(-1)).toMatchObject({ status: 200, attempts: 3 });
    expect(audits.at(-1)?.retryExhausted).toBeUndefined();
  });
});
