import { describe, expect, it, vi } from "vitest";
import { setup } from "./helpers";

describe("048 · 存量 Vue 迁移的边界", () => {
  it("Agent 只看得见 v-tool 声明过的动作", () => {
    const { ids, cleanup } = setup();
    try {
      expect(ids()).toEqual(
        expect.arrayContaining([
          "search_tickets",
          "filter_all",
          "filter_open",
          "filter_progress",
          "close_ticket@ticket:T-1001",
          "close_ticket@ticket:T-1005",
        ]),
      );
      expect(ids()).not.toContain("export_tickets");
    } finally {
      cleanup();
    }
  });

  it("执行动作和用户点按钮走同一条业务路径", async () => {
    const { run, row, wrapper, cleanup } = setup();
    try {
      const result = await run("close_ticket@ticket:T-1002");
      expect("error" in result).toBe(false);
      expect(row("T-1002").classes()).toContain("ticket--closed");
      expect(row("T-1002").text()).toContain("已关闭");
      expect(wrapper.find(".subtitle").text()).toContain("4 条未关闭");
    } finally {
      cleanup();
    }
  });

  it("筛选与搜索能组合成一条连续任务，且都来自真实模板声明", async () => {
    const { run, visibleIds, wrapper, cleanup } = setup();
    try {
      const filtered = await run("filter_open");
      expect("error" in filtered).toBe(false);
      expect(visibleIds()).toEqual(["T-1001", "T-1003", "T-1004"]);

      const searched = await run("search_tickets", { text: "发票" });
      expect("error" in searched).toBe(false);
      expect(visibleIds()).toEqual(["T-1003"]);
      expect(wrapper.find("#ticket_search").element).toHaveProperty("value", "发票");

      const closed = await run("close_ticket@ticket:T-1003");
      expect("error" in closed).toBe(false);
      expect(visibleIds()).toEqual([]);
      expect(wrapper.find(".empty").text()).toContain("没有匹配的工单");
    } finally {
      cleanup();
    }
  });

  it("未声明的导出按钮既不在动作清单里，也不会被覆盖率诊断偷偷注册", () => {
    const { pi, cleanup } = setup();
    try {
      const report = pi.inspectCoverage();
      expect(report.missing).toBe(1);
      expect(report.targets).toContainEqual(
        expect.objectContaining({
          element: "button#export_tickets",
          label: "导出全部工单",
          status: "missing",
        }),
      );
      expect(pi.registry.snapshot().actions.map((action) => action.id)).not.toContain("export_tickets");
    } finally {
      cleanup();
    }
  });

  it("开发期诊断只提示漏声明，不改变动作清单", async () => {
    const { warnings, cleanup } = setup({ diagnostics: true });
    try {
      await vi.waitFor(() => {
        expect(warnings.some((message) => message.includes("交互声明覆盖率"))).toBe(true);
      });
      expect(warnings.some((message) => message.includes("1/10"))).toBe(true);
    } finally {
      cleanup();
    }
  });
});
