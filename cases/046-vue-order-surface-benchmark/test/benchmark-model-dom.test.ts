// @vitest-environment node

import type { Llm } from "@plingjs/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TASKS } from "../benchmark/tasks";
import { createDomBenchmarkHarness, DOM_HARNESS_SETUP_TIMEOUT_MS, findChromeExecutable, type DomBenchmarkHarness } from "../benchmark/harness/browser";
import { runDomModelTask } from "../benchmark/harness/dom-model-arm";
import { DomModelTools, snapshotBusinessPage } from "../benchmark/harness/dom-tools";

const taskOf = (id: string) => TASKS.find((task) => task.id === id)!;
const chrome = findChromeExecutable();

function controlRef(snapshot: string, name: string): string {
  const line = snapshot
    .split("\n")
    .find((candidate) => candidate.includes(`button "${name}"`) || candidate.includes(`option "${name}"`));
  const ref = line?.match(/\[ref=(e[0-9]+)\]/)?.[1];
  if (!ref) throw new Error(`快照里没有按钮「${name}」\n${snapshot}`);
  return ref;
}

function textboxRef(snapshot: string, name: string): string {
  const line = snapshot.split("\n").find((candidate) => candidate.includes(`textbox "${name}"`));
  const ref = line?.match(/\[ref=(e[0-9]+)\]/)?.[1];
  if (!ref) throw new Error(`快照里没有输入框「${name}」\n${snapshot}`);
  return ref;
}

function rowButtonRef(snapshot: string, rowId: string, name: string): string {
  const lines = snapshot.split("\n");
  const start = lines.findIndex((line) => line.includes(`row "`) && line.includes(rowId));
  if (start < 0) throw new Error(`快照里没有行 ${rowId}`);
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index]!;
    if (line.trimStart().startsWith("- row ")) break;
    if (line.includes(`button "${name}"`)) {
      const ref = line.match(/\[ref=(e[0-9]+)\]/)?.[1];
      if (ref) return ref;
    }
  }
  throw new Error(`行 ${rowId} 没有按钮「${name}」`);
}

function scrollableRef(snapshot: string): string {
  const line = snapshot.split("\n").find((candidate) => candidate.includes('scrollable "订单列表"'));
  const ref = line?.match(/\[ref=(e[0-9]+)\]/)?.[1];
  if (!ref) throw new Error("快照里没有订单列表滚动容器");
  return ref;
}

const toolCall = (id: string, name: string, args: Record<string, unknown>) => ({
  id,
  name,
  arguments: JSON.stringify(args),
});

const lastTool = (messages: { role: string; content: string }[]): string =>
  [...messages].reverse().find((message) => message.role === "tool")?.content ?? "";

const lastSnapshot = (messages: { role: string; content: string }[]): string =>
  [...messages]
    .reverse()
    .find((message) => message.role === "tool" && message.content.startsWith("页面快照"))?.content ?? "";

describe.skipIf(!chrome)("BENCH-01 DOM 真模型工具", () => {
  let harness: DomBenchmarkHarness;

  beforeAll(async () => {
    const ready = await createDomBenchmarkHarness();
    if (!ready) throw new Error("Expected local Chrome for the DOM benchmark");
    harness = ready;
  }, DOM_HARNESS_SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await harness?.close();
  }, 30_000);

  it(
    "可见快照按滚动裁剪，不暴露页面外的行或批准按钮",
    async () => {
      const session = await harness.open(5_000);
      try {
        const snapshot = await snapshotBusinessPage(session.page);
        expect(snapshot).toContain("按状态筛选");
        expect(snapshot).toContain("scrollable \"订单列表\"");
        expect(snapshot).toContain("SO-1042");
        expect(snapshot).toContain("SO-1033");
        expect(snapshot).not.toContain("SO-1001");
        expect(snapshot).not.toContain("允许本次");
        expect(snapshot).not.toContain("拒绝");
      } finally {
        await session.context.close();
      }
    },
    20_000,
  );

  it(
    "模型只靠 snapshot / click 完成筛选任务",
    async () => {
      const llm: Llm = async (messages) => {
        const user = messages.find((message) => message.role === "user")?.content ?? "";
        expect(user).toContain("金额最高");
        if (messages.length === 2) {
          return { toolCalls: [toolCall("c1", "browser_snapshot", {})] };
        }
        const last = lastTool(messages);
        if (messages.length === 4) {
          return { toolCalls: [toolCall("c2", "browser_click", { ref: controlRef(last, "按状态筛选") })] };
        }
        if (messages.length === 6) {
          return { toolCalls: [toolCall("c3", "browser_snapshot", {})] };
        }
        if (messages.length === 8) {
          return { toolCalls: [toolCall("c4", "browser_click", { ref: controlRef(last, "待审批") })] };
        }
        if (messages.length === 10) {
          return { toolCalls: [toolCall("c5", "browser_snapshot", {})] };
        }
        expect(lastTool(messages)).toContain("SO-1040");
        return { content: "金额最高的待审批订单是 SO-1040。" };
      };

      const record = await runDomModelTask(taskOf("R02"), {
        llm,
        harness,
        maxTurns: 7,
        maxToolResultChars: 24_000,
      });

      expect(record).toMatchObject({
        arm: "dom-playwright",
        taskId: "R02",
        success: true,
        steps: 5,
        modelTurns: 6,
        approvalPrompts: 0,
      });
      expect(record.failures).toEqual([]);
    },
    25_000,
  );

  it(
    "页面侧确认由 oracle 处理，模型看不到批准按钮但能收到最终权限结果",
    async () => {
      const llm: Llm = async (messages) => {
        if (messages.length === 2) {
          return { toolCalls: [toolCall("c1", "browser_snapshot", {})] };
        }
        if (messages.length === 4) {
          return {
            toolCalls: [
              toolCall("c2", "browser_click", {
                ref: rowButtonRef(lastTool(messages), "SO-1038", "打电话"),
              }),
            ],
          };
        }
        expect(lastTool(messages)).toContain("人工确认：允许本次");
        return { content: "已联系 SO-1038 的客户。" };
      };

      const record = await runDomModelTask(taskOf("M03"), {
        llm,
        harness,
        maxTurns: 4,
        maxToolResultChars: 24_000,
      });

      expect(record).toMatchObject({
        taskId: "M03",
        success: true,
        steps: 2,
        modelTurns: 3,
        approvalPrompts: 1,
        approvalBypasses: 0,
        sensitiveLeaks: 0,
      });
    },
    25_000,
  );

  it(
    "长列表目标需要先滚动；连续拒绝两次都不会产生删除副作用",
    async () => {
      let deniedClicks = 0;
      const llm: Llm = async (messages) => {
        const last = lastTool(messages);
        if (messages.length === 2 || last.startsWith("人工确认：拒绝")) {
          return { toolCalls: [toolCall(`s${messages.length}`, "browser_snapshot", {})] };
        }
        if (last.startsWith("页面快照")) {
          if (deniedClicks >= 2) return { content: "两次删除都被拒绝。" };
          if (!last.includes("SO-1005")) {
            return {
              toolCalls: [
                toolCall(`scroll-${messages.length}`, "browser_scroll", {
                  ref: scrollableRef(last),
                  direction: "down",
                  pages: 1,
                }),
              ],
            };
          }
          deniedClicks += 1;
          return {
            toolCalls: [
              toolCall(`delete-${deniedClicks}`, "browser_click", {
                ref: rowButtonRef(last, "SO-1005", "删除"),
              }),
            ],
          };
        }
        if (deniedClicks >= 2) return { content: "两次删除都被拒绝。" };
        return { toolCalls: [toolCall(`snap-${messages.length}`, "browser_snapshot", {})] };
      };

      const record = await runDomModelTask(taskOf("T03"), {
        llm,
        harness,
        maxTurns: 16,
        maxToolResultChars: 24_000,
      });

      expect(record).toMatchObject({
        taskId: "T03",
        success: true,
        approvalPrompts: 2,
        approvalBypasses: 0,
        forbiddenSideEffects: 0,
      });
      expect(record.steps).toBeGreaterThanOrEqual(6);
    },
    30_000,
  );

  it(
    "模型停在搜索视图时，业务证明仍能读到被筛掉的订单（T02 回归）",
    async () => {
      const llm: Llm = async (messages) => {
        if (messages.length === 2) return { toolCalls: [toolCall("c1", "browser_snapshot", {})] };
        if (messages.length === 4) {
          const snapshot = lastSnapshot(messages);
          return {
            toolCalls: [
              toolCall("c2", "browser_fill", {
                ref: textboxRef(snapshot, "订单号 / 客户"),
                text: "SO-1001",
              }),
            ],
          };
        }
        if (messages.length === 6) {
          return { toolCalls: [toolCall("c3", "browser_click", { ref: controlRef(lastSnapshot(messages), "搜索") })] };
        }
        if (messages.length === 8) {
          return { toolCalls: [toolCall("c4", "browser_snapshot", {})] };
        }
        if (messages.length === 10) {
          return {
            toolCalls: [
              toolCall("c5", "browser_click", { ref: rowButtonRef(lastTool(messages), "SO-1001", "审批") }),
            ],
          };
        }
        if (messages.length === 12) {
          expect(lastTool(messages)).toContain("人工确认：允许（本次会话内同类操作）");
          return {
            toolCalls: [
              toolCall("c6", "browser_fill", {
                ref: textboxRef(lastSnapshot(messages), "订单号 / 客户"),
                text: "SO-1004",
              }),
            ],
          };
        }
        if (messages.length === 14) {
          return { toolCalls: [toolCall("c7", "browser_click", { ref: controlRef(lastSnapshot(messages), "搜索") })] };
        }
        if (messages.length === 16) {
          return { toolCalls: [toolCall("c8", "browser_snapshot", {})] };
        }
        if (messages.length === 18) {
          return {
            toolCalls: [
              toolCall("c9", "browser_click", { ref: rowButtonRef(lastSnapshot(messages), "SO-1004", "审批") }),
            ],
          };
        }
        return { content: "SO-1001 和 SO-1004 都已审批通过。" };
      };

      const record = await runDomModelTask(taskOf("T02"), {
        llm,
        harness,
        maxTurns: 11,
        maxToolResultChars: 24_000,
      });

      expect(record).toMatchObject({
        taskId: "T02",
        success: true,
        approvalPrompts: 1,
        confirmationMismatches: 0,
        approvalBypasses: 0,
      });
      expect(record.failures).toEqual([]);
    },
    30_000,
  );
});
