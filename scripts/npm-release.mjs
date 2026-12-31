/**
 * Release only the exact tarballs that passed pack:check. Registry mutations
 * are separate from local and consumer tests; do not run them on PRs.
 */
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { ALL_PACKAGES, expandWorkspacePackages } from "./lib/pack-packages.mjs";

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
const requirePublish = () => {
  if (!config.publish || process.env.GITHUB_ACTIONS !== "true" ||
      process.env.GITHUB_REPOSITORY !== "plingjs/pling" || process.env.GITHUB_REF !== "refs/heads/main") {
    throw new Error("Registry operations require an explicit publish plan on the canonical main-branch workflow");
  }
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

async function registryInfo(name) {
  const res = await fetch(`${registry}/${encodeURIComponent(name)}`, { cache: "no-store", signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`${name}: registry metadata HTTP ${res.status}`);
  const data = await res.json();
  return { version: data.versions?.[config.version], tags: data["dist-tags"] ?? {} };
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
async function waitPublished(entry) {
  await waitForRegistry(entry, (info) => Boolean(info.version) && info.tags[tag] === config.version,
    "published version or candidate tag not visible");
}
async function waitPromoted(entry) {
  await waitForRegistry(entry, (info) => Boolean(info.version) &&
    info.tags.latest === config.version && info.tags.next === config.version,
    "default tags not visible");
}

if (mode === "plan") {
  const text = `publish=${config.publish}\nversion=${config.version}\n`;
  if (process.env.GITHUB_OUTPUT) await writeFile(process.env.GITHUB_OUTPUT, text, { flag: "a" });
  console.log(text.trim());
} else if (mode === "bundle") {
  const entries = await bundle();
  const receipt = { version: config.version, tag, commit: process.env.GITHUB_SHA ?? run("git", ["rev-parse", "HEAD"], { cwd: root, capture: true }).trim(),
    packages: entries.map(({ name, file, integrity }) => ({ name, file, integrity })) };
  await writeFile(join(resolve(artifactDir), "release-bundle.json"), JSON.stringify(receipt, null, 2) + "\n", { flag: "wx" });
  console.log(`Verified ${entries.length} tarballs for ${config.version}`);
} else if (["publish", "verify", "promote"].includes(mode)) {
  requirePublish();
  const entries = await bundle();
  const receipt = JSON.parse(await readFile(join(resolve(artifactDir), "release-bundle.json"), "utf8"));
  const expected = entries.map(({ name, file, integrity }) => ({ name, file, integrity }));
  if (receipt.version !== config.version || receipt.tag !== tag || receipt.commit !== process.env.GITHUB_SHA ||
      JSON.stringify(receipt.packages) !== JSON.stringify(expected)) throw new Error("Release bundle receipt mismatch");

  if (mode === "publish") {
    // Check the whole group first. A partial previous run may resume only when the artifact integrity matches.
    const state = [];
    for (const entry of entries) {
      const info = await registryInfo(entry.name);
      assertBaseline(entry.name, info.tags);
      if (info.version) assertIntegrity(entry, info);
      const advertised = [info.tags[tag], info.tags.latest, info.tags.next].includes(config.version);
      if (!info.version && advertised) await waitPublished(entry);
      state.push({ entry, exists: Boolean(info.version) || advertised });
    }
    for (const { entry, exists } of state) {
      if (!exists) {
        run("npm", ["publish", entry.path, "--access", "public", "--tag", tag, "--ignore-scripts", "--registry", registry]);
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
    for (const channel of ["next", "latest"]) {
      for (const entry of entries) {
        const info = await registryInfo(entry.name);
        assertBaseline(entry.name, info.tags);
        assertIntegrity(entry, info);
        if (info.tags[channel] !== config.version) {
          run("npm", ["dist-tag", "add", `${entry.name}@${config.version}`, channel, "--registry", registry]);
        }
      }
    }
    for (const entry of entries) await waitPromoted(entry);
    console.log(`Confirmed ${entries.length} packages: latest and next = ${config.version}`);
  }
} else {
  throw new Error("Usage: node scripts/npm-release.mjs <plan|bundle|publish|verify|promote> [artifact-directory]");
}
