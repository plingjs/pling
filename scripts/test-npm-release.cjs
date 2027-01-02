const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { planTagRestore } = require("./lib/release-recovery.mjs");
const { ALL_PACKAGES } = require("./lib/pack-packages.mjs");
const { BROWSER_GATE, BROWSER_CHECKS, receiptDigest } = require("./lib/release-browser-proof.mjs");

// Isolated fake registry and fake npm binary. No credentials or network.
const repo = path.resolve(__dirname, "..");
if (!process.argv[2]) throw new Error("Supply the verified bundle directory");
const artifacts = path.resolve(process.argv[2]);
const receiptPath = path.join(artifacts, "release-bundle.json");
// CI's pack smoke supplies exactly the tested bytes without invoking a live
// release plan or touching a registry. The release workflow supplies a receipt.
const receipt = fs.existsSync(receiptPath) ? JSON.parse(fs.readFileSync(receiptPath)) : (() => {
  const { version } = JSON.parse(fs.readFileSync(path.join(repo, ".github/npm-release.json")));
  const packages = ALL_PACKAGES.map(name => {
    const file = `plingjs-${name.slice("@plingjs/".length)}-${version}.tgz`;
    return { name, file, integrity: "sha512-" + createHash("sha512").update(fs.readFileSync(path.join(artifacts, file))).digest("base64") };
  });
  const commit = spawnSync("git", ["rev-parse", "HEAD"], { cwd: repo, encoding: "utf8" }).stdout.trim();
  return { version, tag: `candidate-${version}`, commit, packages };
})();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pling-release-mock-"));
const mockRepo = path.join(tmp, "repo"), scripts = path.join(mockRepo, "scripts"), bin = path.join(tmp, "bin");
fs.mkdirSync(path.join(scripts, "lib"), { recursive: true });
fs.mkdirSync(path.join(mockRepo, ".github"), { recursive: true });
fs.mkdirSync(bin);
for (const file of ["scripts/npm-release.mjs", "scripts/lib/pack-packages.mjs", "scripts/lib/release-browser-proof.mjs"]) {
  fs.copyFileSync(path.join(repo, file), path.join(mockRepo, file));
}
for (const entry of receipt.packages) {
  const file = path.join("packages", entry.name.slice("@plingjs/".length), "package.json");
  fs.mkdirSync(path.dirname(path.join(mockRepo, file)), { recursive: true });
  fs.copyFileSync(path.join(repo, file), path.join(mockRepo, file));
}
for (const file of ["examples/apps/todo-surface-auth/package.json", "services/surface-gateway/package.json"]) {
  fs.mkdirSync(path.dirname(path.join(mockRepo, file)), { recursive: true });
  fs.copyFileSync(path.join(repo, file), path.join(mockRepo, file));
}
const version = receipt.version, prev = "0.0.0", tag = receipt.tag;
const stateFile = path.join(tmp, "state.json"), calls = path.join(tmp, "calls.jsonl");
const history = path.join(tmp, "history"), journal = path.join(tmp, "journal");
// Bind the mock receipt to a fake workflow run, without changing the tarballs.
const runId = String(receipt.runId ?? 12345);
const mockArtifacts = path.join(tmp, "artifacts");
fs.mkdirSync(mockArtifacts);
for (const entry of receipt.packages) fs.copyFileSync(path.join(artifacts, entry.file), path.join(mockArtifacts, entry.file));
const mockReceipt = path.join(mockArtifacts, "release-bundle.json");
const priorIntegrity = name => "sha512-" + createHash("sha512").update("fake-prior:" + name).digest("base64");
const mockBundle = { ...receipt, testOnly: false, runId, baseline: { previousVersion: prev, packages: receipt.packages.map(e => ({
  name: e.name, integrity: priorIntegrity(e.name), tags: { latest: prev, next: prev },
})) } };
fs.writeFileSync(mockReceipt, JSON.stringify(mockBundle) + "\n");
// Synthetic attestation is only for the isolated fake registry. The real
// prepare workflow produces its own gate proof after actual browser execution.
const browserNames = JSON.parse(spawnSync(process.execPath, ["--input-type=module", "-e",
  "import {browserPackageNames} from './scripts/lib/release-browser-proof.mjs'; console.log(JSON.stringify(await browserPackageNames(process.cwd())))"],
  { cwd: mockRepo, encoding: "utf8" }).stdout);
const proofPath = path.join(mockArtifacts, "browser-acceptance.json");
const browserLockPath = path.join(mockArtifacts, "browser-package-lock.json");
const browserLockText = JSON.stringify({ packages: Object.fromEntries(receipt.packages.filter(p => browserNames.includes(p.name))
  .map(p => [`node_modules/${p.name}`, { version, integrity: p.integrity, resolved: `file:packs/${p.file}` }])) });
fs.writeFileSync(browserLockPath, browserLockText);

const proof = { gate: BROWSER_GATE, receiptSha256: receiptDigest(fs.readFileSync(mockReceipt, "utf8")),
  version, commit: receipt.commit, runId, browserVersion: "mock-only", modelRequests: 0, lockSha256: receiptDigest(browserLockText),
  checks: BROWSER_CHECKS, packages: receipt.packages.filter(p => browserNames.includes(p.name)).map(({ name, integrity }) => ({ name, integrity })) };
fs.writeFileSync(proofPath, JSON.stringify(proof));
const recoveryPath = path.join(mockArtifacts, "consumer-recovery.json");
const core = receipt.packages.find(p => p.name === "@plingjs/core");
const recoveryProof = { gate: "exact-core-lock-recovery-v1", receiptSha256: receiptDigest(fs.readFileSync(mockReceipt, "utf8")),
  priorVersion: prev, priorIntegrity: priorIntegrity(core.name), candidateVersion: version, candidateIntegrity: core.integrity };
fs.writeFileSync(recoveryPath, JSON.stringify(recoveryProof));


fs.writeFileSync(path.join(mockRepo, ".github/npm-release.json"), JSON.stringify({ version, previousVersion: prev, publish: true }));
fs.writeFileSync(path.join(tmp, "fetch.mjs"), `
import fs from "node:fs";
const delay = JSON.parse(process.env.MOCK_DELAY || "{}");
let clock = 0, seen = 0;
// Advance a virtual monotonic clock instead of sleeping minutes in CI.
Object.defineProperty(globalThis, "performance", {value:{now:()=>clock}});
globalThis.setTimeout = (callback, ms) => { clock += ms; queueMicrotask(callback); };
globalThis.fetch = async url => {
  if (!String(url).startsWith("https://registry.npmjs.org/")) throw Error("Unexpected URL");
  const pkg = decodeURIComponent(String(url).slice("https://registry.npmjs.org/".length));
  const info = JSON.parse(fs.readFileSync(process.env.MOCK_STATE, "utf8"))[pkg];
  const receipt = JSON.parse(fs.readFileSync(process.env.MOCK_RECEIPT, "utf8"));
  if (pkg === delay.name && info?.versions[receipt.version]) {
    if (delay.kind === "version" && seen++ < delay.polls) {
      delete info.versions[receipt.version];
      if (!delay.advertised) delete info["dist-tags"][receipt.tag];
    } else if (delay.kind === "tag" &&
      info["dist-tags"][delay.channel] === receipt.version && seen++ < delay.polls) {
      info["dist-tags"][delay.channel] = "0.0.0";
    }
  }
  return new Response(JSON.stringify(info), {status:info?200:404});
};`);
fs.writeFileSync(path.join(bin, "npm"), `#!/usr/bin/env node
const fs = require("node:fs"), path = require("node:path");
const args = process.argv.slice(2), state = JSON.parse(fs.readFileSync(process.env.MOCK_STATE)),
  receipt = JSON.parse(fs.readFileSync(process.env.MOCK_RECEIPT));
fs.appendFileSync(process.env.MOCK_CALLS, JSON.stringify(args) + "\\n");
if (!args.includes("--fetch-retries=0")) process.exit(8);
let key;
if (args[0] === "publish") {
  const e = receipt.packages.find(p => p.file === path.basename(args[1]));
  if (!e || args[args.indexOf("--tag") + 1] !== receipt.tag || state[e.name].versions[receipt.version]) process.exit(4);
  state[e.name].versions[receipt.version] = {dist:{integrity:e.integrity}};
  state[e.name]["dist-tags"][receipt.tag] = receipt.version;
  key = e.name;
} else if (args[0] === "dist-tag" && args[1] === "add") {
  const at = args[2].lastIndexOf("@"), name = args[2].slice(0,at), v = args[2].slice(at+1);
  if (!state[name].versions[v]) process.exit(5);
  state[name]["dist-tags"][args[3]] = v;
  key = args[3] + ":" + name;
} else process.exit(6);
fs.writeFileSync(process.env.MOCK_STATE, JSON.stringify(state));
// The write was accepted, but the command's response was lost.
if (key === process.env.MOCK_LOST_RESPONSE) process.exit(7);
`, { mode: 0o755 });

const env = { ...process.env, PATH: bin + ":" + process.env.PATH, GITHUB_ACTIONS: "true",
  GITHUB_REPOSITORY: "plingjs/pling", GITHUB_REF: "refs/heads/main", GITHUB_SHA: receipt.commit,
  GITHUB_RUN_ID: runId, GITHUB_EVENT_NAME: "push", PLING_RELEASE_HISTORY_DIR: history,
  PLING_RELEASE_JOURNAL_DIR: journal, MOCK_STATE: stateFile, MOCK_CALLS: calls, MOCK_RECEIPT: mockReceipt };
const blank = () => Object.fromEntries(receipt.packages.map(e => [e.name, {
  versions: { [prev]: { dist: { integrity: priorIntegrity(e.name) } } },
  "dist-tags": { latest: prev, next: prev },
}]));
const save = state => fs.writeFileSync(stateFile, JSON.stringify(state));
const read = () => JSON.parse(fs.readFileSync(stateFile, "utf8"));
const requests = () => fs.readFileSync(calls, "utf8").trim().split("\n").filter(Boolean).map(JSON.parse);
const published = () => {
  const state = blank();
  for (const e of receipt.packages) {
    state[e.name].versions[version] = { dist: { integrity: e.integrity } };
    state[e.name]["dist-tags"][tag] = version;
  }
  return state;
};
function reset(state) {
  fs.rmSync(history, { recursive: true, force: true });
  fs.mkdirSync(history);
  fs.writeFileSync(calls, "");
  save(state);
}
// Simulate the workflow's immutable pre-write marker and always() journal
// upload. dropJournal models a lost runner, not an acknowledged success.
function execute(mode, attempt = 1, { delay = {}, lostResponse = "", dropJournal = false, extraEnv = {}, bundleDir = mockArtifacts } = {}) {
  fs.rmSync(journal, { recursive: true, force: true });
  fs.mkdirSync(journal);
  // The durable marker exists before the command; only prior markers are
  // downloaded into the history directory of the current runner.
  const pendingStart = path.join(tmp, "pending-start");
  if (["publish", "promote"].includes(mode)) {
    fs.mkdirSync(pendingStart);
    fs.copyFileSync(mockReceipt, path.join(pendingStart, "release-bundle.json"));
  }
  const r = spawnSync(process.execPath, ["--import", path.join(tmp, "fetch.mjs"),
    path.join(scripts, "npm-release.mjs"), mode, bundleDir], {
    env: { ...env, GITHUB_RUN_ATTEMPT: String(attempt), MOCK_DELAY: JSON.stringify(delay),
      MOCK_LOST_RESPONSE: lostResponse, ...extraEnv }, encoding: "utf8", timeout: 60000,
  });
  if (["publish", "promote"].includes(mode)) {
    const start = path.join(history, `release-${mode}-start-${attempt}`);
    fs.renameSync(pendingStart, start);
    if (!dropJournal && fs.existsSync(path.join(journal, "journal.json"))) {
      const dest = path.join(history, `release-${mode}-journal-${attempt}`);
      fs.mkdirSync(dest);
      fs.copyFileSync(path.join(journal, "journal.json"), path.join(dest, "journal.json"));
    }
  }
  return r;
}
function success(r) { assert.equal(r.status, 0, r.stderr); }
function failure(r, message) { assert.notEqual(r.status, 0); assert.match(r.stderr, message); }
const n = receipt.packages.length, first = receipt.packages[0], second = receipt.packages[1];
function assertPublished(state) {
  for (const e of receipt.packages) assert.equal(state[e.name].versions[version].dist.integrity, e.integrity);
}
function assertTags(state, target) {
  for (const e of receipt.packages) for (const channel of ["next", "latest"]) assert.equal(state[e.name]["dist-tags"][channel], target);
}
try {
  let state = blank();
  state[first.name].versions[version] = { dist: { integrity: "bad" } };
  reset(state);
  failure(execute("publish"), /mismatched integrity/);
  assert.equal(requests().length, 0);
  state = blank();
  state[receipt.packages.at(-1).name]["dist-tags"].latest = "999.0.0";
  reset(state);
  failure(execute("publish"), /unexpected latest tag/);
  assert.equal(requests().length, 0);
  reset(blank());
  failure(execute("plan", 2), /Do not rerun prepare/);
  failure(execute("plan", 1, { extraEnv: { GITHUB_EVENT_NAME: "workflow_dispatch" } }), /original main push workflow/);
  assert.equal(requests().length, 0);
  console.log("Integrity/tag collisions and fresh live dispatch or prepare retry stop before mutations");

  reset(blank());
  fs.writeFileSync(proofPath, JSON.stringify({ ...proof, receiptSha256: "bad" }));
  failure(execute("publish"), /browser acceptance proof mismatch/);
  assert.equal(requests().length, 0);
  fs.rmSync(proofPath);
  reset(blank());
  failure(execute("publish"), /browser-acceptance.json/);
  assert.equal(requests().length, 0);
  fs.writeFileSync(proofPath, JSON.stringify(proof));
  console.log("Missing or mismatched browser proof prevents registry mutation");
  reset(blank());
  fs.writeFileSync(browserLockPath, browserLockText + " ");
  failure(execute("publish"), /browser lock digest mismatch/);
  assert.equal(requests().length, 0);
  fs.writeFileSync(browserLockPath, browserLockText);
  console.log("Modified browser lock receipt prevents registry mutation");

  reset(blank());
  fs.writeFileSync(recoveryPath, JSON.stringify({ ...recoveryProof, priorIntegrity: "bad" }));
  failure(execute("publish"), /consumer recovery proof mismatch/);
  assert.equal(requests().length, 0);
  fs.writeFileSync(recoveryPath, JSON.stringify(recoveryProof));
  console.log("Mismatched consumer recovery proof prevents registry mutation");
  reset(blank());
  const originalReceipt = fs.readFileSync(mockReceipt, "utf8");
  fs.writeFileSync(mockReceipt, JSON.stringify({ ...mockBundle, testOnly: true }));
  failure(execute("publish"), /Release bundle receipt mismatch/);
  assert.equal(requests().length, 0);
  fs.writeFileSync(mockReceipt, originalReceipt);
  console.log("CI-only bundle cannot authorize a registry mutation");




  // Exercise actual bundle creation, including the read-only 28-tag snapshot.
  reset(blank());
  const bundleDir = path.join(tmp, "new-bundle");
  fs.mkdirSync(bundleDir);
  for (const entry of receipt.packages) fs.copyFileSync(path.join(mockArtifacts, entry.file), path.join(bundleDir, entry.file));
  success(execute("bundle", 1, { bundleDir }));
  const generated = JSON.parse(fs.readFileSync(path.join(bundleDir, "release-bundle.json")));
  assert.equal(generated.runId, runId);
  assert.deepEqual(generated.packages, receipt.packages);
  assert.deepEqual(generated.baseline.packages, mockBundle.baseline.packages);
  assert.equal(requests().length, 0);
  fs.rmSync(path.join(bundleDir, "release-bundle.json"));
  state = published();
  save(state);
  failure(execute("bundle", 1, { bundleDir }), /candidate occupied/);
  assert.equal(requests().length, 0);
  console.log("Original run bundle records all 28 prior tags and rejects an occupied candidate");


  reset(blank());
  success(execute("publish", 1, { delay: { name: second.name, kind: "version", polls: 36 } }));
  assert.equal(requests().length, n);
  assertPublished(read());
  assertTags(read(), prev);
  success(execute("publish", 2));
  assert.equal(requests().length, n);
  console.log("Acknowledged 3-minute propagation delay and matching retry do not repeat publishes");

  reset(blank());
  failure(execute("publish", 1, { lostResponse: first.name }), /npm publish.*failed/);
  assert.equal(requests().length, 1);
  assert.equal(read()[first.name].versions[version].dist.integrity, first.integrity);
  failure(execute("publish", 2, { delay: { name: first.name, kind: "version", polls: 1000 } }), /stop and reconcile before retry/);
  assert.equal(requests().length, 1);
  assertTags(read(), prev);
  success(execute("publish", 3, { delay: { name: first.name, kind: "version", polls: 36 } }));
  assert.equal(requests().length, n);
  assertPublished(read());
  success(execute("publish", 4));
  assert.equal(requests().length, n);
  console.log("Lost publish response plus hidden tag AND version: no duplicate request; visible receipt resumes untouched packages");

  reset(blank());
  failure(execute("publish", 1, { lostResponse: first.name, dropJournal: true }), /npm publish.*failed/);
  failure(execute("publish", 2), /stop and reconcile before retry/);
  assert.equal(requests().length, 1);
  console.log("Lost runner with start marker but no journal cannot authorize new writes");

  reset(blank());
  failure(execute("publish", 1, { lostResponse: first.name }), /npm publish.*failed/);
  fs.writeFileSync(path.join(history, "release-publish-start-1", "release-bundle.json"), "{}");
  failure(execute("publish", 2), /artifact mismatch/);
  assert.equal(requests().length, 1);
  reset(blank());
  state = blank();
  state[first.name].versions[prev].dist.integrity = "wrong";
  save(state);
  failure(execute("publish"), /previous release integrity differs/);
  assert.equal(requests().length, 0);
  console.log("Checkpoint identity and immutable prior integrity mismatches stop recovery");


  reset(blank());
  failure(execute("publish", 1, { delay: { name: first.name, kind: "version", polls: 1000 } }), /stop and reconcile before retry/);
  assert.equal(requests().length, 1);
  success(execute("publish", 2, { delay: { name: first.name, kind: "version", polls: 36, advertised: true } }));
  assert.equal(requests().length, n);
  console.log("Visibility timeout stops; advertised delayed candidate resumes without duplicate publish");

  for (const channel of ["next", "latest"]) {
    reset(published());
    const key = channel + ":" + second.name;
    failure(execute("promote", 1, { lostResponse: key }), /npm dist-tag.*failed/);
    const interrupted = requests().length;
    assert.equal(interrupted, channel === "next" ? 2 : n + 2);
    assert.equal(planTagRestore(mockBundle, read()).length, interrupted);
    if (channel === "next") assert.ok(Object.values(read()).every(p => p["dist-tags"].latest === prev));
    else assert.ok(Object.values(read()).every(p => p["dist-tags"].next === version));
    failure(execute("promote", 2, { delay: { name: second.name, kind: "tag", channel, polls: 1000 } }), /stop and reconcile before retry/);
    assert.equal(requests().length, interrupted);
    success(execute("promote", 3, { delay: { name: second.name, kind: "tag", channel, polls: 36 } }));
    assert.equal(requests().length, n * 2);
    assert.deepEqual(requests().map(args => args[3]), [...Array(n).fill("next"), ...Array(n).fill("latest")]);
    assertTags(read(), version);
    success(execute("promote", 4));
    assert.equal(requests().length, n * 2);
    const promoted = read();
    const plan = planTagRestore(mockBundle, promoted);
    assert.equal(plan.length, n * 2);
    assert.deepEqual(plan.map(p => p.channel), [...Array(n).fill("latest"), ...Array(n).fill("next")]);
    for (const change of plan) {
      const r = spawnSync(path.join(bin, "npm"), ["dist-tag", "add", change.name + "@" + change.to, change.channel, "--fetch-retries=0"], { env });
      assert.equal(r.status, 0);
    }
    assertTags(read(), prev);
    assertPublished(read());
    assert.deepEqual(planTagRestore(mockBundle, read()), []);
    const unexpected = read();
    unexpected[receipt.packages.at(-1).name]["dist-tags"].next = "999.0.0";
    assert.throws(() => planTagRestore(mockBundle, unexpected), /unexpected next tag/);
    const corrupted = read();
    corrupted[first.name].versions[prev].dist.integrity = "wrong";
    assert.throws(() => planTagRestore(mockBundle, corrupted), /integrity\/snapshot mismatch/);
    console.log("Restored all 28 prior tags in mock, immutable candidate intact; unexpected tag and prior integrity stop planning");
    console.log(`Lost ${channel} response: partial promotion resumes once, channel-first, no premature latest or duplicate writes`);
  }
  reset(published());
  success(execute("promote", 1, { delay: { name: first.name, kind: "tag", channel: "next", polls: 36 } }));
  assert.equal(requests().length, n * 2);
  assertTags(read(), version);
  console.log("Every next tag is observed before any latest write");
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
