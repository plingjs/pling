import { createExecutor, createPolicy, type Registry } from "@plingjs/core";
import { defaultSettle } from "@plingjs/agent";
import { createSurface, type AgentSurface } from "@plingjs/surface";
import type { ExternalApproval } from "./approval";
import { createSurfaceServer, type SurfaceRequestMessage } from "./protocol";
import type { SurfaceTransport } from "./transport";

/** 把现有 registry 接到协议边界。演示开放全部已声明能力；生产接入应显式 allowlist。 */
export function installOnboardingSurface(options: {
  registry: Registry;
  approval: ExternalApproval;
  transport: SurfaceTransport;
  app?: string;
}): { surface: AgentSurface; close: () => void } {
  const executor = createExecutor({
    registry: options.registry,
    policy: createPolicy(options.approval.confirm),
    settle: defaultSettle,
  });
  const surface = createSurface({
    registry: options.registry,
    execute: (id, args) => executor.execute(id, args),
    app: options.app ?? "case047-onboarding",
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
