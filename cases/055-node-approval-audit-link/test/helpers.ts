import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { createPgliteSqlClient, type SqlClient } from "../lib/postgres-client";
import { RATE_LIMIT_SCRIPT, REPLAY_SCRIPT, type RedisEvalClient } from "../lib/redis-guards";

const SCHEMA = readFileSync(
  fileURLToPath(new URL("../../../docs/production/postgres-schema.sql", import.meta.url)),
  "utf8",
);

export async function freshDatabase(): Promise<{ db: PGlite; sql: SqlClient }> {
  const db = new PGlite();
  await db.exec(SCHEMA);
  return { db, sql: createPgliteSqlClient(db) };
}

export interface FakeRedisClock {
  now(): number;
  set(value: number): void;
  advance(ms: number): void;
}

export function fakeRedisClock(start = Date.now()): FakeRedisClock {
  let value = start;
  return {
    now: () => value,
    set: (next) => {
      value = next;
    },
    advance: (ms) => {
      value += ms;
    },
  };
}

/** 只实现两个参考 Lua 脚本用到的语义；用于两副本契约测试，不声称替代真实 Redis。 */
export function createFakeRedisEval(clock: FakeRedisClock): RedisEvalClient & {
  keys(): string[];
  values(): Array<{ key: string; value: string; expiresAt: number }>;
} {
  const entries = new Map<string, { value: string; expiresAt: number; count: number }>();
  const seenKeys: string[] = [];

  return {
    async eval(script, { keys, args }) {
      const key = keys[0];
      if (!key) throw new Error("fake redis: missing key");
      seenKeys.push(key);
      const now = clock.now();
      const existing = entries.get(key);
      if (existing && existing.expiresAt <= now) entries.delete(key);

      if (script === REPLAY_SCRIPT) {
        if (entries.has(key)) return 0;
        entries.set(key, { value: "1", expiresAt: now + Number(args[0]), count: 1 });
        return 1;
      }

      if (script === RATE_LIMIT_SCRIPT) {
        const windowMs = Number(args[1]);
        const current = entries.get(key) ?? { value: "1", expiresAt: now + windowMs * 2, count: 0 };
        current.count += 1;
        entries.set(key, current);
        const ttl = Math.max(0, current.expiresAt - now);
        return [current.count <= Number(args[0]) ? 1 : 0, current.count, ttl];
      }

      throw new Error("fake redis: unknown script");
    },
    keys: () => [...seenKeys],
    values: () => [...entries].map(([key, entry]) => ({ key, value: entry.value, expiresAt: entry.expiresAt })),
  };
}
