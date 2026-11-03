/**
 * 案例 043 的传输抽象。
 *
 * 它刻意留在 demo/，不属于 @plingjs/surface：协议内核只认识 describe / invoke，
 * WebSocket、MCP、postMessage、扩展消息各自实现这条最小接口。
 */

export interface SurfaceTransport {
  post(message: unknown): void;
  subscribe(handler: (message: unknown) => void): () => void;
  close(): void;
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
