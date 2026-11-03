import { afterEach, describe, expect, it } from "vitest";
import { createMemoryContinuityAuthority } from "@plingjs/agent";
import type { Llm } from "@plingjs/core";
import { createTodoApp, type TodoApp } from "../src/TodoApp";

let apps: TodoApp[] = [];

function mount(): HTMLDivElement {
  const host = document.createElement("div");
  document.body.append(host);
  return host;
}

function dockButton(app: TodoApp, text: string): HTMLButtonElement {
  const found = Array.from(app.dock.element.querySelectorAll<HTMLButtonElement>("button")).find(
    (item) => item.textContent?.trim() === text,
  );
  if (!found) throw new Error(`浮窗里找不到按钮：${text}`);
  return found;
}

async function waitFor(read: () => boolean, timeoutMs = 2_000): Promise<void> {
  const startedAt = Date.now();
  while (!read()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error("等待超时");
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function hangingLlm(): { llm: Llm; release(): void } {
  let release: () => void = () => {};
  return {
    llm: async (_messages, _tools, options) => {
      await new Promise<void>((resolve, reject) => {
        const signal = options?.signal;
        if (signal?.aborted) {
          reject(new DOMException("aborted", "AbortError"));
          return;
        }
        signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), {
          once: true,
        });
        release = resolve;
      });
      return { content: "A 完成" };
    },
    release: () => release(),
  };
}

afterEach(() => {
  for (const app of apps) app.destroy();
  apps = [];
  document.body.innerHTML = "";
});

describe("case 067 · 跨标签页任务驻留", () => {
  it("B 从任务列表只读跟随 → 手动接管 → A 失权停止 → B 继续并写回检查点", async () => {
    const authority = createMemoryContinuityAuthority();
    const slow = hangingLlm();
    const agent = (llm: Llm) => ({
      config: { baseUrl: "/llm/v1", model: "test-model", limits: { maxTurns: 100 } },
      gate: () => false,
      llm,
      continuity: { scope: "browser" as const, authority, leaseTtlMs: 30_000, takeover: "manual" as const },
    });

    const a = createTodoApp(mount(), { presence: false, onWarn: () => {}, agent: agent(slow.llm) });
    const b = createTodoApp(mount(), {
      presence: false,
      onWarn: () => {},
      agent: agent(async () => ({ content: "B 已继续完成" })),
    });
    apps.push(a, b);
    a.dock.open();

    const pendingA = a.dock.runtime.session.send("把「预约牙医」标记完成");
    await waitFor(() => Boolean(a.dock.runtime.continuity.sessionId));
    const taskId = a.dock.runtime.continuity.sessionId!;

    b.dock.open();
    dockButton(b, "任务").click();
    await waitFor(() =>
      Array.from(b.dock.element.querySelectorAll(".pling-dock__task")).some((item) =>
        item.textContent?.includes("把「预约牙医」标记完成"),
      ),
    );

    const taskRow = Array.from(b.dock.element.querySelectorAll<HTMLElement>(".pling-dock__task")).find(
      (item) => item.textContent?.includes("把「预约牙医」标记完成"),
    );
    expect(taskRow).toBeTruthy();
    expect(taskRow!.textContent).toContain("另一个页面 / 设备执行中");

    dockButton(b, "跟随").click();
    await waitFor(() => b.dock.runtime.continuity.role === "follower");
    expect(b.dock.element.querySelector(".pling-dock__role")?.textContent).toContain("只读跟随");
    // 跨标签页由「任务」区承载，不要再出现 MPA 式的「继续上次任务」卡片。
    expect(b.dock.element.querySelector(".pling-chat__resume")).toBeNull();

    dockButton(b, "接管").click();
    await waitFor(() => b.dock.runtime.continuity.role === "owner");
    await waitFor(() => a.dock.runtime.continuity.leaseLost);
    expect(a.dock.runtime.session.events().some(
      (event) => event.type === "notice" && event.text.includes("失去任务执行权"),
    )).toBe(true);
    expect(a.dock.element.querySelector(".pling-dock__role")?.textContent).toContain("失去执行权");
    await expect(pendingA).resolves.toBe("(Cancelled)");
    slow.release();

    const before = (await authority.read(taskId))!.revision;
    await b.dock.runtime.session.send("继续");
    await b.dock.runtime.continuity.flush();
    const after = await authority.read(taskId);
    expect(after!.revision).toBeGreaterThan(before);
    expect(after!.messages.some((message) => message.content.includes("B 已继续完成"))).toBe(true);
    // 任务收口后租约被释放，检查点仍在，任何标签页都可以「只读跟随」。
    expect(after!.ownerId).toBeUndefined();
    expect(after!.status).toBe("done");
  });
});
