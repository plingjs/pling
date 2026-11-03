// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { assertDelegationStoreConformance } from "@plingjs/delegation/testing";
import { createSharedDelegationStore } from "../lib/delegation-store.mjs";

const dirs = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("052 · 企业文件适配器一致性", () => {
  it("文件 store 通过 @plingjs/delegation/testing 的生命周期不变量", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pling-052-conformance-"));
    dirs.push(dir);
    const store = createSharedDelegationStore({ filePath: join(dir, "credentials.json"), ttlMs: 60_000 });

    const report = await assertDelegationStoreConformance(store, {
      expiryTtlMs: 30,
      expiryWaitMs: 80,
    });

    expect(report.ok).toBe(true);
    expect(report.checks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "issue:normalizes-scope", ok: true }),
        expect.objectContaining({ name: "refresh:rotates-token-and-preserves-identity", ok: true }),
        expect.objectContaining({ name: "revoke:invalidates-immediately", ok: true }),
        expect.objectContaining({ name: "expiry:fails-closed", ok: true }),
      ]),
    );
  });
});
