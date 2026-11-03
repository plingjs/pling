import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { FIXTURE_HASH } from "../fixture";
import type { BenchManifest, BenchPhase, BenchTask } from "../types";
import type { BenchModelSettings } from "./model";
import { BENCH_SYSTEM_PROMPT, hashText } from "./model";

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (!value || typeof value !== "object") return value;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>).sort()) {
    const item = (value as Record<string, unknown>)[key];
    if (item !== undefined) sorted[key] = stableValue(item);
  }
  return sorted;
}

export function stableStringify(value: unknown): string {
  return JSON.stringify(stableValue(value));
}

export function hashValue(value: unknown): string {
  return createHash("sha256").update(stableStringify(value)).digest("hex");
}

export function taskManifestHash(tasks: readonly BenchTask[]): string {
  return hashValue({ benchmark: "BENCH-02", fixtureHash: FIXTURE_HASH, tasks });
}

export function readGitState(cwd?: string): { sha: string; dirty: boolean } {
  try {
    const sha = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const status = execFileSync("git", ["status", "--porcelain"], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return { sha: sha || "unknown", dirty: Boolean(status.trim()) };
  } catch {
    return { sha: "unknown", dirty: false };
  }
}

export function createBenchManifest(options: {
  settings: BenchModelSettings;
  tasks: readonly BenchTask[];
  phase?: BenchPhase;
  repeats?: number;
  startedAt?: string;
  git?: { sha: string; dirty: boolean };
  arms?: BenchManifest["arms"];
}): BenchManifest {
  const git = options.git ?? readGitState();
  return {
    benchmark: "BENCH-02",
    ...(options.phase ? { phase: options.phase } : {}),
    repeats: options.repeats ?? 1,
    fixtureHash: FIXTURE_HASH,
    gitSha: git.sha,
    dirty: git.dirty,
    model: {
      provider: options.settings.provider,
      name: options.settings.model,
      ...(options.settings.version ? { version: options.settings.version } : {}),
      temperature: options.settings.temperature,
      maxTokens: options.settings.maxTokens,
      maxTurns: options.settings.maxTurns,
    },
    systemPromptHash: hashText(BENCH_SYSTEM_PROMPT),
    arms: options.arms ?? ["surface-mcp", "dom-playwright"],
    taskManifestHash: taskManifestHash(options.tasks),
    startedAt: options.startedAt ?? new Date().toISOString(),
  };
}

export function manifestHash(manifest: BenchManifest): string {
  return hashValue(manifest);
}
