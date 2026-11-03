import { ref, type Ref } from "vue";
import type { SurfaceTransport } from "./transport";

export const BRIDGE_PROTOCOL = "pling.bridge/0.1";
export const DEFAULT_BRIDGE_URL = "ws://127.0.0.1:5201/surface";
export const DEFAULT_BRIDGE_TOKEN = "pling-demo-local";

export type BridgeConnectionState = "disabled" | "connecting" | "connected" | "disconnected";

export interface WebSocketTransportOptions {
  url?: string;
  token?: string;
  app?: string;
  autoConnect?: boolean;
  reconnectMs?: number;
}

export interface WebSocketSurfaceTransport extends SurfaceTransport {
  readonly state: Ref<BridgeConnectionState>;
  readonly url: string;
}

/**
 * 业务页面 → 本机 MCP 桥（仅 loopback）。
 *
 * 浏览器 WebSocket 会自动带上 Origin；桥再校验 path 与一次性演示 token。
 * 这不是生产身份认证，只是防止「随手打开一个网页就能连本机桥」。
 */
export function createWebSocketTransport(options: WebSocketTransportOptions = {}): WebSocketSurfaceTransport {
  const baseUrl = options.url ?? DEFAULT_BRIDGE_URL;
  const token = options.token ?? DEFAULT_BRIDGE_TOKEN;
  const url = withToken(baseUrl, token);
  const state = ref<BridgeConnectionState>(options.autoConnect === false ? "disabled" : "connecting");
  const listeners = new Set<(message: unknown) => void>();
  let socket: WebSocket | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let closed = options.autoConnect === false;

  const connect = (): void => {
    if (closed || typeof WebSocket === "undefined") {
      state.value = "disabled";
      return;
    }
    state.value = "connecting";
    const next = new WebSocket(url);
    socket = next;

    next.addEventListener("open", () => {
      if (socket !== next) return;
      state.value = "connected";
      next.send(
        JSON.stringify({ type: "hello", protocol: BRIDGE_PROTOCOL, app: options.app ?? "case044-order-approval-issued" }),
      );
    });

    next.addEventListener("message", (event) => {
      if (socket !== next) return;
      let message: unknown;
      try {
        message = JSON.parse(String(event.data));
      } catch {
        return;
      }
      for (const listener of listeners) listener(message);
    });

    next.addEventListener("close", () => {
      if (socket === next) socket = null;
      if (closed) return;
      state.value = "disconnected";
      reconnectTimer = setTimeout(connect, options.reconnectMs ?? 1_000);
    });

    next.addEventListener("error", () => {
      // close 会随后到达；统一在 close 里安排重连，避免两个定时器。
    });
  };

  if (!closed) connect();

  return {
    state,
    url,
    post(message) {
      if (typeof WebSocket !== "undefined" && socket?.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify(message));
      }
    },
    subscribe(handler) {
      listeners.add(handler);
      return () => listeners.delete(handler);
    },
    close() {
      closed = true;
      state.value = "disabled";
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = null;
      listeners.clear();
      const current = socket;
      socket = null;
      current?.close(1000, "page closed");
    },
  };
}

function withToken(url: string, token: string): string {
  try {
    const parsed = new URL(url);
    parsed.searchParams.set("token", token);
    return parsed.toString();
  } catch {
    const separator = url.includes("?") ? "&" : "?";
    return `${url}${separator}token=${encodeURIComponent(token)}`;
  }
}
