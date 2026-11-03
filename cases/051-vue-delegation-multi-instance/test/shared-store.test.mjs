// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createSharedDelegationStore } from "../lib/delegation-store.mjs";

const dirs = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function filePath() {
  const dir = mkdtempSync(join(tmpdir(), "pling-051-store-"));
  dirs.push(dir);
  return join(dir, "credentials.json");
}

function codeOf(fn) {
  try {
    fn();
  } catch (error) {
    return error.code;
  }
  return "NO_ERROR";
}

describe("051 · 共享凭证存储", () => {
  it("两个实例读取同一份持久化状态；撤销后新实例也立即拒绝", () => {
    const path = filePath();
    const instanceA = createSharedDelegationStore({ filePath: path, ttlMs: 60_000 });
    const instanceB = createSharedDelegationStore({ filePath: path, ttlMs: 60_000 });

    const issued = instanceA.issue({ userId: "user-1", agentId: "codex", scope: ["search_tickets"] });
    expect(instanceB.introspect({ token: issued.token })).toMatchObject({
      userId: "user-1",
      sessionId: issued.sessionId,
      delegationId: issued.delegationId,
    });

    instanceA.revoke({ token: issued.token, userId: "user-1" });
    expect(codeOf(() => instanceB.introspect({ token: issued.token }))).toBe("DELEGATION_REVOKED");

    const restarted = createSharedDelegationStore({ filePath: path, ttlMs: 60_000 });
    expect(codeOf(() => restarted.introspect({ token: issued.token }))).toBe("DELEGATION_REVOKED");
  });

  it("跨实例轮换保持 session / delegation，旧 token 在所有实例失效", () => {
    const path = filePath();
    const instanceA = createSharedDelegationStore({ filePath: path, ttlMs: 60_000 });
    const instanceB = createSharedDelegationStore({ filePath: path, ttlMs: 60_000 });
    const first = instanceA.issue({ userId: "u", agentId: "a", scope: ["read"] });

    const second = instanceB.refresh({ token: first.token, userId: "u" });
    expect(second.sessionId).toBe(first.sessionId);
    expect(second.delegationId).toBe(first.delegationId);
    expect(instanceA.introspect({ token: second.token }).credentialId).toBe(second.credentialId);
    expect(codeOf(() => instanceA.introspect({ token: first.token }))).toBe("DELEGATION_REVOKED");
  });

  it("共享文件只保存 token 哈希，不保存 bearer token", () => {
    const path = filePath();
    const store = createSharedDelegationStore({ filePath: path, ttlMs: 60_000 });
    const issued = store.issue({ userId: "u", agentId: "a", scope: ["read"] });
    const raw = readFileSync(path, "utf8");

    expect(raw).not.toContain(issued.token);
    expect(raw).not.toContain("plg_dlg_");
    expect(raw).toContain("tokenHash");
  });
});
