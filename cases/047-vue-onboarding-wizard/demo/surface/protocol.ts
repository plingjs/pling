import {
  SURFACE_PROTOCOL,
  type AgentSurface,
  type SurfaceDescribeInput,
  type SurfaceDescription,
  type SurfaceInvokeSuccess,
  type SurfaceObservation,
  type SurfaceResponse,
} from "@plingjs/surface";
import type { ExecResult } from "@plingjs/core";
import type { SurfaceTransport } from "./transport";

export interface SurfaceRequestMessage {
  type: "request";
  requestId: string;
  request: unknown;
}

interface ResponseMessage {
  type: "response";
  requestId: string;
  response: SurfaceResponse;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

export interface SurfaceServerOptions {
  surface: AgentSurface;
  transport: SurfaceTransport;
  /** 请求开始 / 结束：页面侧用它把「当前 requestId」与审批回调关联起来。 */
  onRequestStart?: (message: SurfaceRequestMessage) => void;
  onRequestEnd?: (requestId: string) => void;
}

/**
 * 页面侧：把协议内核接到一条传输上。它不认识页面，也不接触 DOM。
 *
 * invoke 串行处理。审批会停在 `surface.handle()` 里等人点按钮；如果并发处理两条 invoke，
 * 一个确认回调就无法可靠对应到它属于哪一条请求。describe 不占这个队列：审批等待期间
 * 外部 Agent 仍可以重新读页面上下文。
 */
export function createSurfaceServer(options: SurfaceServerOptions) {
  let invokeQueue: Promise<void> = Promise.resolve();

  const run = async (request: SurfaceRequestMessage): Promise<void> => {
    options.onRequestStart?.(request);
    try {
      const response = await options.surface.handle(request.request);
      const envelope: ResponseMessage = { type: "response", requestId: request.requestId, response };
      options.transport.post(envelope);
    } catch (error) {
      const response = {
        protocol: SURFACE_PROTOCOL,
        id: request.requestId,
        ok: false as const,
        error: {
          code: "INTERNAL_ERROR" as const,
          message: error instanceof Error ? error.message : String(error),
        },
      };
      options.transport.post({ type: "response", requestId: request.requestId, response } satisfies ResponseMessage);
    } finally {
      options.onRequestEnd?.(request.requestId);
    }
  };

  const off = options.transport.subscribe((message) => {
    if (!isRecord(message) || message.type !== "request" || typeof message.requestId !== "string") return;
    const request = message as unknown as SurfaceRequestMessage;
    if (isRecord(request.request) && request.request.method === "invoke") {
      invokeQueue = invokeQueue.then(() => run(request)).catch(() => {});
      return;
    }
    void run(request);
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
  describe(options?: SurfaceDescribeInput & { timeoutMs?: number }): Promise<SurfaceDescription>;
  invoke(
    capability: string,
    input?: Record<string, unknown>,
    options?: { timeoutMs?: number },
  ): Promise<ExecResult & { after?: SurfaceObservation }>;
  close(): void;
}

/** 外部 Agent 侧：只看到协议包络，不依赖页面的 Vue 组件、DOM 或 store。 */
export function createSurfaceClient(options: { transport: SurfaceTransport; timeoutMs?: number }): SurfaceClient {
  const defaultTimeoutMs = options.timeoutMs ?? 5_000;
  let seq = 0;
  let closed = false;
  const pending = new Map<string, { resolve: (value: SurfaceResponse) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();

  const off = options.transport.subscribe((message) => {
    if (!isRecord(message) || message.type !== "response" || typeof message.requestId !== "string") return;
    const response = message.response as SurfaceResponse;
    if (!isRecord(response) || typeof response.id !== "string") return;
    const waiter = pending.get(message.requestId);
    if (!waiter) return;
    pending.delete(message.requestId);
    clearTimeout(waiter.timer);
    waiter.resolve(response);
  });

  const request = (request: Record<string, unknown>, timeoutMs = defaultTimeoutMs): Promise<SurfaceResponse> => {
    if (closed) return Promise.reject(new Error("Surface 客户端已关闭"));
    const id = `req_${Date.now().toString(36)}_${++seq}`;
    const envelope: SurfaceRequestMessage = { type: "request", requestId: id, request: { ...request, id } };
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
      const { timeoutMs, ...input } = options;
      return unwrap<SurfaceDescription>(
        await request(
          { protocol: SURFACE_PROTOCOL, method: "describe", ...(Object.keys(input).length > 0 ? { input } : {}) },
          timeoutMs,
        ),
      );
    },
    async invoke(capability, input = {}, options = {}) {
      const response = await request(
        { protocol: SURFACE_PROTOCOL, method: "invoke", capability, input },
        options.timeoutMs,
      ) as SurfaceInvokeSuccess | Extract<SurfaceResponse, { ok: false }>;
      if (!response.ok) throw new SurfaceClientError(response.error.code, response.error.message);
      return {
        ...(response.result as ExecResult),
        ...(response.after ? { after: response.after } : {}),
      };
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
