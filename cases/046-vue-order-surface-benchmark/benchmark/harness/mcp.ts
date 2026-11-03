import type { ExecResult } from "@plingjs/core";
import type { SurfaceDescribeInput, SurfaceDescription, SurfaceResponse } from "@plingjs/surface";
import type { SurfaceTransport } from "../../demo/surface/transport";

// 参考实现是运行时 JS（会被真实 MCP server 直接加载），benchmark harness 复用同一份代码。
// @ts-expect-error: lib/*.mjs 没有给测试引用准备 TypeScript 声明
import { SurfaceBridge } from "../../lib/bridge.mjs";
// @ts-expect-error: 同上
import { createMcpHandler } from "../../lib/mcp.mjs";
// @ts-expect-error: ws 不带类型声明
import { WebSocket } from "ws";

export const BENCH_ORIGIN = "http://localhost:5203";
export const BENCH_TOKEN = "pling-demo-local";

interface BridgeApi {
  start(): Promise<{ url: string }>;
  stop(): Promise<void>;
  describe(input?: SurfaceDescribeInput): Promise<SurfaceDescription>;
  invoke(capability: string, input?: Record<string, unknown>): Promise<unknown>;
  status(requestId: string): unknown;
}

interface McpToolResult {
  content?: { type: string; text?: string }[];
  isError?: boolean;
}

interface McpHandler {
  handle(method: string, params?: Record<string, unknown>): Promise<unknown>;
}

export interface BenchmarkToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface BenchmarkToolResult {
  text: string;
  errorCode?: string;
}

export class SurfaceDriverError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "SurfaceDriverError";
  }
}

function textOf(result: McpToolResult): string {
  const item = result.content?.find((entry) => entry.type === "text");
  if (!item?.text) throw new Error("MCP 工具没有返回文本内容");
  return item.text;
}

function parseErrorCode(message: string): string {
  return message.match(/^([A-Z][A-Z0-9_]+):/)?.[1] ?? "MCP_ERROR";
}

function unwrapResponse(response: SurfaceResponse): ExecResult {
  if (!response.ok) throw new SurfaceDriverError(response.error.code, response.error.message);
  return response.result as ExecResult;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function withToken(url: string, token: string): string {
  const parsed = new URL(url);
  parsed.searchParams.set("token", token);
  return parsed.toString();
}

/** 页面侧：真实 loopback WebSocket。这里只提供传输，不绕过 Surface / executor。 */
export async function connectBenchmarkPage(url: string): Promise<SurfaceTransport> {
  const socket = new WebSocket(withToken(url, BENCH_TOKEN), { origin: BENCH_ORIGIN });
  await new Promise<void>((resolve, reject) => {
    socket.once("open", resolve);
    socket.once("error", reject);
  });

  const listeners = new Set<(message: unknown) => void>();
  socket.on("message", (raw: { toString(): string }) => {
    let message: unknown;
    try {
      message = JSON.parse(raw.toString());
    } catch {
      return;
    }
    for (const listener of listeners) listener(message);
  });
  socket.send(JSON.stringify({ type: "hello", protocol: "pling.bridge/0.1", app: "case046-benchmark" }));

  return {
    post(message) {
      socket.send(JSON.stringify(message));
    },
    subscribe(handler) {
      listeners.add(handler);
      return () => listeners.delete(handler);
    },
    close() {
      listeners.clear();
      socket.close();
    },
  };
}

/** Agent 侧：MCP tool facade，和 Codex / Claude 真正调用到的是同一组工具。 */
export class BenchmarkMcpDriver {
  readonly visibleText: string[] = [];
  readonly errorCodes: string[] = [];
  steps = 0;

  constructor(
    private readonly mcp: McpHandler,
    private readonly timeoutMs = 5_000,
  ) {}

  async initialize(): Promise<void> {
    await this.mcp.handle("initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "benchmark-surface-arm", version: "0.1.0" },
    });
    await this.mcp.handle("tools/list");
  }

  /** 模型看到的工具清单直接来自真实 MCP facade，避免 benchmark 另写一份会漂移的 schema。 */
  async toolDefinitions(): Promise<BenchmarkToolDefinition[]> {
    const listed = (await this.mcp.handle("tools/list")) as { tools?: BenchmarkToolDefinition[] };
    return listed.tools ?? [];
  }

  async describe(
    input: SurfaceDescribeInput = {},
    options: { full?: boolean } = {},
  ): Promise<SurfaceDescription> {
    const result = await this.executeTool("pling_surface_describe", {
      ...input,
      ...(options.full ? { full: true } : {}),
    });
    if (result.errorCode) throw new SurfaceDriverError(result.errorCode, result.text);
    return JSON.parse(result.text) as SurfaceDescription;
  }

  async invoke(capability: string, input: Record<string, unknown> = {}): Promise<ExecResult> {
    this.steps += 1;
    const text = await this.callTool("pling_surface_invoke", { capability, input });

    if (text.startsWith("等待用户确认：")) {
      const requestId = text.match(/requestId: (\S+)/)?.[1];
      if (!requestId) throw new SurfaceDriverError("MCP_ERROR", "pending_approval 没有 requestId");
      return this.waitStatus(requestId);
    }

    return unwrapResponse(JSON.parse(text) as SurfaceResponse);
  }

  /**
   * 给真模型循环使用的原始工具输出。
   *
   * 刻意**不**替模型轮询 pending_approval：模型必须看到「等待用户确认」，再自己调用
   * approval_status。否则基准会把协议里的确认往返藏起来，也无法证明 Agent 没有代批准。
   */
  async executeTool(name: string, args: Record<string, unknown>): Promise<BenchmarkToolResult> {
    const result = (await this.mcp.handle("tools/call", { name, arguments: args })) as McpToolResult;
    const text = textOf(result);
    this.visibleText.push(text);
    if (result.isError) {
      const code = parseErrorCode(text);
      this.errorCodes.push(code);
      return { text, errorCode: code };
    }
    return { text };
  }

  private async waitStatus(requestId: string): Promise<ExecResult> {
    const deadline = Date.now() + this.timeoutMs;
    while (Date.now() < deadline) {
      const text = await this.callTool("pling_surface_approval_status", { requestId });
      const status = JSON.parse(text) as { state: string; response?: SurfaceResponse; message?: string };
      if (status.state === "done") {
        if (!status.response) throw new SurfaceDriverError("MCP_ERROR", "done 状态没有 response");
        return unwrapResponse(status.response);
      }
      if (status.state === "not_found") {
        throw new SurfaceDriverError("NOT_FOUND", status.message ?? `审批请求不存在：${requestId}`);
      }
      await sleep(2);
    }
    throw new SurfaceDriverError("TIMEOUT", `等待审批结果超时：${requestId}`);
  }

  private async callTool(name: string, args: Record<string, unknown>): Promise<string> {
    const result = await this.executeTool(name, args);
    if (result.errorCode) throw new SurfaceDriverError(result.errorCode, result.text);
    return result.text;
  }
}

export async function createBenchmarkMcpPair(): Promise<{
  bridge: BridgeApi;
  mcp: McpHandler;
  pageUrl: string;
  close: () => Promise<void>;
}> {
  const bridge = new SurfaceBridge({
    port: 0,
    appUrl: `${BENCH_ORIGIN}/demo/`,
    token: BENCH_TOKEN,
    allowedOrigins: [BENCH_ORIGIN],
    requestTimeoutMs: 5_000,
  }) as BridgeApi;
  const { url } = await bridge.start();
  const mcp = createMcpHandler({ bridge }) as McpHandler;
  return {
    bridge,
    mcp,
    pageUrl: url,
    close: async () => {
      await bridge.stop();
    },
  };
}
