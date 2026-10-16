import { describe, expect, it } from "vitest";
import type { ReplayTurn } from "@pageelf/agent";
import { DEFAULT_NOTE, applyInput, noteIn, orderIdIn, retarget, withNote } from "../demo/replay-args";

/**
 * 脚本模型（replay）读不懂语义，只能把用户这句话里的目标替换进写死的脚本。
 *
 * 为什么值得单测：真出过事故 —— 用户说「SO-1002 备注改为 约吃饭」，
 * 脚本却把备注写成了写死的「重要客户，优先处理」。
 * **说 A 做 B，比做不到更糟**（这条原则在 011 也写过一次）。
 */

const EDIT_TURNS: ReplayTurn[] = [
  { content: "SO-1002 不在可见区，我先把它搜出来。", calls: [{ tool: "search_query", args: { text: "SO-1002" } }] },
  { content: "打开编辑弹窗。", calls: [{ tool: "edit@order:SO-1002" }] },
  { content: "填上备注。", calls: [{ tool: "dialog_note", args: { text: DEFAULT_NOTE } }] },
  { content: "保存并关闭弹窗。", calls: [{ tool: "dialog_save" }] },
];

const noteArgOf = (turns: readonly ReplayTurn[]): unknown =>
  turns.flatMap((turn) => turn.calls ?? []).find((call) => call.tool === "dialog_note")?.args?.text;

describe("从这句话里读出目标", () => {
  it("订单号：大小写都认，统一成大写", () => {
    expect(orderIdIn("删除 so-1042")).toBe("SO-1042");
    expect(orderIdIn("把这条改一下")).toBeNull();
  });

  it("备注文本：引号优先，其次「备注改为 X」", () => {
    expect(noteIn("SO-1002 备注改为 约吃饭")).toBe("约吃饭");
    expect(noteIn("备注改成「约吃饭」")).toBe("约吃饭");
    expect(noteIn("备注：“约吃饭”")).toBe("约吃饭");
    expect(noteIn("把备注写成 约吃饭")).toBe("约吃饭");
    // 不是在说备注 → 不动脚本
    expect(noteIn("删除 SO-1001")).toBeNull();
    expect(noteIn("清掉备注")).toBeNull();
  });
});

describe("替换进脚本", () => {
  it("订单号：话术、工具名、参数一起换", () => {
    const out = retarget(EDIT_TURNS, "SO-1042");
    expect(out[0]!.content).toContain("SO-1042");
    expect(out.flatMap((t) => t.calls ?? []).map((c) => c.tool)).toContain("edit@order:SO-1042");
    expect(out[0]!.calls![0]!.args).toEqual({ text: "SO-1042" });
  });

  it("备注：只动「填备注」那一步，别的步骤不碰", () => {
    const out = withNote(EDIT_TURNS, "约吃饭");
    expect(noteArgOf(out)).toBe("约吃饭");
    expect(out.flatMap((t) => t.calls ?? []).map((c) => c.tool)).toContain("dialog_save");
  });

  it("★ 一句话同时给订单号和备注：两个都替换（真出过的那个事故）", () => {
    const out = applyInput(EDIT_TURNS, "SO-1002 备注改为 约吃饭");
    expect(noteArgOf(out)).toBe("约吃饭");
    expect(noteArgOf(out)).not.toBe(DEFAULT_NOTE);
    expect(out.flatMap((t) => t.calls ?? []).map((c) => c.tool)).toContain("edit@order:SO-1002");
  });

  it("没提到就保持原样（默认脚本照旧能跑）", () => {
    const out = applyInput(EDIT_TURNS, "编辑 SO-1002 的备注");
    expect(noteArgOf(out)).toBe(DEFAULT_NOTE);
  });

  it("不改动原脚本（返回新数组）", () => {
    applyInput(EDIT_TURNS, "SO-1002 备注改为 约吃饭");
    expect(noteArgOf(EDIT_TURNS)).toBe(DEFAULT_NOTE);
  });
});
