import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { setup } from "./helpers";

describe("032 · 页面交互声明覆盖率", () => {
  it("发现未声明按钮和输入框；诊断不把它们注册成 Agent 工具", async () => {
    const { pi, cleanup } = await setup({ initial: "/orders" });
    try {
      const report = pi.inspectCoverage();
      expect(report.missing).toBe(2);
      expect(report.targets).toEqual(
        expect.arrayContaining([
          { element: "button#coverage_missing", label: "未声明按钮", status: "missing" },
          { element: "input#coverage_input", label: "未声明的搜索输入框", status: "missing" },
        ]),
      );
      expect(pi.registry.snapshot().actions.map((action) => action.id)).not.toContain("coverage_missing");
      expect(pi.registry.snapshot().actions.map((action) => action.id)).toContain("coverage_declared_demo");
    } finally {
      cleanup();
    }
  });

  it("路由变化后重新扫描当前 DOM，不把旧页面卸载的控件算进来", async () => {
    const { router, pi, cleanup } = await setup({ initial: "/orders" });
    try {
      const listDeclared = pi.inspectCoverage().declared;
      expect(listDeclared).toBeGreaterThan(1);
      await router.push({ name: "coverage-empty" });
      await nextTick();
      const report = pi.inspectCoverage();
      expect(report.declared).toBe(1);
      expect(report.declared).toBeLessThan(listDeclared);
      expect(report.missing).toBe(2);
      expect(report.targets.some((target) => target.element === "button#coverage_missing")).toBe(true);
    } finally {
      cleanup();
    }
  });
});
