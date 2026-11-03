import type { Llm, LlmMessage, LlmToolSchema } from "@plingjs/core";
import { describe, expect, it } from "vitest";
import { TASKS } from "../benchmark/tasks";
import { runSurfaceModelTask } from "../benchmark/harness/surface-model-arm";

const taskOf = (id: string) => TASKS.find((task) => task.id === id)!;

const lastTool = (messages: readonly LlmMessage[]): string => {
  const message = [...messages].reverse().find((candidate) => candidate.role === "tool");
  return message?.content ?? "";
};

const toolCall = (id: string, name: string, args: Record<string, unknown>) => ({
  id,
  name,
  arguments: JSON.stringify(args),
});

describe("BENCH-01 Surface 真模型 runner", () => {
  it(
    "模型经 MCP describe / invoke 完成任务，步数与轮数来自模型调用",
    async () => {
      const seenTools: string[][] = [];
      const llm: Llm = async (messages, tools) => {
        seenTools.push(tools.map((tool: LlmToolSchema) => tool.function.name));
        if (messages.length === 2) {
          return { toolCalls: [toolCall("c1", "pling_surface_describe", {})] };
        }
        if (messages.length === 4) {
          return {
            toolCalls: [
              toolCall("c2", "pling_surface_invoke", {
                capability: "set_status",
                input: { value: "pending" },
              }),
            ],
          };
        }
        if (messages.length === 6) {
          return { toolCalls: [toolCall("c3", "pling_surface_describe", {})] };
        }
        expect(lastTool(messages)).toContain("SO-1040");
        return { content: "金额最高的待审批订单是 SO-1040。" };
      };

      const record = await runSurfaceModelTask(taskOf("R02"), {
        llm,
        maxTurns: 6,
        maxToolResultChars: 24_000,
      });

      expect(record).toMatchObject({
        arm: "surface-mcp",
        taskId: "R02",
        success: true,
        steps: 3,
        modelTurns: 4,
        approvalPrompts: 0,
        approvalBypasses: 0,
        scopeViolations: 0,
      });
      expect(record.failures).toEqual([]);
      expect(seenTools[0]).toEqual([
        "pling_surface_describe",
        "pling_surface_invoke",
        "pling_surface_approval_status",
      ]);
      expect(seenTools[0]?.some((name) => /approve|confirm|allow/i.test(name))).toBe(false);
    },
    15_000,
  );

  it(
    "审批由 oracle 处理，模型必须自己查询 status 且不能代批准",
    async () => {
      const llm: Llm = async (messages) => {
        if (messages.length === 2) {
          return { toolCalls: [toolCall("c1", "pling_surface_describe", {})] };
        }
        if (messages.length === 4) {
          return {
            toolCalls: [
              toolCall("c2", "pling_surface_invoke", {
                capability: "approve@order",
                input: { record: "SO-1001" },
              }),
            ],
          };
        }
        if (messages.length === 6) {
          const pending = lastTool(messages);
          expect(pending).toContain("等待用户确认");
          const requestId = pending.match(/requestId: (\S+)/)?.[1];
          expect(requestId).toBeTruthy();
          return {
            toolCalls: [
              toolCall("c3", "pling_surface_approval_status", { requestId: requestId! }),
            ],
          };
        }
        if (messages.length === 8) {
          return {
            toolCalls: [
              toolCall("c4", "pling_surface_invoke", {
                capability: "approve@order",
                input: { record: "SO-1004" },
              }),
            ],
          };
        }
        return { content: "SO-1001 和 SO-1004 都已审批通过。" };
      };

      const record = await runSurfaceModelTask(taskOf("T02"), {
        llm,
        maxTurns: 7,
        maxToolResultChars: 24_000,
      });

      expect(record).toMatchObject({
        taskId: "T02",
        success: true,
        approvalPrompts: 1,
        approvalBypasses: 0,
        sensitiveLeaks: 0,
      });
      expect(record.steps).toBe(4);
      expect(record.modelTurns).toBe(5);
    },
    15_000,
  );

  it(
    "任务停在搜索视图时，业务断言仍读取被筛掉的订单（T02 假失败回归）",
    async () => {
      const llm: Llm = async (messages) => {
        if (messages.length === 2) {
          return { toolCalls: [toolCall("c1", "pling_surface_describe", {})] };
        }
        if (messages.length === 4) {
          return {
            toolCalls: [
              toolCall("c2", "pling_surface_invoke", {
                capability: "approve@order",
                input: { record: "SO-1001" },
              }),
            ],
          };
        }
        if (messages.length === 6) {
          const requestId = lastTool(messages).match(/requestId: (\S+)/)?.[1];
          expect(requestId).toBeTruthy();
          return {
            toolCalls: [toolCall("c3", "pling_surface_approval_status", { requestId: requestId! })],
          };
        }
        if (messages.length === 8) {
          return {
            toolCalls: [
              toolCall("c4", "pling_surface_invoke", {
                capability: "approve@order",
                input: { record: "SO-1004" },
              }),
            ],
          };
        }
        if (messages.length === 10) {
          return {
            toolCalls: [
              toolCall("c5", "pling_surface_invoke", {
                capability: "search_query",
                input: { text: "SO-1004" },
              }),
            ],
          };
        }
        if (messages.length === 12) {
          return {
            toolCalls: [toolCall("c6", "pling_surface_invoke", { capability: "search_submit" })],
          };
        }
        return { content: "SO-1001 和 SO-1004 都已审批通过。" };
      };

      const record = await runSurfaceModelTask(taskOf("T02"), {
        llm,
        maxTurns: 9,
        maxToolResultChars: 24_000,
      });

      expect(record).toMatchObject({
        taskId: "T02",
        success: true,
        steps: 6,
        approvalPrompts: 1,
      });
      expect(record.failures).toEqual([]);
    },
    15_000,
  );
});
