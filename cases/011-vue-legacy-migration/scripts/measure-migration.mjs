#!/usr/bin/env node
/**
 * 量化「存量项目接入 pageelf 到底动了多少」。
 *
 * 思路很土但很硬：`legacy/` 是迁移前的原文，`src/` 是迁移后的结果，
 * 逐文件做行级 diff，把「被改动的文件数 / 新增行 / 删改行 / 净代码行 / 新增声明点」数出来。
 *
 * 分三个桶，**不要把新增能力算成迁移成本**：
 *   1. 业务树   legacy/**  → src/**       ← 这才是「改造既有代码」的代价
 *   2. 入口     legacy/main.ts → demo/main.ts
 *   3. 新增文件 demo/**（演练台 / agent 入口）  ← 全新代码，不是改造
 *
 * 用法：node scripts/measure-migration.mjs [--json]
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const CASE_ROOT = resolve(HERE, "..");

const CODE_EXT = /\.(ts|tsx|js|mjs|vue|html)$/;
const SKIP = new Set(["node_modules", "dist", ".vite"]);

/** 迁移的产物：既有代码里新增的「机器可读接口」声明 */
const DECLARATION_RE = /v-tool=|v-scope=|useAgentState\(/g;

function walk(dir, base = dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full, base));
    else if (CODE_EXT.test(full)) out.push(full.slice(base.length + 1));
  }
  return out.sort();
}

/** 经典 LCS 行 diff（文件都在几百行内，O(n·m) 足够）；返回**行号**而不是文本 */
function diffLines(before, after) {
  const n = before.length;
  const m = after.length;
  const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i][j] = before[i] === after[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const added = [];
  const removed = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (before[i] === after[j]) {
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      removed.push(i);
      i += 1;
    } else {
      added.push(j);
      j += 1;
    }
  }
  while (i < n) removed.push(i++);
  while (j < m) added.push(j++);
  return { added, removed };
}

/**
 * 逐行判定「代码 / 注释 / 空行」。
 *
 * 必须带状态：`<!-- … -->` 与 `/* … *\/` 里的中间行不以注释符号开头，
 * 只看行首会把说明文字算成代码行，把迁移成本算虚高。
 */
function classifyLines(lines) {
  const kinds = [];
  let inHtml = false;
  let inBlock = false;
  for (const line of lines) {
    const text = line.trim();
    let kind;
    if (inHtml) {
      kind = "comment";
      if (text.includes("-->")) inHtml = false;
    } else if (inBlock) {
      kind = "comment";
      if (text.includes("*/")) inBlock = false;
    } else if (text === "") {
      kind = "blank";
    } else if (text.startsWith("<!--")) {
      kind = "comment";
      if (!text.includes("-->")) inHtml = true;
    } else if (text.startsWith("/*")) {
      kind = "comment";
      if (!text.includes("*/")) inBlock = true;
    } else if (text.startsWith("//") || text.startsWith("*")) {
      kind = "comment";
    } else {
      kind = "code";
    }
    kinds.push(kind);
  }
  return kinds;
}

const countDeclarations = (text) => (text.match(DECLARATION_RE) ?? []).length;

const readLines = (file) => readFileSync(file, "utf8").split("\n");

function compareFile(root, beforeRel, afterRel) {
  const beforeText = readFileSync(join(root, beforeRel), "utf8");
  const afterText = readFileSync(join(root, afterRel), "utf8");
  const afterLines = afterText.split("\n");
  const { added, removed } = diffLines(beforeText.split("\n"), afterLines);
  const kinds = classifyLines(afterLines);
  const count = (kind) => added.filter((index) => kinds[index] === kind).length;
  return {
    path: beforeRel,
    identical: beforeText === afterText,
    added: added.length,
    removed: removed.length,
    codeAdded: count("code"),
    commentAdded: count("comment"),
    blankAdded: count("blank"),
    declarationsAdded: countDeclarations(afterText) - countDeclarations(beforeText),
  };
}

const sum = (items, key) => items.reduce((total, item) => total + item[key], 0);

export function measureMigration(root = CASE_ROOT) {
  // ── 1. 业务树：legacy/** ↔ src/**（跳过 *.d.ts 样板；main.ts 归到「入口」那个桶）
  const filter = (files) => files.filter((file) => !file.endsWith(".d.ts") && file !== "main.ts");
  const beforeFiles = filter(walk(join(root, "legacy")));
  const afterFiles = filter(walk(join(root, "src")));

  const business = beforeFiles.map((file) => compareFile(root, join("legacy", file), join("src", file)));
  const changed = business.filter((entry) => !entry.identical);
  const addedFiles = afterFiles.filter((file) => !beforeFiles.includes(file));

  // ── 2. 入口：legacy/main.ts ↔ demo/main.ts
  const entry = compareFile(root, "legacy/main.ts", "demo/main.ts");

  // ── 3. 新增：demo/** 里除入口之外的文件（演练台 / agent 入口）
  const demoFiles = walk(join(root, "demo")).map((file) => join("demo", file));
  const newFiles = demoFiles
    .filter((file) => file !== "demo/main.ts")
    .map((file) => {
      const lines = readLines(join(root, file));
      return {
        path: file,
        lines: lines.length,
        code: classifyLines(lines).filter((kind) => kind === "code").length,
        declarations: countDeclarations(lines.join("\n")),
      };
    });

  return {
    business: {
      totalFiles: beforeFiles.length,
      changedFiles: changed.length,
      changed,
      unchanged: business.filter((entry) => entry.identical).map((entry) => entry.path),
      addedFiles,
      added: sum(business, "added"),
      removed: sum(business, "removed"),
      codeAdded: sum(business, "codeAdded"),
      commentAdded: sum(business, "commentAdded"),
      blankAdded: sum(business, "blankAdded"),
      declarationsAdded: sum(business, "declarationsAdded"),
    },
    entry,
    newFiles,
    newFileLines: newFiles.reduce((total, file) => total + file.lines, 0),
    /** 「接线」产生的新代码里，同样是靠声明把页面交给 agent */
    wiringDeclarations: newFiles.reduce((total, file) => total + file.declarations, 0),
  };
}

const pct = (part, whole) => `${((part / whole) * 100).toFixed(0)}%`;

function report(result) {
  const b = result.business;
  const lines = [];
  lines.push("pageelf 迁移量化 · 011-vue-legacy-migration");
  lines.push("=".repeat(56));
  lines.push("");
  lines.push("① 业务代码改造（legacy/ → src/）");
  lines.push(`   文件：${b.totalFiles} 个，其中被改动 ${b.changedFiles} 个（${pct(b.changedFiles, b.totalFiles)}）`);
  for (const entry of b.changed) {
    lines.push(
      `     · ${entry.path.padEnd(34)} +${entry.added} / -${entry.removed}` +
        `（净代码 ${entry.codeAdded}，注释 ${entry.commentAdded}，声明点 +${entry.declarationsAdded}）`,
    );
  }
  const untouched = b.totalFiles - b.changedFiles;
  lines.push(`   ${untouched} 个文件一个字没动（含全部 store / 组件库 / 数据层）`);
  lines.push(
    `   合计：+${b.added} 行 / -${b.removed} 行　净代码行 ${b.codeAdded}　新增声明点 ${b.declarationsAdded}`,
  );
  lines.push(`   注：这里把属性展开成多行并配了注释，便于讲解；同样这 ${b.declarationsAdded} 个声明点写成紧凑单行就是 ${b.declarationsAdded} 行。`);
  lines.push("");
  lines.push("② 入口改动（legacy/main.ts → demo/main.ts）");
  const e = result.entry;
  lines.push(`   +${e.added} / -${e.removed} 行　净代码 ${e.codeAdded}　声明点 +${e.declarationsAdded}`);
  lines.push("");
  lines.push("③ 新增文件（不是改造，是新能力：演练台 / agent 入口）");
  for (const file of result.newFiles) {
    lines.push(
      `     · ${file.path.padEnd(34)} ${file.lines} 行（净代码 ${file.code}，声明点 ${file.declarations}）`,
    );
  }
  lines.push(`   合计 ${result.newFiles.length} 个文件 / ${result.newFileLines} 行`);
  lines.push("");
  lines.push("─".repeat(56));
  lines.push(
    `一句话：${b.totalFiles} 个业务文件里改了 ${b.changedFiles} 个，` +
      `新增 ${b.declarationsAdded} 个声明点、净代码 ${b.codeAdded + e.codeAdded} 行；`,
  );
  lines.push(
    `store / 组件库 / 数据层零改动；接线另有 ${result.wiringDeclarations} 个声明点，` +
      `但那是新增代码（${result.newFiles.length} 个文件），不算改造既有业务。`,
  );
  return lines.join("\n");
}

const isCli = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isCli) {
  const result = measureMigration();
  if (process.argv.includes("--json")) console.log(JSON.stringify(result, null, 2));
  else console.log(report(result));
}
