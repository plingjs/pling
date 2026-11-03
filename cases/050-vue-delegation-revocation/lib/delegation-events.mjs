/**
 * 进程内事件总线：按 userId 隔离订阅者。
 *
 * 生产实现应换成 Redis Pub/Sub、NATS 或数据库 outbox，才能跨副本广播；这里的接口
 * 刻意保持很小，方便替换。事件只包含关联 id 与失效原因，不含 token 或业务参数。
 */
export function createDelegationEventHub() {
  const byUser = new Map();
  let closed = false;

  const subscribe = (userId, listener) => {
    if (closed || typeof userId !== "string" || !userId || typeof listener !== "function") {
      return () => {};
    }
    const listeners = byUser.get(userId) ?? new Set();
    listeners.add(listener);
    byUser.set(userId, listeners);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) byUser.delete(userId);
    };
  };

  const publish = (event) => {
    if (closed || !event || typeof event.userId !== "string") return;
    const listeners = byUser.get(event.userId);
    if (!listeners) return;
    for (const listener of [...listeners]) {
      try {
        listener(event);
      } catch {
        // 一个订阅者断开 / 抛错不能让其他订阅者或业务请求失败。
      }
    }
  };

  const close = () => {
    closed = true;
    byUser.clear();
  };

  const size = () => [...byUser.values()].reduce((total, listeners) => total + listeners.size, 0);

  return { subscribe, publish, close, size };
}
