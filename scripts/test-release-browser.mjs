/** Run the real authenticated Todo + external MCP against EXACT release packs.
 * No workspace links, credentials, hosted models or npm writes.
 * Usage: node scripts/test-release-browser.mjs <verified bundle directory>
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import {
  access,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import {
  assertBrowserProof,
  browserPackageNames,
  BROWSER_GATE,
  BROWSER_CHECKS,
  receiptDigest,
} from "./lib/release-browser-proof.mjs";

const root = resolve(import.meta.dirname, "..");
const appPath = "examples/apps/todo-surface-auth";
const servicePath = "services/surface-gateway";
if (!process.argv[2]) throw Error("Supply verified release bundle directory");
const artifact = resolve(process.argv[2]);
const receiptText = await readFile(
  join(artifact, "release-bundle.json"),
  "utf8"
);
const receipt = JSON.parse(receiptText);
const commit =
  process.env.GITHUB_SHA ??
  spawnSync("git", ["rev-parse", "HEAD"], {
    cwd: root,
    encoding: "utf8",
  }).stdout.trim();
assert.equal(receipt.commit, commit, "receipt must belong to current checkout");
const names = await browserPackageNames(root);
const entries = receipt.packages.filter((p) => names.includes(p.name));
assert.equal(entries.length, names.length);
const scratch = await mkdtemp(join(tmpdir(), "pling-release-browser-"));
const sha512 = (bytes) =>
  "sha512-" + createHash("sha512").update(bytes).digest("base64");
function run(
  command,
  args,
  env,
  cwd = scratch,
  timeout = 180_000,
  quiet = false
) {
  const result = spawnSync(command, args, {
    cwd,
    env,
    encoding: "utf8",
    timeout,
    stdio: quiet ? "pipe" : "inherit",
  });
  if (result.error || result.status !== 0) {
    if (quiet) console.error(result.stdout, result.stderr);
    throw Error(`${command} failed: ${result.error?.message ?? result.status}`);
  }
}
async function runBrowser(env) {
  // A single owned process group makes timeout cleanup cover the worker,
  // gateway, Vite, BFF and Chrome descendants, not any unrelated processes.
  const child = spawn(
    process.execPath,
    ["business-smoke.mjs", scratch, join(scratch, "services.log")],
    {
      cwd: scratch,
      env,
      stdio: "inherit",
      detached: true,
    }
  );
  const signal = (name) => {
    if (child.pid)
      try {
        process.kill(-child.pid, name);
      } catch {}
  };
  let timeout,
    killTimer,
    expired = false;
  try {
    await new Promise((done, reject) => {
      timeout = setTimeout(() => {
        expired = true;
        signal("SIGTERM");
        killTimer = setTimeout(() => signal("SIGKILL"), 5000);
      }, 120_000);
      child.once("error", reject);
      child.once("exit", (code) =>
        expired
          ? reject(Error("Mounted browser acceptance exceeded 120s"))
          : code === 0
          ? done()
          : reject(Error(`Mounted browser acceptance failed: ${code}`))
      );
    });
  } finally {
    clearTimeout(timeout);
    clearTimeout(killTimer);
    signal("SIGKILL");
  }
}
try {
  const dependencies = {};
  await mkdir(join(scratch, "packs"));
  for (const entry of entries) {
    const file = `plingjs-${entry.name.slice("@plingjs/".length)}-${
      receipt.version
    }.tgz`;
    assert.equal(entry.file, file);
    const bytes = await readFile(join(artifact, file));
    assert.equal(
      sha512(bytes),
      entry.integrity,
      `${entry.name}: artifact integrity`
    );
    await writeFile(join(scratch, "packs", file), bytes);
    dependencies[entry.name] = `file:packs/${file}`;
  }
  // Match the frozen workspace's external app toolchain, not a separate
  // floating version. The MCP client is independently pinned.
  for (const external of ["vue", "vite", "vitest", "@vitejs/plugin-vue"]) {
    const pkg = JSON.parse(
      await readFile(
        join(root, appPath, "node_modules", external, "package.json"),
        "utf8"
      )
    );
    dependencies[external] = pkg.version;
  }
  dependencies["playwright-core"] = "1.64.1";
  dependencies["@modelcontextprotocol/sdk"] = "1.32.3";
  await writeFile(
    join(scratch, "package.json"),
    JSON.stringify({ private: true, type: "module", dependencies })
  );
  await writeFile(join(scratch, "empty-npmrc"), "");
  await writeFile(join(scratch, "empty-global-npmrc"), "");
  const env = {
    ...process.env,
    npm_config_userconfig: join(scratch, "empty-npmrc"),
    npm_config_globalconfig: join(scratch, "empty-global-npmrc"),
    npm_config_registry: "https://registry.npmjs.org",
    npm_config_fetch_retries: "0",
    npm_config_fetch_timeout: "60000",
    npm_config_update_notifier: "false",
  };
  run(
    "npm",
    [
      "install",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      "--strict-peer-deps",
      "--registry",
      "https://registry.npmjs.org",
    ],
    env
  );
  const lockText = await readFile(join(scratch, "package-lock.json"), "utf8");
  const lock = JSON.parse(lockText);
  for (const pkg of Object.values(lock.packages ?? {})) {
    if (pkg.resolved)
      assert.ok(
        pkg.resolved.startsWith("https://registry.npmjs.org/") ||
          pkg.resolved.startsWith("file:packs/"),
        "Unexpected resolution in browser lock"
      );
  }
  const seen = new Set();
  for (const [path, item] of Object.entries(lock.packages ?? {})) {
    if (!path.includes("node_modules/@plingjs/")) continue;
    const entry = entries.find((p) => path === `node_modules/${p.name}`);
    assert.ok(entry, `unexpected/nested Pling package ${path}`);
    assert.equal(item.version, receipt.version);
    assert.equal(item.integrity, entry.integrity);
    assert.equal(item.resolved, `file:packs/${entry.file}`);
    assert.ok(!item.link, `${path} is linked`);
    assert.ok(
      (await realpath(join(scratch, path))).startsWith(scratch + sep),
      `${path} escapes fixture`
    );
    seen.add(entry.name);
  }
  assert.deepEqual([...seen].sort(), [...names].sort());
  run("npm", ["ls", "--all"], env, scratch, 180_000, true);
  console.log(
    `Verified isolated strict npm graph, ${seen.size} exact Pling tarballs`
  );

  // Only tracked source files, never local .env/node_modules/dist. The app
  // and thin gateway wrapper are mounted at their real paths in this consumer.
  const files = spawnSync(
    "git",
    ["ls-files", "-z", "--", appPath, servicePath],
    { cwd: root, encoding: "utf8" }
  );
  assert.equal(files.status, 0);
  for (const file of files.stdout.split("\0").filter(Boolean)) {
    if (
      file
        .split("/")
        .some(
          (part) =>
            part.startsWith(".env") || ["node_modules", "dist"].includes(part)
        )
    )
      continue;
    await mkdir(dirname(join(scratch, file)), { recursive: true });
    await copyFile(join(root, file), join(scratch, file));
  }
  await copyFile(
    join(root, "scripts/lib/installed-todo-browser.mjs"),
    join(scratch, "business-smoke.mjs")
  );
  const chromePaths = process.env.PLING_CHROME_PATH
    ? [process.env.PLING_CHROME_PATH]
    : [
        "/usr/bin/google-chrome",
        "/usr/bin/google-chrome-stable",
        "/usr/bin/chromium",
        "/usr/bin/chromium-browser",
      ];
  let chrome;
  for (const candidate of chromePaths) {
    try {
      await access(candidate);
      chrome = candidate;
      break;
    } catch {}
  }
  assert.ok(
    chrome,
    "No real local Chrome available; browser acceptance cannot be skipped"
  );
  // No inherited model, npm, cloud or app credentials go into the fixture.
  const browserEnv = {};
  for (const key of [
    "PATH",
    "HOME",
    "TMPDIR",
    "TMP",
    "TEMP",
    "LANG",
    "LC_ALL",
    "LD_LIBRARY_PATH",
  ]) {
    if (process.env[key] !== undefined) browserEnv[key] = process.env[key];
  }
  browserEnv.PLING_CHROME_PATH = chrome;
  await runBrowser(browserEnv);
  const result = JSON.parse(
    await readFile(join(scratch, "business-result.json"), "utf8")
  );
  assert.deepEqual(result.checks, BROWSER_CHECKS);
  assert.equal(result.modelRequests, 0);
  const proof = {
    gate: BROWSER_GATE,
    receiptSha256: receiptDigest(receiptText),
    lockSha256: receiptDigest(lockText),
    version: receipt.version,
    commit: receipt.commit,
    runId: receipt.runId,
    packages: entries.map(({ name, integrity }) => ({ name, integrity })),
    browserVersion: result.browserVersion,
    checks: result.checks,
    modelRequests: result.modelRequests,
    completedAt: new Date().toISOString(),
  };
  await writeFile(join(artifact, "browser-package-lock.json"), lockText, {
    flag: "wx",
  });
  await writeFile(
    join(artifact, "browser-acceptance.json"),
    JSON.stringify(proof, null, 2) + "\n",
    { flag: "wx" }
  );
  await assertBrowserProof(artifact, receiptText, names);
  console.log(
    `Browser acceptance verified: ${proof.browserVersion}, ${proof.checks.length} checks, ${seen.size} exact packs`
  );
} catch (error) {
  // Logs are deliberately kept outside the artifact, and contain no model
  // credentials. Avoid printing raw pairing-code/authorization responses.
  try {
    console.error(
      (await readFile(join(scratch, "services.log"), "utf8")).replace(
        /plg_[A-Za-z0-9_-]+/g,
        "[redacted]"
      )
    );
  } catch {}
  throw error;
} finally {
  await rm(scratch, { recursive: true, force: true });
}
