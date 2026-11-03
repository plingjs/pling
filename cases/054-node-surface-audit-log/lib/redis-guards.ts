import { createHash } from "node:crypto";
import type {
  SurfaceGuardSession,
  SurfaceRateLimiter,
  SurfaceReplayGuard,
} from "@plingjs/surface";

export interface RedisEvalClient {
  /** 与 ioredis / node-redis 的 EVAL 语义一致：keys、args 分开传。 */
  eval(script: string, input: { keys: string[]; args: string[] }): Promise<unknown>;
}

export interface RedisGuardOptions {
  client: RedisEvalClient;
  keyPrefix?: string;
}

/** 与 docs/production/redis-rate-limit.lua 保持一致；固定窗口。 */
export const RATE_LIMIT_SCRIPT = `local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("PEXPIRE", KEYS[1], tonumber(ARGV[2]) * 2)
elseif redis.call("PTTL", KEYS[1]) < 0 then
  redis.call("PEXPIRE", KEYS[1], tonumber(ARGV[2]) * 2)
end

local ttl = redis.call("PTTL", KEYS[1])
if current > tonumber(ARGV[1]) then
  return { 0, current, ttl }
end
return { 1, current, ttl }`;

/** 与 docs/production/redis-replay.lua 保持一致。 */
export const REPLAY_SCRIPT = `if redis.call("SET", KEYS[1], "1", "NX", "PX", tonumber(ARGV[1])) then
  return 1
end
return 0`;

function digest(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function bindingDigest(session: SurfaceGuardSession | null): string {
  return session
    ? digest([session.agentId, session.sessionId, session.userId].join("\u0000"))
    : digest("\u0000open");
}

function normalizePrefix(value: string | undefined, fallback: string): string {
  const prefix = (value ?? fallback).trim().replace(/:+$/, "");
  if (!prefix) throw new Error("Redis keyPrefix 不能为空");
  return prefix;
}

function tuple(value: unknown): [number, number, number] {
  if (!Array.isArray(value) || value.length < 3) throw new Error("Redis 限流脚本返回了非法结果");
  const result = value.slice(0, 3).map(Number);
  if (result.some((item) => !Number.isFinite(item))) throw new Error("Redis 限流脚本返回了非法数字");
  return [result[0]!, result[1]!, result[2]!];
}

/**
 * Redis 固定窗口限流。
 *
 * key 使用服务端稳定绑定（agent/session/user）的 SHA-256，不在 Redis 键中直接写用户标识。
 * 脚本或连接失败直接抛错，由 Surface 转成 RATE_LIMIT_UNAVAILABLE 并 fail-closed。
 */
export function createRedisRateLimiter(options: RedisGuardOptions): SurfaceRateLimiter {
  const prefix = normalizePrefix(options.keyPrefix, "pling:rl");
  return {
    async consume({ session, maxRequests, windowMs, now }) {
      const window = Math.floor(now / windowMs);
      const key = `${prefix}:${window}:${bindingDigest(session)}`;
      const [allowed, _count, ttlMs] = tuple(
        await options.client.eval(RATE_LIMIT_SCRIPT, {
          keys: [key],
          args: [String(maxRequests), String(windowMs)],
        }),
      );
      if (allowed === 1) return { allowed: true };
      if (allowed !== 0) throw new Error("Redis 限流脚本返回了未知判定");
      return { allowed: false, retryAfterMs: Math.max(0, ttlMs) };
    },
  };
}

/** key 使用 session + requestId 的 SHA-256；reserve 必须原子，重放返回 false。 */
export function createRedisReplayGuard(options: RedisGuardOptions): SurfaceReplayGuard {
  const prefix = normalizePrefix(options.keyPrefix, "pling:replay");
  return {
    async reserve({ session, requestId, windowMs }) {
      const key = `${prefix}:${bindingDigest(session)}:${digest(requestId)}`;
      const reserved = await options.client.eval(REPLAY_SCRIPT, {
        keys: [key],
        args: [String(windowMs)],
      });
      const value = Number(reserved);
      if (value === 1) return true;
      if (value === 0) return false;
      throw new Error("Redis 防重放脚本返回了非法结果");
    },
  };
}
