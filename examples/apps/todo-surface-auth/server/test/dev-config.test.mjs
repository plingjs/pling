import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

// Exercise the same loader used by the dev launcher without modifying this
// process's environment or the developer's .env.local.
test("copying the public sample keeps the Gateway locally managed", () => {
  const example = fileURLToPath(new URL("../../.env.example", import.meta.url));
  const loader = new URL("../env.mjs", import.meta.url).href;
  const env = { ...process.env };
  delete env.SURFACE_GATEWAY_URL;
  delete env.SURFACE_ADMIN_TOKEN;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import { loadEnvFiles } from ${JSON.stringify(loader)};
    loadEnvFiles([${JSON.stringify(example)}]);
    assert.ok(process.env.SURFACE_ADMIN_TOKEN, "sample includes an admin token placeholder");
    assert.equal(process.env.SURFACE_GATEWAY_URL, undefined, "sample must not select an external Gateway");
  `], { env, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
});
