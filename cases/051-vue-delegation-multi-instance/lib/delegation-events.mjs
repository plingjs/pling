import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readSync, statSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname } from "node:path";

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

function publicEvent(event) {
  return {
    type: "credential_revoked",
    reason: event.reason === "rotated" ? "rotated" : "revoked",
    at: event.at,
    credentialId: event.credentialId,
    delegationId: event.delegationId,
    sessionId: event.sessionId,
    userId: event.userId,
    agentId: event.agentId,
    ...(event.replacedBy === undefined ? {} : { replacedBy: event.replacedBy }),
  };
}

/**
 * 追加日志版跨进程事件总线。
 *
 * 每个实例从日志尾部开始轮询；新事件写入后，同实例立即分发，其它实例在下一次
 * poll 时读到。生产实现应换成 Redis Pub/Sub、NATS 或数据库 outbox，不能依赖
 * 本地文件做多副本广播。
 */
export function createSharedFileDelegationEventBus(options = {}) {
  if (typeof options.filePath !== "string" || !options.filePath.trim()) {
    throw new Error("filePath 必须是非空字符串");
  }
  const filePath = options.filePath;
  const pollMs = Math.max(10, options.pollMs ?? 50);
  const now = options.now ?? (() => Date.now());
  const byUser = new Map();
  const seen = new Set();
  let closed = false;
  let buffer = "";
  let offset = 0;

  mkdirSync(dirname(filePath), { recursive: true });
  if (!existsSync(filePath)) writeFileSync(filePath, "", { mode: 0o600 });
  offset = statSync(filePath).size;

  const deliver = (entry) => {
    if (!entry || typeof entry._eventId !== "string" || seen.has(entry._eventId)) return;
    seen.add(entry._eventId);
    if (seen.size > 4_096) {
      const oldest = seen.values().next().value;
      if (oldest) seen.delete(oldest);
    }
    const listeners = byUser.get(entry.userId);
    if (!listeners) return;
    const event = publicEvent(entry);
    for (const listener of [...listeners]) {
      try {
        listener(event);
      } catch {
        // 一个断开的 SSE 连接不能阻塞其它监听者或业务请求。
      }
    }
  };

  const poll = () => {
    if (closed) return;
    let size;
    try {
      size = statSync(filePath).size;
    } catch {
      return;
    }
    if (size < offset) {
      offset = 0;
      buffer = "";
    }
    if (size === offset) return;
    const length = size - offset;
    const bufferBytes = Buffer.alloc(length);
    const fd = openSync(filePath, "r");
    try {
      readSync(fd, bufferBytes, 0, length, offset);
    } finally {
      closeSync(fd);
    }
    offset = size;
    buffer += bufferBytes.toString("utf8");
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        deliver(JSON.parse(line));
      } catch {
        // 坏日志行不能打断后续事件。
      }
    }
  };

  const timer = setInterval(poll, pollMs);
  timer.unref?.();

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
    const entry = { ...publicEvent(event), _eventId: randomUUID(), _publishedAt: now() };
    appendFileSync(filePath, `${JSON.stringify(entry)}\n`, { mode: 0o600 });
    // 本实例不等待轮询，避免当前页面比其它实例更晚知道自己撤销。
    deliver(entry);
  };

  const close = () => {
    closed = true;
    clearInterval(timer);
    byUser.clear();
  };

  const size = () => [...byUser.values()].reduce((total, listeners) => total + listeners.size, 0);

  return { subscribe, publish, close, size, filePath };
}
