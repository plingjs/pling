// @vitest-environment node

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const file = (name: string): string =>
  readFileSync(fileURLToPath(new URL(`../benchmark/harness/${name}`, import.meta.url)), "utf8");

/** 去掉注释，避免文档里提到禁用 API 就把守卫误判成违规。 */
const codeOnly = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const DOM_ARM_SOURCES = [
  "browser.ts",
  "dom-script.ts",
  "dom-arm.ts",
  "dom-tools.ts",
  "dom-model-arm.ts",
  "model-loop.ts",
  "model-contract.ts",
] as const;

describe("BENCH-01 S3 · DOM arm isolation", () => {
  it("不 import pi 的运行时或 Surface 包", () => {
    for (const name of DOM_ARM_SOURCES) {
      const source = codeOnly(file(name));
      expect(source, name).not.toMatch(/@plingjs\/(?:core|vue|surface)/);
    }
  });

  it("不读框架声明属性、业务行标记或内部注册表", () => {
    for (const name of DOM_ARM_SOURCES) {
      const source = codeOnly(file(name));
      for (const forbidden of ["v-tool", "v-record", "v-scope", "data-order", "registry", "surface"]) {
        expect(source.toLowerCase(), `${name} 出现了 ${forbidden}`).not.toContain(forbidden);
      }
    }
  });
});
