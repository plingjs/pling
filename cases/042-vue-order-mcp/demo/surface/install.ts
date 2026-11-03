import { createExecutor, createPolicy, type Registry } from "@plingjs/core";
import { defaultSettle } from "@plingjs/agent";
import { createSurface, type AgentSurface } from "@plingjs/surface";
import type { ExternalApproval } from "./approval";
import { createSurfaceServer, type SurfaceRequestMessage } from "./protocol";
import type { SurfaceTransport } from "./transport";

const READ_ACTIONS = new Set(["search_query", "search_enter", "search_submit", "set_status", "toggle_sort"]);

/**
 * 页面侧接线：只开放「只读工具 + 审批」。
 *
 * 删除、编辑、打电话等能力没有进入 allowlist，所以外部 Agent 在 describe 里根本看不到它们。
 * 审批是一条带确认的写操作；确认回调由页面侧的真人面板实现。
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
    app: options.app ?? "case042-order-admin",
    expose: (id) => READ_ACTIONS.has(id) || id.startsWith("approve@order:"),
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
