import { createExecutor, createPolicy, type Registry } from "@plingjs/core";
import { defaultSettle } from "@plingjs/agent";
import { createSurface, type AgentSurface } from "@plingjs/surface";
import type { ExternalApproval } from "./approval";
import { createSurfaceServer, type SurfaceRequestMessage } from "./protocol";
import type { SurfaceTransport } from "./transport";

/**
 * 页面侧接线：基准夹具开放页面已声明的全部能力。
 *
 * 为什么不是 allowlist：BENCH-01 要比较「同一组允许操作」下的两条路径。页面上的
 * 编辑 / 打电话 / 审批 / 删除都必须对两个 arm 可见；差别只能是 Surface 契约与 DOM，
 * 不能是 A 组少几个能力。
 *
 * 生产接入仍应使用 allowlist（见 042）；这里只是受控基准夹具。
 */
export function installOrderSurface(options: {
  registry: Registry;
  approval: ExternalApproval;
  transport: SurfaceTransport;
  app?: string;
}): { surface: AgentSurface; close: () => void } {
  const executor = createExecutor({
    registry: options.registry,
    policy: createPolicy(options.approval.confirm),
    // 与页面 Agent 一样等 DOM / 平滑滚动落定，再复查可见性、取变更证据。
    settle: defaultSettle,
  });
  const surface = createSurface({
    registry: options.registry,
    execute: (id, args) => executor.execute(id, args),
    app: options.app ?? "case046-benchmark",
    expose: () => true,
  });
  let active: { requestId: string; input: Record<string, unknown> } | null = null;
  const offApproval = options.approval.subscribe((request) => {
    if (!request || !active) return;
    options.transport.post({
      type: "approval_pending",
      requestId: active.requestId,
      approval: {
        description: request.description,
        // 只回传调用方本来就知道的 wire 参数（通常是 {{p:…}} 代号），
        // 不把 executor 还原后的真实敏感值送进桥。
        args: active.input,
        kind: request.kind,
        approval: request.approval,
        expiresAt: request.expiresAt,
        ...(request.flow ? { flow: request.flow } : {}),
      },
    });
  });
  const server = createSurfaceServer({
    surface,
    transport: options.transport,
    onRequestStart(message: SurfaceRequestMessage) {
      if (!isRecord(message.request) || message.request.method !== "invoke") return;
      active = {
        requestId: message.requestId,
        input: isRecord(message.request.input) ? message.request.input : {},
      };
    },
    onRequestEnd(requestId: string) {
      if (active?.requestId === requestId) active = null;
    },
  });
  return { surface, close: () => { offApproval(); server.close(); } };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
