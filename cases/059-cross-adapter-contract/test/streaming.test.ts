import { describe, expect, it } from "vitest";
import { toolNameOf } from "@plingjs/agent";
import { mountChat, waitFor, type ChatHarness } from "./chat-harness";

const ADAPTERS = ["react", "vue", "vanilla"] as const;

function occurrences(text: string, needle: string): number {
  return text.split(needle).length - 1;
}

async function withChats(read: (chats: ChatHarness[]) => Promise<void>): Promise<void> {
  const chats: ChatHarness[] = [];
  try {
    for (const name of ADAPTERS) chats.push(await mountChat(name));
    await read(chats);
  } finally {
    for (const chat of [...chats].reverse()) {
      try {
        await chat.destroy();
      } catch {
        // 清理失败不能掩盖真正的断言失败。
      }
    }
    document.body.replaceChildren();
  }
}

describe("Vue / React / Vanilla 流式对话端到端契约", () => {
  it("增量只长一个气泡，final 替换而不是重复；一次动作只记一条流水", async () => {
    await withChats(async (chats) => {
      for (const chat of chats) {
        await chat.send("保存当前待办");
        await waitFor(() => chat.llm.calls.length === 1);

        await chat.emit(0, "正在");
        await waitFor(() => chat.transcriptText().includes("正在"));
        expect(chat.running(), chat.name).toBe(true);
        expect(chat.assistantTexts().filter((text) => text.includes("正在")), chat.name).toHaveLength(1);

        await chat.finish(0, {
          content: "正在保存",
          toolCalls: [{ id: "call_save", name: toolNameOf("save"), arguments: "{}" }],
        });
        await waitFor(() => chat.llm.calls.length === 2);
        await waitFor(() => chat.transcriptText().includes("正在保存"));
        expect(chat.count(), chat.name).toBe(1);

        await chat.emit(1, "已保存");
        await waitFor(() => chat.transcriptText().includes("已保存"));
        await chat.finish(1, { content: "已保存" });
        await waitFor(() => !chat.running());

        const text = chat.transcriptText();
        expect(occurrences(text, "正在保存"), chat.name).toBe(1);
        expect(occurrences(text, "已保存"), chat.name).toBe(1);
        expect(chat.events.filter((event) => event.type === "tool_call"), chat.name).toHaveLength(1);
        expect(chat.events.filter((event) => event.type === "tool_result"), chat.name).toHaveLength(1);
        expect(chat.events.some((event) => event.type === "error"), chat.name).toBe(false);
      }
    });
  });

  it("取消后保留已经生成的半句，但不再显示运行中，也不伪装成失败", async () => {
    await withChats(async (chats) => {
      for (const chat of chats) {
        await chat.send("说一半再停");
        await waitFor(() => chat.llm.calls.length === 1);

        await chat.emit(0, "这是已经生成的半句");
        await waitFor(() => chat.transcriptText().includes("这是已经生成的半句"));
        expect(chat.running(), chat.name).toBe(true);

        await chat.stop();
        await waitFor(() => !chat.running());

        expect(chat.transcriptText(), chat.name).toContain("这是已经生成的半句");
        expect(chat.events.some((event) => event.type === "cancelled"), chat.name).toBe(true);
        expect(chat.events.some((event) => event.type === "error"), chat.name).toBe(false);
      }
    });
  });
});
