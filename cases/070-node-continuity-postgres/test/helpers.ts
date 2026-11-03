import { PGlite } from "@electric-sql/pglite";
import type { ResidencyEnvelope } from "@plingjs/agent";
import { createPgliteSqlClient, type SqlClient } from "../lib/sql";
import { ensureContinuitySchema } from "../lib/schema";

export interface FakeClock {
  now(): number;
  advance(ms: number): void;
  set(value: number): void;
}

export function fakeClock(start = 1_700_000_000_000): FakeClock {
  let value = start;
  return {
    now: () => value,
    advance: (ms) => {
      value += ms;
    },
    set: (next) => {
      value = next;
    },
  };
}

export async function freshDatabase(): Promise<{ db: PGlite; sql: SqlClient }> {
  const db = new PGlite();
  const sql = createPgliteSqlClient(db);
  await ensureContinuitySchema(sql);
  return { db, sql };
}

export function envelope(
  sessionId: string,
  options: {
    summary?: string;
    goal?: string;
    message?: string;
  } = {},
): ResidencyEnvelope {
  return {
    version: 2,
    sessionId,
    revision: 1,
    status: "active",
    ...(options.goal ? { goal: options.goal } : {}),
    summary: options.summary ?? "checkpoint",
    messages: options.message
      ? [{ role: "user", content: options.message }]
      : [],
    events: [],
    updatedAt: 1,
  };
}

export function errorCode(error: unknown): string | null {
  if (!error || typeof error !== "object") return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : null;
}
