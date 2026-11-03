// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createSharedFileDelegationEventBus } from "../lib/delegation-events.mjs";

const dirs = [];
const buses = [];

afterEach(() => {
  for (const bus of buses.splice(0)) bus.close();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function setup() {
  const dir = mkdtempSync(join(tmpdir(), "pling-052-events-"));
  dirs.push(dir);
  const filePath = join(dir, "events.jsonl");
  const a = createSharedFileDelegationEventBus({ filePath, pollMs: 20 });
  const b = createSharedFileDelegationEventBus({ filePath, pollMs: 20 });
  buses.push(a, b);
  return { a, b, filePath };
}

const event = (userId, overrides = {}) => ({
  type: "credential_revoked",
  reason: "revoked",
  at: 123,
  credentialId: "dcr_1",
  delegationId: "del_1",
  sessionId: "ses_1",
  userId,
  agentId: "codex",
  ...overrides,
});

function nextEvent(bus, userId) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout waiting for shared event")), 1_000);
    const unsubscribe = bus.subscribe(userId, (value) => {
      clearTimeout(timer);
      unsubscribe();
      resolve(value);
    });
  });
}

describe("052 · 跨进程事件日志", () => {
  it("实例 A 发布，实例 B 通过共享日志收到同一安全事件", async () => {
    const { a, b } = setup();
    const received = nextEvent(b, "u1");
    a.publish(event("u1"));
    expect(await received).toMatchObject({ userId: "u1", sessionId: "ses_1" });
  });

  it("按用户隔离，写入日志前剥离额外字段", async () => {
    const { a, b, filePath } = setup();
    const otherUser = [];
    b.subscribe("u2", (value) => otherUser.push(value));
    const received = nextEvent(b, "u1");
    a.publish(event("u1", { token: "plg_dlg_should_not_escape" }));

    const value = await received;
    expect(value).not.toHaveProperty("token");
    expect(otherUser).toHaveLength(0);
    const raw = readFileSync(filePath, "utf8");
    expect(raw).not.toContain("plg_dlg_");
  });
});
