/** Read-only: output the exact changes a maintainer may choose to make. */
import { readFile } from "node:fs/promises";
import { ALL_PACKAGES } from "./lib/pack-packages.mjs";
import { planTagRestore } from "./lib/release-recovery.mjs";

if (!process.argv[2]) throw Error("Usage: node scripts/plan-npm-restore.mjs <original release-bundle.json>");
const receipt = JSON.parse(await readFile(process.argv[2], "utf8"));
const names = receipt.packages.map(p => p.name);
if (names.length !== ALL_PACKAGES.length || !ALL_PACKAGES.every(name => names.includes(name))) {
  throw Error("Expected the complete Pling release receipt");
}
const packuments = {};
for (const name of names) {
  const res = await fetch(`https://registry.npmjs.org/${encodeURIComponent(name)}`, {
    cache: "no-store", signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw Error(`${name}: registry metadata HTTP ${res.status}`);
  packuments[name] = await res.json();
}
console.log(JSON.stringify({ runId: receipt.runId, commit: receipt.commit, version: receipt.version,
  checkedAt: new Date().toISOString(), changes: planTagRestore(receipt, packuments), noWrites: true }, null, 2));
