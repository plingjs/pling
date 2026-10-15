#!/usr/bin/env node
// 守卫「框架 / 业务」边界（规则见 AGENTS.md §1）。
// 只做静态扫描，零依赖：node scripts/check-boundaries.mjs
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, relative, resolve, dirname } from "node:path";

const ROOT = resolve(dirname(new URL(import.meta.url).pathname), "..");
const SKIP = new Set(["node_modules", "dist", ".git", ".codex", ".vite"]);
const FRAMEWORK_DIRS = ["core", "tool", "toolkit", "adapters", "registry", "runtime", "policy", "primitives"];
const SRC_EXT = /\.(ts|tsx|js|mjs|vue)$/;
const IMPORT_RE = /(?:from\s+|import\s*\(\s*)["']([^"']+)["']/g;

const problems = [];
const fail = (file, msg) => problems.push(`${relative(ROOT, file)}: ${msg}`);

function walk(dir, visit) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, visit);
    else visit(full);
  }
}

const groups = (prefix) =>
  existsSync(join(ROOT, prefix))
    ? readdirSync(join(ROOT, prefix)).map((n) => join(ROOT, prefix, n)).filter((p) => statSync(p).isDirectory())
    : [];

// 1. 框架不得依赖业务：packages/ 里不许 import 逃出本包（../../）或任何 cases/ 路径
for (const pkg of groups("packages")) {
  walk(join(pkg, "src"), (file) => {
    if (!SRC_EXT.test(file)) return;
    const code = readFileSync(file, "utf8");
    for (const [, spec] of code.matchAll(IMPORT_RE)) {
      if (spec.includes("cases/") || /(^|\/)\.\.\/\.\.\//.test(spec)) {
        fail(file, `框架包内出现跨包 / 业务引用："${spec}"`);
      }
    }
  });
}

// 2. 业务案例不得内嵌框架实现：cases/*/src 下不许出现 core/tool/adapters 等目录
for (const c of groups("cases")) {
  const src = join(c, "src");
  if (!existsSync(src)) continue;
  for (const name of readdirSync(src)) {
    if (FRAMEWORK_DIRS.includes(name) && statSync(join(src, name)).isDirectory()) {
      fail(join(src, name), `业务案例内嵌了框架实现目录 src/${name}/`);
    }
  }
}

// 3. 历史快照必须自包含：archive/* 不许依赖 @pageelf/*
for (const a of groups("archive")) {
  const pj = join(a, "package.json");
  if (!existsSync(pj)) continue;
  const parsed = JSON.parse(readFileSync(pj, "utf8"));
  for (const field of ["dependencies", "devDependencies", "peerDependencies"]) {
    for (const dep of Object.keys(parsed[field] ?? {})) {
      if (dep.startsWith("@pageelf/")) fail(pj, `快照依赖了框架包 ${dep}（快照必须冻结自包含）`);
    }
  }
}

// 4. 根目录只允许约定的顶层条目
const ALLOWED_TOP = new Set([
  "packages", "cases", "archive", "docs", "opensource", "scripts",
  "node_modules", ".gitignore", ".codex", "README.md", "AGENTS.md", "package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml",
]);
for (const name of readdirSync(ROOT)) {
  if (name.startsWith(".")) continue;
  if (!ALLOWED_TOP.has(name)) problems.push(`仓库根出现未约定的条目：「${name}」`);
}

if (problems.length) {
  console.error(`✗ 边界检查失败（${problems.length} 处）：`);
  for (const p of problems) console.error("  - " + p);
  process.exit(1);
}
console.log("✓ 边界检查通过：packages 不碰业务、cases 不含框架实现、archive 自包含。");
