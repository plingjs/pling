/**
 * Compare ranged fresh resolution, a frozen lock and an explicit consumer
 * restore against a loopback-only registry serving two exact core tarballs.
 * Usage: node scripts/test-npm-consumer-recovery.mjs <prior.tgz> <candidate.tgz>
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const inputs = process.argv.slice(2);
if (inputs.length !== 2) throw Error("Supply previous and candidate core tarballs");
const [prior, candidate] = await Promise.all(inputs.map(async path => {
  const bytes = await readFile(resolve(path));
  const manifest = JSON.parse(execFileSync("tar", ["-xOzf", resolve(path), "package/package.json"], { encoding: "utf8" }));
  assert.equal(manifest.name, "@plingjs/core");
  for (const field of ["dependencies", "optionalDependencies", "peerDependencies"]) {
    assert.equal(Object.keys(manifest[field] ?? {}).length, 0, "Keep this fixture dependency-free");
  }
  return { manifest, bytes, integrity: "sha512-" + createHash("sha512").update(bytes).digest("base64") };
}));
const old = prior.manifest.version, next = candidate.manifest.version;
assert.notEqual(old, next);
const range = "^" + old;
const name = "@plingjs/core";
let tags = { latest: old, next: old }, available = [prior];
const requests = [];
const server = createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
  requests.push(pathname);
  if (pathname === "/" + name) {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ name, "dist-tags": tags, versions: Object.fromEntries(available.map(p => [
      p.manifest.version, { ...p.manifest, dist: { integrity: p.integrity, tarball: registry + "/" + p.manifest.version + ".tgz" } },
    ])) }));
    return;
  }
  const pack = available.find(p => pathname === "/" + p.manifest.version + ".tgz");
  if (pack) { res.setHeader("Content-Type", "application/octet-stream"); res.end(pack.bytes); return; }
  res.writeHead(404).end();
});
await new Promise((done, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", done); });
const registry = "http://127.0.0.1:" + server.address().port;
const scratch = await mkdtemp(join(tmpdir(), "pling-consumer-recovery-"));
const manifest = JSON.stringify({ private: true, type: "module", dependencies: { [name]: range } }) + "\n";
const run = (cmd, args, cwd) => new Promise((done, reject) => {
  const child = spawn(cmd, args, { cwd, stdio: ["ignore", "pipe", "pipe"], env: {
    ...process.env, npm_config_registry: registry, npm_config_cache: join(scratch, "npm-cache"),
    npm_config_userconfig: join(scratch, "empty-npmrc"), npm_config_globalconfig: join(scratch, "empty-global-npmrc"),
    npm_config_fetch_retries: "0", npm_config_fetch_timeout: "10000", npm_config_update_notifier: "false",
    npm_config_strict_peer_deps: "true",
  } });
  let output = "";
  child.stdout.on("data", b => { output += b; });
  child.stderr.on("data", b => { output += b; });
  child.once("error", reject);
  child.once("exit", code => code === 0 ? done(output) : reject(Error(`${cmd} ${args.join(" ")}: ${code}\n${output}`)));
});
const npm = (mode, cwd) => run("npm", [mode, "--registry", registry, "--ignore-scripts", "--no-audit", "--no-fund", "--prefer-online"], cwd);
const app = async label => {
  const dir = join(scratch, label);
  await mkdir(dir);
  await writeFile(join(dir, "package.json"), manifest);
  return dir;
};
async function check(dir, pack) {
  const lock = JSON.parse(await readFile(join(dir, "package-lock.json")));
  const installed = JSON.parse(await readFile(join(dir, "node_modules", name, "package.json")));
  assert.equal(installed.version, pack.manifest.version);
  assert.equal(lock.packages["node_modules/" + name].version, pack.manifest.version);
  assert.equal(lock.packages["node_modules/" + name].integrity, pack.integrity);
  assert.equal(lock.packages["node_modules/" + name].resolved, registry + "/" + pack.manifest.version + ".tgz");
  assert.equal(Object.keys(lock.packages).length, 2);
  await run("node", ["--input-type=module", "-e", "await import('@plingjs/core')"], dir);
}
try {
  await writeFile(join(scratch, "empty-npmrc"), "");
  await writeFile(join(scratch, "empty-global-npmrc"), "");
  const original = await app("original");
  await npm("install", original);
  await check(original, prior);
  const knownManifest = await readFile(join(original, "package.json"));
  const knownLock = await readFile(join(original, "package-lock.json"));

  available = [prior, candidate];
  tags = { latest: next, next };
  const upgraded = await app("fresh");
  await npm("install", upgraded);
  const freshLock = JSON.parse(await readFile(join(upgraded, "package-lock.json")));
  const selected = freshLock.packages["node_modules/" + name].version;
  if (old.startsWith(next + "-")) assert.equal(selected, next, "Same-version prerelease range should admit the final release");
  const selectedPack = [prior, candidate].find(pack => pack.manifest.version === selected);
  assert.ok(selectedPack, "Fresh resolution chose an unknown artifact");
  await check(upgraded, selectedPack);
  await npm("ci", original);
  await check(original, prior);
  assert.deepEqual(await readFile(join(original, "package-lock.json")), knownLock);
  console.log(`Fresh ${range} resolves ${selected}; original frozen lock stays ${old}`);
  // A future minor release may be outside the original caret range. Explicit
  // pinning exercises the upgraded-lock and restore flow in either case.
  if (selected !== next) {
    await writeFile(join(upgraded, "package.json"), JSON.stringify({ private: true, type: "module", dependencies: { [name]: next } }));
    await npm("install", upgraded);
    await check(upgraded, candidate);
  }

  tags = { latest: old, next: old };
  await npm("ci", upgraded);
  await check(upgraded, candidate);
  console.log("Restoring both dist-tags alone does not roll back an upgraded lock");
  await writeFile(join(upgraded, "package.json"), knownManifest);
  await writeFile(join(upgraded, "package-lock.json"), knownLock);
  await npm("ci", upgraded);
  await check(upgraded, prior);
  assert.deepEqual(await readFile(join(upgraded, "package.json")), knownManifest);
  assert.deepEqual(await readFile(join(upgraded, "package-lock.json")), knownLock);
  console.log("Restored known-good manifest and lock, exact prior tarball installed and imported");
  const pinned = await app("pinned");
  await writeFile(join(pinned, "package.json"), JSON.stringify({ private: true, type: "module", dependencies: { [name]: old } }));
  await npm("install", pinned);
  await check(pinned, prior);
  assert.ok(requests.every(path => ["/" + name, "/" + old + ".tgz", "/" + next + ".tgz"].includes(path)));
  console.log("New exact pin installs verified prior bytes; all dependencies and reads confined to loopback", requests.length);
} finally {
  await new Promise((done, reject) => server.close(error => error ? reject(error) : done()));
  await rm(scratch, { recursive: true, force: true });
}
