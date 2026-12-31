import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expandWorkspacePackages, run } from "./pack-packages.mjs";

export async function installReactConsumer({ cwd, root, tarballs, reactVersion }) {
  run("npm", ["install", "--strict-peer-deps", "--ignore-scripts", "--no-audit", "--no-fund", "--save-exact"], { cwd });
  run("npm", ["ls", "--all"], { cwd });
  const lock = JSON.parse(await readFile(join(cwd, "package-lock.json"), "utf8"));
  const packages = lock.packages;
  for (const name of ["react", "react-dom"]) {
    assert.equal(packages[`node_modules/${name}`]?.version, reactVersion);
    assert.deepEqual(Object.keys(packages).filter(path => path.endsWith(`node_modules/${name}`)), [`node_modules/${name}`],
      `Duplicate ${name} in consumer`);
  }
  assert.ok(!Object.keys(packages).some(path => path.endsWith("node_modules/use-sync-external-store")),
    "Consumer must not install the bundled Hooks shim");
  const names = await expandWorkspacePackages(root, ["@plingjs/react"]);
  for (const name of names) {
    const pkg = packages[`node_modules/${name}`];
    const integrity = "sha512-" + createHash("sha512").update(await readFile(tarballs[name])).digest("base64");
    assert.equal(pkg?.integrity, integrity, `Wrong consumer tarball: ${name}`);
    assert.match(pkg.resolved, /^file:/, `Registry fallback: ${name}`);
  }
  assert.deepEqual(Object.keys(packages).filter(path => path.includes("node_modules/@plingjs/")).sort(),
    names.map(name => `node_modules/${name}`).sort());
  const dir = join(cwd, "node_modules/@plingjs/react");
  const manifest = JSON.parse(await readFile(join(dir, "package.json"), "utf8"));
  assert.ok(!manifest.dependencies?.["use-sync-external-store"]);
  const license = await readFile(join(root, "packages/react/node_modules/use-sync-external-store/LICENSE"), "utf8");
  assert.equal(await readFile(join(dir, "LICENSE-use-sync-external-store"), "utf8"), license);
  for (const entry of ["index", "legacy"]) {
    const types = await readFile(join(dir, `${entry}.d.ts`), "utf8");
    assert.ok(!types.includes("use-sync-external-store"), "Bundled shim leaked into public declarations");
  }
  const index = await readFile(join(dir, "index.js"), "utf8");
  const legacy = await readFile(join(dir, "legacy.js"), "utf8");
  assert.match(index, /use-sync-external-store-shim\.production\.js/);
  assert.doesNotMatch(index, /(?:__)?require\(["']react["']\)|process\.env\.NODE_ENV/);
  assert.doesNotMatch(legacy, /use-sync-external-store|useSyncExternalStore|react\/jsx-runtime/);
  console.log(`✓ React ${reactVersion}: strict npm / exact tarballs / single React / bundled shim license`);
}

export async function checkReactHooksConsumer({ root, temp, tarballs, reactVersion }) {
  const names = await expandWorkspacePackages(root, ["@plingjs/react"]);
  const dependencies = Object.fromEntries(names.map(name => [name, `file:${resolve(tarballs[name])}`]));
  const modern = Number(reactVersion.split(".")[0]) >= 18;
  const cwd = join(temp, `react-npm-${reactVersion}`);
  await mkdir(cwd);
  await writeFile(join(cwd, "package.json"), JSON.stringify({
    private: true, type: "module",
    dependencies: { ...dependencies, react: reactVersion, "react-dom": reactVersion },
    devDependencies: {
      typescript: "5.9.3", esbuild: "0.25.12", jsdom: "25.0.1",
      "@types/react": modern ? "19.3.0" : "16.14.70",
      "@types/react-dom": modern ? "19.3.0" : "16.9.25",
    },
  }));
  await installReactConsumer({ cwd, root, tarballs, reactVersion });
  // Compile against the public types, not against workspace source.
  await writeFile(join(cwd, "consumer.ts"), `import * as React from "react";
import { createPling, PlingProvider, usePlingUi, usePlingState, usePlingTool } from "@plingjs/react";
const pling = createPling();
function Probe() {
  const ui = usePlingUi();
  usePlingState("locale", ui.locale);
  const ref = usePlingTool<HTMLButtonElement>({ id: "probe", desc: "Probe" });
  return React.createElement("button", { ref }, ui.locale);
}
React.createElement(PlingProvider, { pling }, React.createElement(Probe));
`);
  run("node", ["node_modules/typescript/bin/tsc", "--noEmit", "--strict", "--target", "ES2022",
    "--module", "ESNext", "--moduleResolution", "Bundler", "--lib", "ES2022,DOM,DOM.Iterable", "consumer.ts"], { cwd });
  // Delay importing Pling until the native hook spy is installed, so modern
  // React proves the upstream shim delegates to the consumer's native hook.
  await writeFile(join(cwd, "entry.mjs"), `import React from "react";
import * as ReactDOM from "react-dom";
${modern ? 'import { createRoot } from "react-dom/client";' : ""}
globalThis.runSmoke = async () => {
  let nativeCalls = 0;
  const native = React.useSyncExternalStore;
  if (native) React.useSyncExternalStore = (...args) => { nativeCalls++; return native(...args); };
  const { createPling, PlingProvider, usePlingUi, usePlingState, usePlingTool } = await import("@plingjs/react");
  const assert = (condition, message) => { if (!condition) throw Error(message); };
  const waitFor = async (predicate, message) => {
    const deadline = Date.now() + 3000;
    while (!predicate()) {
      if (Date.now() >= deadline) throw Error(message);
      await new Promise(resolve => setTimeout(resolve, 10));
    }
  };
  assert(Boolean(native) === ${modern}, "Unexpected React native hook");
  const pling = createPling({ onWarn: () => {}, presence: false, ui: { locale: "en-US" } });
  const subscribe = pling.ui.subscribe;
  let subscriptions = 0;
  pling.ui.subscribe = listener => {
    subscriptions++;
    const off = subscribe(listener);
    return () => { subscriptions--; off(); };
  };
  function Probe() {
    const ui = usePlingUi();
    usePlingState("locale", ui.locale);
    const ref = usePlingTool({ id: "probe", desc: "Probe" });
    return React.createElement("button", { ref }, ui.locale);
  }
  const host = document.getElementById("app");
  const element = React.createElement(PlingProvider, { pling }, React.createElement(Probe));
  ${modern ? 'const root = createRoot(host); root.render(element); const unmount = () => root.unmount();' :
    'ReactDOM.render(element, host); const unmount = () => ReactDOM.unmountComponentAtNode(host);'}
  try {
    await waitFor(() => host.textContent === "en-US" && subscriptions === 1, "Hook subscription failed");
    assert(pling.registry.snapshot().state.locale === "en-US", "State not registered");
    assert(pling.registry.snapshot().actions.some(a => a.id === "probe"), "Action not registered");
    pling.ui.setLocale("zh-CN");
    await waitFor(() => host.textContent === "zh-CN", "UI subscription did not update");
    assert(pling.registry.snapshot().state.locale === "zh-CN", "State did not update");
    if (native) assert(nativeCalls > 0, "Native useSyncExternalStore was not used");
  } finally {
    unmount();
  }
  await waitFor(() => subscriptions === 0, "UI subscription leaked");
  assert(!("locale" in pling.registry.snapshot().state), "State leaked");
  assert(!pling.registry.snapshot().actions.some(a => a.id === "probe"), "Action leaked");
  pling.destroy();
  console.log("React UI snapshot updated; state, action and subscription disposed; native hook calls=" + nativeCalls);
};
`);
  await writeFile(join(cwd, "runtime.mjs"), `import { build } from "esbuild";
import { JSDOM } from "jsdom";
const result = await build({ entryPoints: ["entry.mjs"], bundle: true, platform: "browser",
  format: "iife", define: { "process.env.NODE_ENV": '"production"' }, write: false, metafile: true });
const inputs = Object.keys(result.metafile.inputs);
if (inputs.filter(path => /(?:^|\\/)node_modules\\/react\\/index\\.js$/.test(path)).length !== 1)
  throw Error("Expected one consumer React in browser bundle");
if (inputs.some(path => /node_modules\\/use-sync-external-store\\//.test(path)))
  throw Error("Unexpected external shim in browser bundle");
const dom = new JSDOM('<div id="app"></div>', { url: "http://localhost/", runScripts: "outside-only", pretendToBeVisual: true });
dom.window.fetch = async () => { throw Error("Unexpected network request"); };
try { dom.window.eval(result.outputFiles[0].text); await dom.window.runSmoke(); }
finally { dom.window.close(); }
`);
  console.log(run("node", ["runtime.mjs"], { cwd }).trim());
  console.log(`✓ React ${reactVersion}: strict types / browser bundle / mounted Hooks lifecycle`);
}
