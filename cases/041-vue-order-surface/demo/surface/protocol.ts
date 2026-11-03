import { SURFACE_PROTOCOL, type AgentSurface, type SurfaceDescription, type SurfaceResponse } from "@plingjs/surface";
import type { ExecResult } from "@plingjs/core";
import type { SurfaceTransport } from "./transport";

const ENVELOPE = "pling.case041";

interface RequestEnvelope {
  envelope: typeof ENVELOPE;
  type: "request";
  request: unknown;
}

interface ResponseEnvelope {
  envelope: typeof ENVELOPE;
  type: "response";
  response: SurfaceResponse;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** 页面侧：把协议内核接到一条传输上。它不认识页面，也不接触 DOM。 */
export function createSurfaceServer(options: { surface: AgentSurface; transport: SurfaceTransport }) {
  const off = options.transport.subscribe(async (message) => {
    if (!isRecord(message) || message.envelope !== ENVELOPE || message.type !== "request") return;
    const response = await options.surface.handle(message.request);
    const envelope: ResponseEnvelope = { envelope: ENVELOPE, type: "response", response };
    options.transport.post(envelope);
  });
  return { close: () => { off(); options.transport.close(); } };
}

export class SurfaceClientError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "SurfaceClientError";
  }
}

export interface SurfaceClient {
  /** timeoutMs 省略时用客户端默认值；长耗时的人工确认应单独放宽 */
  describe(options?: { timeoutMs?: number }): Promise<SurfaceDescription>;
  invoke(
    capability: string,
    input?: Record<string, unknown>,
    options?: { timeoutMs?: number },
  ): Promise<ExecResult>;
  close(): void;
}

/** 外部 Agent 侧：只看到协议包络，不依赖页面的 Vue 组件、DOM 或 store。 */
export function createSurfaceClient(options: { transport: SurfaceTransport; timeoutMs?: number }): SurfaceClient {
  const defaultTimeoutMs = options.timeoutMs ?? 5_000;
  let seq = 0;
  let closed = false;
  const pending = new Map<string, { resolve: (value: SurfaceResponse) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();

  const off = options.transport.subscribe((message) => {
    if (!isRecord(message) || message.envelope !== ENVELOPE || message.type !== "response") return;
    const response = message.response as SurfaceResponse;
    if (!isRecord(response) || typeof response.id !== "string") return;
    const waiter = pending.get(response.id);
    if (!waiter) return;
    pending.delete(response.id);
    clearTimeout(waiter.timer);
    waiter.resolve(response);
  });

  const request = (request: Record<string, unknown>, timeoutMs = defaultTimeoutMs): Promise<SurfaceResponse> => {
    if (closed) return Promise.reject(new Error("Surface 客户端已关闭"));
    const id = `req_${Date.now().toString(36)}_${++seq}`;
    const envelope: RequestEnvelope = { envelope: ENVELOPE, type: "request", request: { ...request, id } };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error("等待页面响应超时：请确认业务页面已打开，并已安装 Surface 桥"));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      options.transport.post(envelope);
    });
  };

  const unwrap = <T>(response: SurfaceResponse): T => {
    if (response.ok) return response.result as T;
    throw new SurfaceClientError(response.error.code, response.error.message);
  };

  return {
    async describe(options = {}) {
      return unwrap<SurfaceDescription>(
        await request({ protocol: SURFACE_PROTOCOL, method: "describe" }, options.timeoutMs),
      );
    },
    async invoke(capability, input = {}, options = {}) {
      return unwrap<ExecResult>(
        await request({ protocol: SURFACE_PROTOCOL, method: "invoke", capability, input }, options.timeoutMs),
      );
    },
    close() {
      closed = true;
      off();
      for (const waiter of pending.values()) {
        clearTimeout(waiter.timer);
        waiter.reject(new Error("Surface 客户端已关闭"));
      }
      pending.clear();
      options.transport.close();
    },
  };
}
