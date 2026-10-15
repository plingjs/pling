import { describe, expect, it } from "vitest";
import { toTranscriptLine, toTranscriptLines, type TranscriptLine } from "../src/transcript";

/** 断言辅助：确认拿到的是「结果行」并取出 detail */
const detailOf = (event: Parameters<typeof toTranscriptLine>[0]): string => {
  const line = toTranscriptLine(event) as Extract<TranscriptLine, { kind: "result" }>;
  expect(line.kind).toBe("result");
  return line.detail;
};

describe("事件流 → 展示行", () => {
  it("工具调用显示原始 id 与参数", () => {
    expect(
      toTranscriptLine({ type: "tool_call", id: "remove@order:SO-1001", tool: "remove_order_SO-1001", args: { a: 1 } }),
    ).toEqual({ kind: "call", id: "remove@order:SO-1001", tool: "remove_order_SO-1001", args: '{"a":1}' });
  });

  it("成功的动作带上保真度；low 保真度的告警要露出来", () => {
    expect(detailOf({ type: "tool_result", id: "a", tool: "a", result: { result: { ok: true } } })).toBe("ok");
    expect(
      detailOf({ type: "tool_result", id: "a", tool: "a", result: { result: { ok: true, fidelity: "auto" } } }),
    ).toBe("ok（保真度 auto）");
    expect(
      detailOf({
        type: "tool_result",
        id: "a",
        tool: "a",
        result: { result: { ok: true, fidelity: "low", warning: "仅 DOM 模拟，效果未验证" } },
      }),
    ).toBe("仅 DOM 模拟，效果未验证");
  });

  it("失败的动作只显示错误码，不刷屏", () => {
    expect(
      toTranscriptLine({
        type: "tool_result",
        id: "a",
        tool: "a",
        result: { error: { code: "PERMISSION_DENIED", message: "用户拒绝" } },
      }),
    ).toMatchObject({ ok: false, detail: "PERMISSION_DENIED" });
  });

  it("被钩子拦截的动作也算失败", () => {
    expect(toTranscriptLine({ type: "blocked", id: "a", tool: "a", reason: "风控" })).toMatchObject({
      ok: false,
      detail: "被拦截：风控",
    });
  });
});

describe("流式增量怎么并进展示行", () => {
  const delta = (text: string) => ({ type: "assistant_delta", text }) as const;

  it("多个增量并成一个气泡，最后一个 final 用权威文本收口（不是再来一行）", () => {
    const lines = toTranscriptLines([
      { type: "user", text: "你好" },
      delta("我"),
      delta("很好"),
      { type: "final", text: "我很好" },
    ]);

    expect(lines).toEqual([
      { kind: "user", text: "你好" },
      { kind: "final", text: "我很好" },
    ]);
  });

  it("还没收口时，那一行是 streaming 状态（面板据此画光标）", () => {
    const lines = toTranscriptLines([delta("正在"), delta("生成")]);

    expect(lines).toEqual([{ kind: "assistant", text: "正在生成", streaming: true }]);
  });

  it("带动作的那一轮：assistant 收口流式行，后面照常跟工具行", () => {
    const lines = toTranscriptLines([
      delta("我先搜一下"),
      { type: "assistant", text: "我先搜一下" },
      { type: "tool_call", id: "search", tool: "search", args: {} },
    ]);

    expect(lines.map((line) => line.kind)).toEqual(["assistant", "call"]);
    expect(lines[0]).toEqual({ kind: "assistant", text: "我先搜一下" });
  });

  it("中途取消：半句留着，但不再闪「正在生成」", () => {
    const lines = toTranscriptLines([delta("我刚说到一半"), { type: "cancelled" }]);

    expect(lines).toEqual([
      { kind: "assistant", text: "我刚说到一半", streaming: false },
      { kind: "cancelled", text: "已取消" },
    ]);
  });

  it("两轮的增量不会串到同一个气泡里", () => {
    const lines = toTranscriptLines([
      delta("第一句"),
      { type: "final", text: "第一句" },
      { type: "user", text: "再来" },
      delta("第二句"),
      { type: "final", text: "第二句" },
    ]);

    expect(lines.map((line) => ("text" in line ? line.text : ""))).toEqual(["第一句", "再来", "第二句"]);
  });
});
