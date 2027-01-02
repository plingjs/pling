/** Verify consumer recovery using the prior immutable registry artifact and
 * the exact candidate core tarball from this prepare job. Read-only registry.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { receiptDigest } from "./lib/release-browser-proof.mjs";

if (!process.argv[2]) throw Error("Supply verified release bundle directory");
const dir = resolve(process.argv[2]);
const text = await readFile(join(dir, "release-bundle.json"), "utf8");
const receipt = JSON.parse(text);
if (!receipt.baseline) {
  // A no-change prepare rehearsal has no predecessor transition. A live
  // publish still requires a real baseline in npm-release.mjs.
  console.log("No version transition in this read-only rehearsal");
  process.exit(0);
}
const prior = receipt.baseline.packages.find((p) => p.name === "@plingjs/core");
const candidate = receipt.packages.find((p) => p.name === "@plingjs/core");
assert.ok(prior && candidate);
const integrity = (bytes) =>
  "sha512-" + createHash("sha512").update(bytes).digest("base64");
const nextPath = join(dir, candidate.file);
assert.equal(integrity(await readFile(nextPath)), candidate.integrity);
const registry = "https://registry.npmjs.org";
const response = await fetch(registry + "/" + encodeURIComponent(prior.name), {
  cache: "no-store",
  signal: AbortSignal.timeout(20000),
});
assert.equal(response.status, 200);
const metadata = (await response.json()).versions?.[
  receipt.baseline.previousVersion
]?.dist;
assert.equal(metadata?.integrity, prior.integrity);
const url = new URL(metadata.tarball);
assert.equal(url.origin, registry);
const tarball = await fetch(url, {
  cache: "no-store",
  redirect: "error",
  signal: AbortSignal.timeout(60000),
});
assert.equal(tarball.status, 200);
const bytes = Buffer.from(await tarball.arrayBuffer());
assert.equal(integrity(bytes), prior.integrity);
const scratch = await mkdtemp(join(tmpdir(), "pling-prior-core-"));
try {
  const oldPath = join(scratch, "prior-core.tgz");
  await writeFile(oldPath, bytes);
  const result = spawnSync(
    process.execPath,
    [
      join(import.meta.dirname, "test-npm-consumer-recovery.mjs"),
      oldPath,
      nextPath,
    ],
    {
      env: process.env,
      stdio: "inherit",
      timeout: 120_000,
    }
  );
  if (result.error || result.status !== 0)
    throw Error(
      `Consumer recovery fixture failed: ${
        result.error?.message ?? result.status
      }`
    );
  await writeFile(
    join(dir, "consumer-recovery.json"),
    JSON.stringify(
      {
        receiptSha256: receiptDigest(text),
        priorVersion: receipt.baseline.previousVersion,
        priorIntegrity: prior.integrity,
        candidateVersion: receipt.version,
        candidateIntegrity: candidate.integrity,
        gate: "exact-core-lock-recovery-v1",
      },
      null,
      2
    ) + "\n",
    { flag: "wx" }
  );
} finally {
  await rm(scratch, { recursive: true, force: true });
}
