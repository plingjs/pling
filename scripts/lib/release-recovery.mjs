// Pure, read-only restore planning. Never infer rollback from a successful
// candidate write or use an unexpected tag as permission to downgrade.
export function planTagRestore(receipt, packuments) {
  const { version, baseline, packages } = receipt;
  if (!baseline || baseline.previousVersion === version ||
      baseline.packages.length !== packages.length) throw new Error("Missing prior release snapshot");
  const planned = [];
  const seen = new Set();
  for (const entry of packages) {
    const matches = baseline.packages.filter(p => p.name === entry.name);
    const before = matches[0];
    const now = packuments[entry.name];
    if (matches.length !== 1 || seen.has(entry.name) || !now ||
        now.versions?.[baseline.previousVersion]?.dist?.integrity !== before?.integrity ||
        now.versions?.[version]?.dist?.integrity !== entry.integrity ||
        !before.integrity) throw new Error(`${entry.name}: recovery integrity/snapshot mismatch`);
    const candidateTag = now["dist-tags"]?.[receipt.tag];
    if (candidateTag && candidateTag !== version) throw new Error(`${entry.name}: candidate tag collision; stop recovery`);
    seen.add(entry.name);
    for (const channel of ["latest", "next"]) {
      const expected = before.tags[channel];
      const current = now["dist-tags"]?.[channel];
      if (expected !== baseline.previousVersion || ![expected, version].includes(current)) {
        throw new Error(`${entry.name}: unexpected ${channel} tag; stop recovery`);
      }
      if (current !== expected) planned.push({ name: entry.name, channel, from: current, to: expected });
    }
  }
  // Restore default consumers first, then preview consumers. Never touch the
  // candidate version or its immutable tarball.
  return ["latest", "next"].flatMap(channel => planned.filter(p => p.channel === channel));
}
