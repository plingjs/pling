/**
 * 案例 041 的最小传输层。
 *
 * 它刻意留在 demo/，不属于 @plingjs/surface：协议内核只认识 describe / invoke，
 * postMessage、MCP、扩展消息应当各自复用协议语义，而不是把传输塞进内核。
 */
export const SURFACE_CHANNEL = "pling.case041.surface";

export interface SurfaceTransport {
  post(message: unknown): void;
  subscribe(handler: (message: unknown) => void): () => void;
  close(): void;
}

/** 浏览器里的同源跨标签页通道。BroadcastChannel 不会把消息回送给发送者。 */
export function createBroadcastTransport(name = SURFACE_CHANNEL): SurfaceTransport {
  const channel = new BroadcastChannel(name);
  return {
    post: (message) => channel.postMessage(message),
    subscribe(handler) {
      const listener = (event: MessageEvent) => handler(event.data);
      channel.addEventListener("message", listener);
      return () => channel.removeEventListener("message", listener);
    },
    close: () => channel.close(),
  };
}

/** 测试用：两个端点，消息异步送达，行为接近真实传输。 */
export function createMemoryTransportPair(): [SurfaceTransport, SurfaceTransport] {
  const listeners: [Set<(message: unknown) => void>, Set<(message: unknown) => void>] = [new Set(), new Set()];
  let closed = false;
  const make = (own: 0 | 1, other: 0 | 1): SurfaceTransport => ({
    post(message) {
      if (closed) return;
      queueMicrotask(() => {
        if (closed) return;
        for (const listener of listeners[other]) listener(message);
      });
    },
    subscribe(handler) {
      listeners[own].add(handler);
      return () => listeners[own].delete(handler);
    },
    close() {
      closed = true;
      listeners[0].clear();
      listeners[1].clear();
    },
  });
  return [make(0, 1), make(1, 0)];
}
