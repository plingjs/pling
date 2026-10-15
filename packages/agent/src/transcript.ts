import type { SessionEvent } from "./types";

/**
 * 事件流 → 展示行。
 *
 * 放在 agent 层而不是某个 UI 组件里：Vue / React / 终端 / IM 通道要看到的是同一份东西，
 * 各适配器只负责把它画出来。渲染细节（颜色、折叠）不属于这里。
 *
 * 流式是**在这里收口**的：面板只管把 `streaming` 的那一行画成「还在长」，
 * 不需要知道「增量要追加、收口要替换」这套规则 —— 换个 UI 也不用重写一遍。
 */
export type TranscriptLine =
  | { kind: "user"; text: string }
  | { kind: "assistant"; text: string; streaming?: boolean }
  | { kind: "final"; text: string }
  | { kind: "notice"; text: string }
  | { kind: "cancelled"; text: string }
  | { kind: "error"; text: string }
  | { kind: "call"; id: string; tool: string; args: string }
  | { kind: "result"; id: string; ok: boolean; detail: string };

export function toTranscriptLine(event: SessionEvent): TranscriptLine {
  switch (event.type) {
    case "user":
      return { kind: "user", text: event.text };
    case "assistant":
      return { kind: "assistant", text: event.text };
    case "assistant_delta":
      return { kind: "assistant", text: event.text, streaming: true };
    case "final":
      return { kind: "final", text: event.text };
    case "notice":
      return { kind: "notice", text: event.text };
    case "cancelled":
      return { kind: "cancelled", text: "已取消" };
    case "error":
      return { kind: "error", text: `${event.code}: ${event.message}` };
    case "tool_call":
      return { kind: "call", id: event.id, tool: event.tool, args: JSON.stringify(event.args) };
    case "blocked":
      return { kind: "result", id: event.id, ok: false, detail: `被拦截：${event.reason}` };
    case "tool_result": {
      const { result } = event;
      if ("error" in result) return { kind: "result", id: event.id, ok: false, detail: result.error.code };
      const fidelity = (result.result as { fidelity?: string } | null)?.fidelity;
      const warning = (result.result as { warning?: string } | null)?.warning;
      return {
        kind: "result",
        id: event.id,
        ok: true,
        detail: warning ?? (fidelity && fidelity !== "high" ? `ok（保真度 ${fidelity}）` : "ok"),
      };
    }
  }
}

export function toTranscriptLines(events: readonly SessionEvent[]): TranscriptLine[] {
  const lines: TranscriptLine[] = [];

  for (const event of events) {
    const line = toTranscriptLine(event);
    const tail = lines[lines.length - 1];
    const streamingTail = tail && tail.kind === "assistant" && tail.streaming ? tail : null;

    // 增量：追加到正在长的那个气泡上，不新开一行
    if (line.kind === "assistant" && line.streaming) {
      if (streamingTail) {
        streamingTail.text += line.text;
        continue;
      }
      lines.push(line);
      continue;
    }

    // 收口：这一轮说完了（final，或带动作那轮的 assistant）。
    // 用它的权威文本**替换**流式拼出来的那行 —— 同一句话不显示两遍，
    // 顺带保证「流式中途重试」这种情况最终也会收敛成正确答案。
    if ((line.kind === "assistant" || line.kind === "final") && streamingTail) {
      lines[lines.length - 1] = line;
      continue;
    }

    // 取消 / 失败：这一轮不会再有下文了。已经吐出来的半句留着（用户看得见发生了什么），
    // 但要把「还在生成」的状态摘掉 —— 否则光标会一直闪下去。
    if ((line.kind === "cancelled" || line.kind === "error") && streamingTail) {
      streamingTail.streaming = false;
    }

    lines.push(line);
  }

  return lines;
}
