// @vitest-environment node

import { describe, expect, it } from "vitest";
import { createDomBenchmarkHarness, findChromeExecutable } from "../benchmark/harness/browser";
import { DomModelTools } from "../benchmark/harness/dom-tools";
import type { BenchModelTool } from "../benchmark/harness/model-loop";

const chrome = findChromeExecutable();
const suite = chrome ? describe : describe.skip;

function refFor(snapshot: string, pattern: RegExp): string {
  const line = snapshot.split("\n").find((candidate) => pattern.test(candidate));
  const ref = line?.match(/\[ref=(e[0-9]+)\]/)?.[1];
  if (!ref) throw new Error(`快照里找不到 ${pattern}：
${snapshot}`);
  return ref;
}

suite("047 · DOM 工具层（真浏览器）", () => {
  it(
    "snapshot / fill / click / upload / drag / approval 能完成完整向导",
    async () => {
      const harness = await createDomBenchmarkHarness();
      if (!harness) throw new Error("找不到本机 Chrome");
      const session = await harness.open(5_000);
      const tools = new DomModelTools(session.page, ["allow"]);
      const byName = new Map(tools.tools().map((tool) => [tool.schema.function.name, tool]));
      const run = async (name: string, input: Record<string, unknown> = {}): Promise<string> => {
        const tool = byName.get(name) as BenchModelTool | undefined;
        if (!tool) throw new Error(`缺少工具 ${name}`);
        const result = await tool.execute(input);
        return typeof result === "string" ? result : result.text;
      };
      const snapshot = (): Promise<string> => run("browser_snapshot");

      try {
        let view = await snapshot();
        expect(view).toContain('button "所属行业"');
        expect(view).not.toContain("v-tool");
        expect(view).not.toContain("registry");

        await run("browser_fill", { ref: refFor(view, /textbox "例如：北京晨光科技有限公司"/), text: "北京晨光科技有限公司" });
        view = await snapshot();
        await run("browser_click", { ref: refFor(view, /button "所属行业"/) });
        const deadline = Date.now() + 2_000;
        do {
          view = await snapshot();
          if (view.includes('option "制造业')) break;
          await new Promise((resolve) => setTimeout(resolve, 25));
        } while (Date.now() < deadline);
        expect(view).toContain('listbox "远程行业选项"');
        await run("browser_click", { ref: refFor(view, /option "制造业/) });
        view = await snapshot();
        await run("browser_fill", { ref: refFor(view, /numberbox "例如：120"/), text: "120" });
        view = await snapshot();
        await run("browser_click", { ref: refFor(view, /button "下一步"/) });

        view = await snapshot();
        await run("browser_fill", { ref: refFor(view, /textbox "例如：王小明"/), text: "王小明" });
        view = await snapshot();
        await run("browser_fill", { ref: refFor(view, /textbox "name@company.com"/), text: "xiaoming.wang@example.com" });
        view = await snapshot();
        await run("browser_fill", { ref: refFor(view, /textbox "11 位手机号"/), text: "13800001234" });
        view = await snapshot();
        await run("browser_click", { ref: refFor(view, /button "下一步"/) });

        view = await snapshot();
        expect(view).toContain('file "上传营业执照文件"');
        expect(view).toContain('file "上传授权书文件"');
        await run("browser_upload", { ref: refFor(view, /file "上传营业执照文件"/), filename: "license-2026.pdf" });
        view = await snapshot();
        await run("browser_upload", { ref: refFor(view, /file "上传授权书文件"/), filename: "authorization-2026.pdf" });
        view = await snapshot();
        await run("browser_drag", {
          from: refFor(view, /listitem ".*周法务/),
          to: refFor(view, /listitem ".*林财务/),
        });
        view = await snapshot();
        expect(view.indexOf("周法务")).toBeLessThan(view.indexOf("林财务"));

        await run("browser_click", { ref: refFor(view, /button "提交前检查"/) });
        view = await snapshot();
        expect(view).toContain('dialog "确认提交供应商入驻申请"');
        await run("browser_click", { ref: refFor(view, /button "确认提交"/) });
        view = await snapshot();
        expect(view).toContain('heading "申请已提交，等待审批"');
        await tools.assertOracleConsumed();
        expect(tools.approvalPrompts).toBe(1);
        expect(tools.issues).toEqual([]);
      } finally {
        await session.context.close();
        await harness.close();
      }
    },
    60_000,
  );
});
