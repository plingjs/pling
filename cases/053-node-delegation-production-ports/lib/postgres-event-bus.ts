import type {
  DelegationEventBus,
  DelegationInvalidationEvent,
} from "@plingjs/delegation";
import type { SqlClient } from "./postgres-client";
import { delegationEventDedupeKey, publicDelegationEvent } from "./outbox";

interface OutboxRow {
  event_id: string | number;
  payload: DelegationInvalidationEvent;
}

export interface PostgresOutboxEventBusOptions {
  sql: SqlClient;
  pollMs?: number;
  batchSize?: number;
}

export interface PostgresOutboxEventBus extends DelegationEventBus {
  /** 初始化本地游标；在开始接 SSE 前 await 一次。 */
  ready(): Promise<void>;
  /** 测试 / 运维用：立即拉取一批 outbox 行。 */
  flush(): Promise<void>;
  size(): number;
}

/**
 * 每个实例一个本地游标的 outbox 消费者。
 *
 * store 已把事件与凭证变化写在同一事务；handler 的 publish 只用同一个 dedupeKey 补写一次，
 * 不会重复入队。每个实例从自己的 event_id 游标读取全部新事件并分发给本地 SSE。
 * 这只适合“每实例都轮询 outbox”的参考实现；大规模部署应把轮询换成 Redis/NATS 扇出。
 */
export function createPostgresOutboxEventBus(
  options: PostgresOutboxEventBusOptions,
): PostgresOutboxEventBus {
  const { sql } = options;
  const pollMs = Math.max(0, options.pollMs ?? 50);
  const batchSize = Math.max(1, Math.floor(options.batchSize ?? 100));
  const byUser = new Map<string, Set<(event: DelegationInvalidationEvent) => void>>();
  let closed = false;
  let lastId = 0;
  let polling: Promise<void> | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;

  const readyPromise = (async () => {
    const result = await sql.query<{ max_id: string | number | null }>(
      "select coalesce(max(event_id), 0)::text as max_id from delegation_outbox",
    );
    lastId = Number(result.rows[0]?.max_id ?? 0);
  })();

  const deliver = (event: DelegationInvalidationEvent): void => {
    if (closed) return;
    const listeners = byUser.get(event.userId);
    if (!listeners) return;
    for (const listener of [...listeners]) {
      try {
        listener(event);
      } catch {
        // 一个断开的 SSE 不能阻塞其它订阅者。
      }
    }
  };

  const doPoll = async (): Promise<void> => {
    await readyPromise;
    if (closed) return;
    const result = await sql.query<OutboxRow>(
      `select event_id::text as event_id, payload
         from delegation_outbox
        where event_id > $1
        order by event_id asc
        limit $2`,
      [lastId, batchSize],
    );
    for (const row of result.rows) {
      const event = publicDelegationEvent(row.payload);
      if (event) deliver(event);
      lastId = Math.max(lastId, Number(row.event_id));
    }
  };

  const flush = (): Promise<void> => {
    if (polling) return polling;
    polling = doPoll().finally(() => {
      polling = null;
    });
    return polling;
  };

  if (pollMs > 0) {
    timer = setInterval(() => {
      void flush().catch(() => undefined);
    }, pollMs);
    timer.unref?.();
  }

  const publish = async (event: DelegationInvalidationEvent): Promise<void> => {
    await readyPromise;
    if (closed) return;
    const safe = publicDelegationEvent(event);
    if (!safe) return;
    await sql.query(
      `insert into delegation_outbox (dedupe_key, user_id, payload)
       values ($1, $2, $3::jsonb)
       on conflict (dedupe_key) do nothing`,
      [delegationEventDedupeKey(safe), safe.userId, JSON.stringify(safe)],
    );
    await flush();
  };

  const subscribe = (
    userId: string,
    listener: (event: DelegationInvalidationEvent) => void,
  ): (() => void) => {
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

  const close = (): void => {
    closed = true;
    if (timer !== undefined) clearInterval(timer);
    byUser.clear();
  };

  return {
    subscribe,
    publish,
    close,
    ready: () => readyPromise,
    flush,
    size: () => [...byUser.values()].reduce((total, listeners) => total + listeners.size, 0),
  };
}
