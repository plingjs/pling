import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { SENSITIVE_VALUES } from "./assertions";
import { manifestHash } from "./manifest";
import { summarize } from "./result";
import type { BenchManifest, BenchRunRecord } from "../types";

function redactText(value: string): string {
  let output = value;
  for (const sensitive of SENSITIVE_VALUES) {
    output = output.split(sensitive).join("{{REDACTED}}");
  }
  return output;
}

function redactRecord(record: BenchRunRecord): BenchRunRecord {
  return {
    ...record,
    failures: record.failures.map(redactText),
    answer: redactText(record.answer),
    toolTrace: record.toolTrace.map((entry) => ({
      ...entry,
      args: JSON.parse(redactText(JSON.stringify(entry.args))) as Record<string, unknown>,
      result: redactText(entry.result),
    })),
  };
}

export function serializeRun(record: BenchRunRecord): string {
  return JSON.stringify(redactRecord(record));
}

export async function writeBenchmarkResults(options: {
  records: readonly BenchRunRecord[];
  manifest: BenchManifest;
  outputDir: string;
}): Promise<{ outputDir: string; summary: ReturnType<typeof summarize> }> {
  await mkdir(options.outputDir, { recursive: true });
  const summary = summarize(options.records);
  await writeFile(
    join(options.outputDir, "manifest.json"),
    `${JSON.stringify(options.manifest, null, 2)}\n`,
    "utf8",
  );
  await writeFile(
    join(options.outputDir, "runs.jsonl"),
    `${options.records.map(serializeRun).join("\n")}\n`,
    "utf8",
  );
  await writeFile(
    join(options.outputDir, "summary.json"),
    `${JSON.stringify(summary, null, 2)}\n`,
    "utf8",
  );
  return { outputDir: options.outputDir, summary };
}

export interface ReadBenchmarkResults {
  manifest: BenchManifest;
  records: BenchRunRecord[];
  summary: ReturnType<typeof summarize>;
}

/** 读取一次落盘结果；拒绝 hash 对不上的记录，避免把不同实验拼在一起。 */
export async function readBenchmarkResults(outputDir: string): Promise<ReadBenchmarkResults> {
  const manifest = JSON.parse(await readFile(join(outputDir, "manifest.json"), "utf8")) as BenchManifest;
  const manifestDigest = manifestHash(manifest);
  const source = await readFile(join(outputDir, "runs.jsonl"), "utf8");
  const records = source
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line) as BenchRunRecord);
  const mismatched = records.filter((record) => record.manifestHash !== manifestDigest);
  if (mismatched.length > 0) {
    throw new Error(`${outputDir} 有 ${mismatched.length} 条记录与 manifest hash 不一致`);
  }
  return { manifest, records, summary: summarize(records) };
}
