/**
 * Release only the exact tarballs that passed pack:check. Registry mutations
 * are separate from local and consumer tests; do not run them on PRs.
 */
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { ALL_PACKAGES, expandWorkspacePackages } from "./lib/pack-packages.mjs";
import { assertBrowserProof, assertConsumerRecoveryProof, browserPackageNames } from "./lib/release-browser-proof.mjs";

const root = resolve(import.meta.dirname, "..");
const config = JSON.parse(await readFile(join(root, ".github/npm-release.json"), "utf8"));
const validVersion = (value) => typeof value === "string" && /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(value);
if (!validVersion(config.version) || !validVersion(config.previousVersion) || typeof config.publish !== "boolean") {
  throw new Error("Invalid release plan");
}
if (config.publish && config.version === config.previousVersion) throw new Error("A release must use a new version");
const tag = `candidate-${config.version}`;
const registry = "https://registry.npmjs.org";
const names = await expandWorkspacePackages(root, ALL_PACKAGES);
for (const name of names) {
  const pkg = JSON.parse(await readFile(join(root, "packages", name.slice("@plingjs/".length), "package.json"), "utf8"));
  if (pkg.name !== name || pkg.version !== config.version) throw new Error(`${name}: source version differs from release plan`);
}

const [mode, artifactDir] = process.argv.slice(2);
const attempt = Number(process.env.GITHUB_RUN_ATTEMPT);
const runId = process.env.GITHUB_RUN_ID;
const requireOriginalRun = () => {
  if (process.env.GITHUB_EVENT_NAME !== "push" || !/^\d+$/.test(runId ?? "") ||
      !Number.isSafeInteger(attempt) || attempt < 1) {
    throw new Error("Live releases require the original main push workflow; do not dispatch a new run");
  }
};
const requirePublish = () => {
  if (!config.publish || process.env.GITHUB_ACTIONS !== "true" ||
      process.env.GITHUB_REPOSITORY !== "plingjs/pling" || process.env.GITHUB_REF !== "refs/heads/main") {
    throw new Error("Registry operations require an explicit publish plan on the canonical main-branch workflow");
  }
  requireOriginalRun();
};
function run(command, args, options = {}) {
  const r = spawnSync(command, args, { encoding: "utf8", cwd: options.cwd, stdio: options.capture ? "pipe" : "inherit" });
  if (r.error || r.status !== 0) throw new Error(`${command} ${args.join(" ")} failed: ${r.error?.message ?? r.status}`);
  return r.stdout;
}
async function bundle() {
  if (!artifactDir) throw new Error("Specify the verified tarball directory");
  const dir = resolve(artifactDir);
  const filenames = (await readdir(dir)).filter((name) => name.endsWith(".tgz"));
  if (filenames.length !== names.length) throw new Error(`Expected ${names.length} verified tarballs, got ${filenames.length}`);
  const result = [];
  for (const name of names) {
    const file = `plingjs-${name.slice("@plingjs/".length)}-${config.version}.tgz`;
    if (!filenames.includes(file)) throw new Error(`Missing ${file}`);
    const path = join(dir, file);
    const pkg = JSON.parse(run("tar", ["-xOzf", path, "package/package.json"], { capture: true }));
    if (pkg.name !== name || pkg.version !== config.version || pkg.private === true ||
        pkg.publishConfig?.access !== "public" || pkg.repository?.url !== "git+https://github.com/plingjs/pling.git") {
      throw new Error(`Invalid published manifest for ${name}`);
    }
    for (const [dep, version] of Object.entries(pkg.dependencies ?? {})) {
      if (dep.startsWith("@plingjs/") && (!names.includes(dep) || version !== config.version)) {
        throw new Error(`${name}: invalid pinned internal dependency ${dep}@${version}`);
      }
    }
    const integrity = "sha512-" + createHash("sha512").update(await readFile(path)).digest("base64");
    result.push({ name, file, path, integrity });
  }
  return result;
}

let priorSnapshot;
async function registryInfo(name) {
  const res = await fetch(`${registry}/${encodeURIComponent(name)}`, { cache: "no-store", signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`${name}: registry metadata HTTP ${res.status}`);
  const data = await res.json();
  const previousIntegrity = data.versions?.[config.previousVersion]?.dist?.integrity;
  if (priorSnapshot && previousIntegrity !== priorSnapshot.get(name)?.integrity) {
    throw new Error(`${name}: previous release integrity differs from the original snapshot`);
  }
  return { version: data.versions?.[config.version], tags: data["dist-tags"] ?? {}, previousIntegrity };
}
function assertBaseline(name, tags) {
  for (const key of ["latest", "next"]) {
    if (![config.previousVersion, config.version].includes(tags[key])) {
      throw new Error(`${name}: unexpected ${key} tag ${tags[key]}; stop rather than downgrade`);
    }
  }
  if (tags[tag] && tags[tag] !== config.version) throw new Error(`${name}: candidate tag collision`);
}
function assertIntegrity(entry, info) {
  if (!info.version || info.version.dist?.integrity !== entry.integrity) {
    throw new Error(`${entry.name}@${config.version}: missing release or mismatched integrity`);
  }
}
async function inspectPublished(entries) {
  for (const entry of entries) {
    const info = await registryInfo(entry.name);
    assertBaseline(entry.name, info.tags);
    assertIntegrity(entry, info);
  }
}
// npm may acknowledge a publish or tag update several minutes before its
// public packument reflects the change. Poll only; never retry a mutation.
const registryWaitMs = 6 * 60 * 1000;
const registryPollMs = 5000;
async function waitForRegistry(entry, ready, pending) {
  const deadline = performance.now() + registryWaitMs;
  for (;;) {
    const info = await registryInfo(entry.name);
    assertBaseline(entry.name, info.tags);
    if (info.version) assertIntegrity(entry, info);
    if (ready(info)) return;
    const remaining = deadline - performance.now();
    if (remaining <= 0) {
      throw new Error(`${entry.name}: ${pending}; stop and reconcile before retry`);
    }
    await new Promise((done) => setTimeout(done, Math.min(registryPollMs, remaining)));
  }
}
const published = (info) => Boolean(info.version) && [info.tags[tag], info.tags.latest, info.tags.next].includes(config.version);
async function waitPublished(entry) {
  await waitForRegistry(entry, published,
    "published version or candidate tag not visible");
}
async function waitChannel(entry, channel) {
  await waitForRegistry(entry, (info) => Boolean(info.version) && info.tags[channel] === config.version,
    `${channel} tag not visible`);
}
async function waitPromoted(entry) {
  await waitForRegistry(entry, (info) => Boolean(info.version) &&
    info.tags.latest === config.version && info.tags.next === config.version,
    "default tags not visible");
}

// The workflow uploads the immutable start marker before this process may
// mutate anything. It uploads the local write-ahead journal even on failure.
// If the runner dies before uploading its journal, a start marker without its
// matching journal is deliberately inconclusive: it grants no new writes.
async function mutationJournal(receiptText, validKeys) {
  const historyDir = process.env.PLING_RELEASE_HISTORY_DIR;
  const journalDir = process.env.PLING_RELEASE_JOURNAL_DIR;
  if (!historyDir || !journalDir) throw new Error("Release mutation requires checkpoint directories");
  const identity = { runId, mode, receiptSha256: createHash("sha256").update(receiptText).digest("hex") };
  const dirs = await readdir(historyDir);
  const starts = dirs.filter(d => d.startsWith(`release-${mode}-start-`))
    .map(d => Number(d.slice(`release-${mode}-start-`.length)));
  if (starts.some(n => !Number.isSafeInteger(n) || n < 1 || n >= attempt)) throw new Error("Invalid release start checkpoint");
  const previous = Math.max(0, ...starts);
  let unknown = false;
  let issued = new Set();
  if (previous) {
    const marker = await readFile(join(historyDir, `release-${mode}-start-${previous}`, "release-bundle.json"), "utf8");
    if (marker !== receiptText) throw new Error("Release start checkpoint artifact mismatch");
    const name = `release-${mode}-journal-${previous}`;
    if (dirs.includes(name)) {
      const record = JSON.parse(await readFile(join(historyDir, name, "journal.json"), "utf8"));
      if (record.runId !== runId || record.mode !== mode || record.receiptSha256 !== identity.receiptSha256 ||
          record.attempt !== previous || !Array.isArray(record.issued) ||
          record.issued.some(key => !validKeys.includes(key)) || typeof record.unknown !== "boolean") {
        throw new Error("Release mutation checkpoint mismatch");
      }
      issued = new Set(record.issued);
      unknown = record.unknown;
    } else {
      unknown = true;
    }
  }
  // A journal without its start marker is not proof that no write took place.
  for (const dir of dirs.filter(d => d.startsWith(`release-${mode}-journal-`))) {
    const n = Number(dir.slice(`release-${mode}-journal-`.length));
    if (!starts.includes(n)) throw new Error("Release mutation journal without matching start checkpoint");
  }
  await mkdir(journalDir, { recursive: true });
  const save = async () => {
    const path = join(journalDir, "journal.json");
    await writeFile(path + ".tmp", JSON.stringify({ ...identity, attempt, issued: [...issued], unknown }, null, 2) + "\n");
    await rename(path + ".tmp", path);
  };
  await save();
  return {
    possiblyIssued: key => unknown || issued.has(key),
    async beforeWrite(key) {
      if (unknown || issued.has(key) || !validKeys.includes(key)) throw new Error("Uncertain release mutation; stop and reconcile before retry");
      issued.add(key);
      await save(); // persist intent BEFORE invoking npm, not after its response
    },
  };
}

if (mode === "plan") {
  if (config.publish && process.env.GITHUB_ACTIONS === "true") {
    requireOriginalRun();
    if (attempt !== 1) throw new Error("Do not rerun prepare for a live release; rerun failed jobs using the original artifact");
  }
  const text = `publish=${config.publish}\nversion=${config.version}\n`;
  if (process.env.GITHUB_OUTPUT) await writeFile(process.env.GITHUB_OUTPUT, text, { flag: "a" });
  console.log(text.trim());
} else if (mode === "bundle" || mode === "ci-bundle") {
  const entries = await bundle();
  const receipt = { version: config.version, tag, runId: runId ?? null, commit: process.env.GITHUB_SHA ?? run("git", ["rev-parse", "HEAD"], { cwd: root, capture: true }).trim(),
    packages: entries.map(({ name, file, integrity }) => ({ name, file, integrity })) };
  if (mode === "ci-bundle") receipt.testOnly = true;
  if (mode === "bundle" && config.version !== config.previousVersion) {
    if (config.publish) {
      requireOriginalRun();
      if (attempt !== 1) throw new Error("Do not regenerate the original live release bundle");
    }
    const packages = [];
    for (const entry of entries) {
      const info = await registryInfo(entry.name);
      if (info.version || info.tags[tag] || !info.previousIntegrity?.startsWith("sha512-") ||
          ["latest", "next"].some(channel => info.tags[channel] !== config.previousVersion)) {
        throw new Error(`${entry.name}: candidate occupied or previous release snapshot invalid`);
      }
      packages.push({ name: entry.name, integrity: info.previousIntegrity,
        tags: { latest: info.tags.latest, next: info.tags.next } });
    }
    receipt.baseline = { previousVersion: config.previousVersion, checkedAt: new Date().toISOString(), packages };
  }
  await writeFile(join(resolve(artifactDir), "release-bundle.json"), JSON.stringify(receipt, null, 2) + "\n", { flag: "wx" });
  console.log(`Verified ${entries.length} tarballs for ${config.version}`);
} else if (["publish", "verify", "promote"].includes(mode)) {
  requirePublish();
  const entries = await bundle();
  const receiptText = await readFile(join(resolve(artifactDir), "release-bundle.json"), "utf8");
  const receipt = JSON.parse(receiptText);
  const expected = entries.map(({ name, file, integrity }) => ({ name, file, integrity }));
  if (receipt.testOnly || receipt.version !== config.version || receipt.tag !== tag || receipt.commit !== process.env.GITHUB_SHA || receipt.runId !== runId ||
      JSON.stringify(receipt.packages) !== JSON.stringify(expected)) throw new Error("Release bundle receipt mismatch");
  if (receipt.baseline?.previousVersion !== config.previousVersion || receipt.baseline.packages?.length !== names.length ||
      receipt.baseline.packages.some((p, i) => p.name !== names[i] || !p.integrity?.startsWith("sha512-") ||
        ["latest", "next"].some(channel => p.tags?.[channel] !== config.previousVersion))) {
    throw new Error("Invalid previous release snapshot");
  }
  priorSnapshot = new Map(receipt.baseline.packages.map(p => [p.name, p]));
  await assertBrowserProof(resolve(artifactDir), receiptText, await browserPackageNames(root));
  await assertConsumerRecoveryProof(resolve(artifactDir), receiptText);

  if (mode === "publish") {
    // Reconcile every possible prior write before any new mutation.
    const journal = await mutationJournal(receiptText, names);
    const state = [];
    for (const entry of entries) {
      const info = await registryInfo(entry.name);
      assertBaseline(entry.name, info.tags);
      if (info.version) assertIntegrity(entry, info);
      const advertised = [info.tags[tag], info.tags.latest, info.tags.next].includes(config.version);
      const exists = Boolean(info.version) || advertised || journal.possiblyIssued(entry.name);
      if (exists && !published(info)) await waitPublished(entry);
      state.push({ entry, exists });
    }
    for (const { entry, exists } of state) {
      if (!exists) {
        await journal.beforeWrite(entry.name);
        run("npm", ["publish", entry.path, "--access", "public", "--tag", tag, "--ignore-scripts", "--fetch-retries=0", "--registry", registry]);
        await waitPublished(entry);
      } else {
        console.log(`Already published with matching integrity: ${entry.name}@${config.version}`);
      }
    }
    await inspectPublished(entries);
  } else if (mode === "verify") {
    // This job has no OIDC write permission. Use fresh public-registry installs, not workspace links.
    await inspectPublished(entries);
    const scratch = await mkdtemp(join(tmpdir(), "pling-registry-consumer-"));
    try {
      for (const [label, adapters] of [
        ["modern", ["@plingjs/vue", "@plingjs/react", "@plingjs/vanilla"]],
        ["vue-floor", ["@plingjs/vue"]],
        ["react-legacy", ["@plingjs/react"]],
        ["react-hooks-floor", ["@plingjs/react"]],
        ["vue2", ["@plingjs/vue2"]],
        ["backend", ["@plingjs/server", "@plingjs/surface-gateway", "@plingjs/continuity-http", "@plingjs/delegation"]],
      ]) {
        const cwd = join(scratch, label);
        await mkdir(cwd);
        await writeFile(join(cwd, "package.json"), JSON.stringify({ private: true, type: "module" }));
        const reactVersion = label === "react-legacy" ? "16.3.0" : label === "react-hooks-floor" ? "16.8.0" : undefined;
        const compatibility = reactVersion
          ? ["--strict-peer-deps", `react@${reactVersion}`, `react-dom@${reactVersion}`]
          : label === "vue-floor" ? ["--strict-peer-deps", "vue@3.5.2"] : [];
        run("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund", "--save-exact",
          "--registry", registry, ...compatibility,
          ...adapters.map((name) => `${name}@${config.version}`)], { cwd });
        const lock = JSON.parse(await readFile(join(cwd, "package-lock.json"), "utf8"));
        if (label === "vue-floor") {
          if (lock.packages?.["node_modules/vue"]?.version !== "3.5.2") throw new Error("Wrong Vue floor version");
          run("npm", ["ls", "--all"], { cwd });
        }
        if (reactVersion) {
          for (const name of ["react", "react-dom"]) {
            if (lock.packages?.[`node_modules/${name}`]?.version !== reactVersion) throw new Error(`Wrong consumer ${name} version`);
          }
          if (Object.keys(lock.packages ?? {}).some(path => path.endsWith("node_modules/use-sync-external-store"))) {
            throw new Error("Unexpected installed React shim");
          }
          run("npm", ["ls", "--all"], { cwd });
        }
        for (const name of adapters) {
          if (lock.packages?.[""]?.dependencies?.[name] !== config.version ||
              lock.packages?.[`node_modules/${name}`]?.version !== config.version) {
            throw new Error(`Missing exact consumer dependency: ${name}`);
          }
        }
        for (const [path, pkg] of Object.entries(lock.packages ?? {})) {
          if (path.includes("node_modules/@plingjs/") && pkg.version !== config.version) throw new Error(`Wrong Pling dependency: ${path}`);
        }
        // Old React CommonJS packages may not expose ESM named exports under
        // Node. Their exact artifact browser mount is checked by pack:check.
        if (reactVersion) {
          console.log(`Verified strict registry install for React ${reactVersion}`);
          continue;
        }
        const factories = label === "backend" ? {
          "@plingjs/server": "createPlingGateway",
          "@plingjs/surface-gateway": "createSurfaceGateway",
          "@plingjs/continuity-http": "createContinuityHandler",
          "@plingjs/delegation": "createMemoryDelegationStore",
        } : {};
        run("node", ["--input-type=module", "-e", `const factories = ${JSON.stringify(factories)}; for (const name of ${JSON.stringify(adapters)}) { const module = await import(name); if (factories[name] && typeof module[factories[name]] !== "function") throw new Error("Missing factory: " + factories[name]); console.log("Imported", name); }`], { cwd });
      }
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  } else {
    // All exact package versions and public consumer tests must pass before this job is eligible.
    await inspectPublished(entries);
    const channels = ["next", "latest"];
    const journal = await mutationJournal(receiptText, channels.flatMap(channel => names.map(name => `${channel}:${name}`)));
    // Reconcile prior uncertain writes across BOTH channels before issuing new
    // ones. A stale packument cannot authorize an extra dist-tag request.
    for (const channel of channels) {
      for (const entry of entries) {
        if (journal.possiblyIssued(`${channel}:${entry.name}`)) await waitChannel(entry, channel);
      }
    }
    for (const channel of channels) {
      for (const entry of entries) {
        const info = await registryInfo(entry.name);
        assertBaseline(entry.name, info.tags);
        assertIntegrity(entry, info);
        if (info.tags[channel] !== config.version) {
          await journal.beforeWrite(`${channel}:${entry.name}`);
          run("npm", ["dist-tag", "add", `${entry.name}@${config.version}`, channel, "--fetch-retries=0", "--registry", registry]);
          await waitChannel(entry, channel);
        }
      }
      // Every package must be visible on next before touching latest.
      for (const entry of entries) await waitChannel(entry, channel);
    }
    for (const entry of entries) await waitPromoted(entry);
    console.log(`Confirmed ${entries.length} packages: latest and next = ${config.version}`);
  }
} else {
  throw new Error("Usage: node scripts/npm-release.mjs <plan|bundle|ci-bundle|publish|verify|promote> [artifact-directory]");
}
