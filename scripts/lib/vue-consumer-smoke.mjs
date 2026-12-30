import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expandWorkspacePackages, run } from "./pack-packages.mjs";

// Strict npm matters here: pnpm and the previous skipLibCheck lane accepted
// Vue versions that could not consume our emitted SFC declarations.
export async function checkVueConsumer({ root, temp, tarballs, vueVersion = "3.5.2", rejectOlder = true }) {
  const names = await expandWorkspacePackages(root, ["@plingjs/vue"]);
  const dependencies = Object.fromEntries(names.map((name) => [name, `file:${resolve(tarballs[name])}`]));
  const npmArgs = ["install", "--strict-peer-deps", "--ignore-scripts", "--no-audit", "--no-fund", "--save-exact"];
  const cwd = join(temp, `vue-npm-${vueVersion}`);
  await mkdir(cwd);
  await writeFile(join(cwd, "package.json"), JSON.stringify({
    private: true, type: "module",
    dependencies: { ...dependencies, vue: vueVersion },
    devDependencies: { typescript: "5.9.3", esbuild: "0.25.12", jsdom: "25.0.1" },
  }));
  run("npm", npmArgs, { cwd });
  run("npm", ["ls", "--all"], { cwd });
  const lock = JSON.parse(await readFile(join(cwd, "package-lock.json"), "utf8"));
  assert.equal(lock.packages["node_modules/vue"].version, vueVersion);
  for (const name of names) {
    const pkg = lock.packages[`node_modules/${name}`];
    const integrity = "sha512-" + createHash("sha512").update(await readFile(tarballs[name])).digest("base64");
    assert.equal(pkg?.integrity, integrity, `Wrong consumer tarball: ${name}`);
    assert.match(pkg.resolved, /^file:/, `Registry fallback: ${name}`);
  }
  const actualPaths = Object.keys(lock.packages).filter((path) => path.includes("node_modules/@plingjs/"));
  assert.deepEqual(actualPaths.sort(), names.map((name) => `node_modules/${name}`).sort());

  // Compile against public types, including a generated SFC declaration,
  // without skipLibCheck. Then bundle and mount the very same consumer.
  await writeFile(join(cwd, "consumer.ts"), `import { createApp, defineComponent, h, ref } from "vue";
import { createPling, useAgentState, useAgentTool, AgentDock } from "@plingjs/vue";
const pling = createPling({ onWarn: () => {} });
const count = ref(1);
const app = createApp(defineComponent({
  setup() {
    useAgentState("counter", count);
    useAgentTool({ id: "read_counter", desc: "Read count", kind: "read", run: () => count.value });
    return () => h("div", [h(AgentDock), String(count.value)]);
  },
})).use(pling.plugin);
const dispose = app.runWithContext(() => useAgentState("app_state", () => 42));
app.mount("#app");
if (!document.querySelector(".dock__launcher")) throw new Error("AgentDock not mounted");
const before = pling.registry.snapshot();
if (before.state?.counter !== 1 || !before.actions.some(a => a.id === "read_counter") ||
    before.state?.app_state !== 42) throw new Error("Missing registration");
count.value = 2;
if (pling.registry.snapshot().state?.counter !== 2) throw new Error("Stale state");
app.unmount();
const after = pling.registry.snapshot();
if ("counter" in (after.state ?? {}) || after.actions.some(a => a.id === "read_counter") ||
    after.state?.app_state !== 42) throw new Error("Component/app disposal mismatch");
dispose();
if ("app_state" in (pling.registry.snapshot().state ?? {})) throw new Error("App state not disposed");
`);
  run("node", ["node_modules/typescript/bin/tsc", "--noEmit", "--strict", "--target", "ES2022",
    "--module", "ESNext", "--moduleResolution", "Bundler", "--lib", "ES2022,DOM,DOM.Iterable", "consumer.ts"], { cwd });
  await writeFile(join(cwd, "runtime.mjs"), `import { build } from "esbuild";
import { JSDOM } from "jsdom";
const result = await build({ entryPoints: ["consumer.ts"], bundle: true, platform: "browser", format: "iife",
  define: { "process.env.NODE_ENV": '"production"' }, write: false });
const dom = new JSDOM('<div id="app"></div>', { url: "http://localhost/", runScripts: "outside-only" });
dom.window.fetch = async () => { throw new Error("Unexpected network request"); };
try { dom.window.eval(result.outputFiles[0].text); } finally { dom.window.close(); }
`);
  run("node", ["runtime.mjs"], { cwd });
  console.log(`✓ Vue ${vueVersion}: exact tarballs / strict npm peers / strict types / mounted lifecycle`);

  if (rejectOlder) {
    const older = join(temp, "vue-npm-3.5.1-rejected");
    await mkdir(older);
    await writeFile(join(older, "package.json"), JSON.stringify({
      private: true, dependencies: { ...dependencies, vue: "3.5.1" },
    }));
    const result = spawnSync("npm", [...npmArgs, "--package-lock-only"], { cwd: older, encoding: "utf8" });
    assert.equal(result.status, 1, "Vue 3.5.1 should be rejected");
    assert.match(result.stderr, /ERESOLVE/, "Expected a peer resolution error");
    assert.match(result.stderr, /peer vue@"\^3\.5\.2"/, "Expected Pling's Vue peer boundary");
    console.log("✓ Vue 3.5.1: rejected by strict npm peers");
  }
}
