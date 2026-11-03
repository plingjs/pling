import { createExecutor, createPolicy, type Confirm, type Registry } from "@plingjs/core";
import { defaultSettle } from "@plingjs/agent";
import { createSurface, type AgentSurface } from "@plingjs/surface";
import { createSurfaceServer } from "./protocol";
import { createBroadcastTransport, type SurfaceTransport } from "./transport";

const READ_ACTIONS = new Set(["search_query", "search_enter", "search_submit", "set_status", "toggle_sort"]);

/**
 * 页面侧接线：只开放「只读工具 + 审批」。
 *
 * 删除、编辑、打电话等能力没有进入 allowlist，所以外部 Agent 在 describe 里根本看不到它们。
 * 审批是一条带确认的写操作；确认回调由页面侧的真人面板实现。
 */
export function installOrderSurface(options: {
  registry: Registry;
  confirm: Confirm;
  channel?: string;
  app?: string;
  /** 测试 / 其他宿主可注入传输；省略时用同源 BroadcastChannel。 */
  transport?: SurfaceTransport;
}): { surface: AgentSurface; close: () => void } {
  const executor = createExecutor({
    registry: options.registry,
    policy: createPolicy(options.confirm),
    // 与页面 Agent 一样等 DOM / 平滑滚动落定，再复查可见性、取变更证据。
    settle: defaultSettle,
  });
  const surface = createSurface({
    registry: options.registry,
    execute: (id, args) => executor.execute(id, args),
    app: options.app ?? "case041-order-admin",
    expose: (id) => READ_ACTIONS.has(id) || id.startsWith("approve@order:"),
  });
  const transport = options.transport ?? createBroadcastTransport(options.channel);
  const server = createSurfaceServer({ surface, transport });
  return { surface, close: () => server.close() };
}
