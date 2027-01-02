// A prepared release must attest the browser test of its own immutable bytes.
// This is a binding to the trusted prepare job, not a signed external proof.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expandWorkspacePackages } from "./pack-packages.mjs";

export const BROWSER_GATE = "installed-todo-mcp-v1";
export const BROWSER_CHECKS = [
  "authenticated-seed",
  "pair-and-discover",
  "add-readback",
  "toggle-readback",
  "pending-delete-no-write",
  "deny-readback",
  "revoke-old-session",
  "narrowed-record-scope",
  "approve-readback",
  "no-model-or-page-errors",
];
export const receiptDigest = (text) =>
  createHash("sha256").update(text).digest("hex");

export async function browserPackageNames(root) {
  const seeds = [];
  for (const path of [
    "examples/apps/todo-surface-auth",
    "services/surface-gateway",
  ]) {
    const pkg = JSON.parse(
      await readFile(join(root, path, "package.json"), "utf8")
    );
    seeds.push(
      ...Object.keys(pkg.dependencies ?? {}).filter((name) =>
        name.startsWith("@plingjs/")
      )
    );
  }
  return expandWorkspacePackages(root, seeds);
}

export async function assertBrowserProof(dir, receiptText, expectedNames) {
  const receipt = JSON.parse(receiptText);
  const proof = JSON.parse(
    await readFile(join(dir, "browser-acceptance.json"), "utf8")
  );
  const expected = receipt.packages
    .filter((p) => expectedNames.includes(p.name))
    .map(({ name, integrity }) => ({ name, integrity }));
  if (
    expected.length !== expectedNames.length ||
    proof.gate !== BROWSER_GATE ||
    proof.receiptSha256 !== receiptDigest(receiptText) ||
    proof.commit !== receipt.commit ||
    proof.version !== receipt.version ||
    proof.runId !== receipt.runId ||
    typeof proof.browserVersion !== "string" ||
    !proof.browserVersion ||
    JSON.stringify(proof.packages) !== JSON.stringify(expected) ||
    JSON.stringify(proof.checks) !== JSON.stringify(BROWSER_CHECKS) ||
    proof.modelRequests !== 0
  )
    throw Error("Release browser acceptance proof mismatch");
  const lockText = await readFile(
    join(dir, "browser-package-lock.json"),
    "utf8"
  );
  if (proof.lockSha256 !== receiptDigest(lockText))
    throw Error("Release browser lock digest mismatch");
  const lock = JSON.parse(lockText);
  const locked = Object.entries(lock.packages ?? {}).filter(([path]) =>
    path.includes("node_modules/@plingjs/")
  );
  if (locked.length !== expected.length)
    throw Error("Release browser lock Pling graph mismatch");
  for (const [path, pkg] of locked) {
    const entry = receipt.packages.find(
      (p) => path === `node_modules/${p.name}` && expectedNames.includes(p.name)
    );
    if (
      !entry ||
      pkg.link ||
      pkg.version !== receipt.version ||
      pkg.integrity !== entry.integrity ||
      pkg.resolved !== `file:packs/${entry.file}`
    )
      throw Error("Release browser lock Pling graph mismatch");
  }
  return proof;
}

export async function assertConsumerRecoveryProof(dir, receiptText) {
  const receipt = JSON.parse(receiptText);
  const prior = receipt.baseline?.packages?.find(
    (p) => p.name === "@plingjs/core"
  );
  const candidate = receipt.packages.find((p) => p.name === "@plingjs/core");
  const proof = JSON.parse(
    await readFile(join(dir, "consumer-recovery.json"), "utf8")
  );
  if (
    !prior ||
    !candidate ||
    proof.gate !== "exact-core-lock-recovery-v1" ||
    proof.receiptSha256 !== receiptDigest(receiptText) ||
    proof.priorVersion !== receipt.baseline.previousVersion ||
    proof.priorIntegrity !== prior.integrity ||
    proof.candidateVersion !== receipt.version ||
    proof.candidateIntegrity !== candidate.integrity
  ) {
    throw Error("Release consumer recovery proof mismatch");
  }
}
