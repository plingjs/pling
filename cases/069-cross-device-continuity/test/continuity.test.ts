import { afterEach, describe, expect, it } from "vitest";
import { createMemoryContinuityAuthority } from "@plingjs/agent";
import type { Llm } from "@plingjs/core";
import {
  createContinuityHandler,
  createHttpContinuityAuthority,
  type ContinuityEventSource,
  type ContinuityEventSourceFactory,
} from "@plingjs/continuity-http";
import { createMemoryContinuityBackend } from "@plingjs/continuity-http/testing";
import { createTodoApp, type TodoApp } from "../src/TodoApp";

const REMOTE_BASE = "http://pling.test/pling/continuity";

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

function remoteHandler() {
  const backend = createMemoryContinuityBackend();
  const handler = createContinuityHandler({
    backend,
    basePath: "/pling/continuity",
    heartbeatMs: 0,
    identity: {
      resolve({ request }) {
        return request.headers.get("x-test-user") ? { userId: "demo" } : null;
      },
    },
  });
  const request: typeof fetch = async (input, init = {}) => {
    const headers = new Headers(init.headers);
    headers.set("x-test-user", "demo");
    const url = input instanceof Request ? input.url : String(input);
    return handler.handle(new Request(url, { ...init, headers }));
  };
  return { backend, handler, request };
}

/** 用真实 handler 的 SSE 流驱动客户端，验证“服务端广播 → 本页停止”。 */
function streamingEventSource(request: typeof fetch): ContinuityEventSourceFactory {
  return (url) => {
    const listeners = new Set<(event: MessageEvent<string>) => void>();
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    let closed = false;
    void (async () => {
      try {
        // jsdom 的 AbortSignal 与 Node Request 不一定属于同一个 realm。
        // 直接取消真实 SSE reader，既避免跨 realm 信号，也保留服务端清理行为。
        const response = await request(url);
        if (!response.ok || !response.body) throw new Error(`SSE 请求失败：${response.status}`);
        reader = response.body.getReader();
        if (closed) {
          await reader.cancel();
          return;
        }
        const decoder = new TextDecoder();
        let buffer = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let boundary = buffer.indexOf("\n\n");
          while (boundary >= 0) {
            const frame = buffer.slice(0, boundary);
            buffer = buffer.slice(boundary + 2);
            let event = "message";
            let data = "";
            for (const line of frame.split("\n")) {
              if (line.startsWith("event:")) event = line.slice(6).trim();
              if (line.startsWith("data:")) data += line.slice(5).trim();
            }
            if (event === "continuity" && data) {
              for (const listener of listeners) listener({ data } as MessageEvent<string>);
            }
            boundary = buffer.indexOf("\n\n");
          }
        }
      } catch (error) {
        if (!closed) throw error;
      }
    })();
    return {
      addEventListener(type, listener) {
        if (type === "continuity") listeners.add(listener);
      },
      close() {
        closed = true;
        listeners.clear();
        void reader?.cancel().catch(() => undefined);
      },
    } satisfies ContinuityEventSource;
  };
}

afterEach(() => {
  for (const app of apps) app.destroy();
  apps = [];
  document.body.innerHTML = "";
});

describe("case 069 · 跨设备任务连续性", () => {
  it.each([false, true])("SSE 关闭会清理服务端订阅（提前关闭：%s）", async (closeEarly) => {
    const { backend, request } = remoteHandler();
    let receivedResponse = false;
    const source = streamingEventSource(async (input, init) => {
      const response = await request(input, init);
      receivedResponse = true;
      return response;
    })(`${REMOTE_BASE}/events`, { withCredentials: true });
    if (!closeEarly) await waitFor(() => backend.stats("demo").listeners === 1);
    source.close();
    await waitFor(() => receivedResponse && backend.stats("demo").listeners === 0);
  });

  it("B 只读跟随 A 后直接输入新目标：生成独立任务，A 的 owner 与租约不变", async () => {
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
      agent: agent(async () => ({ content: "B 的分叉完成了" })),
    });
    apps.push(a, b);
    a.dock.open();

    const pendingA = a.dock.runtime.session.send("把「预约牙医」标记完成");
    await waitFor(() => Boolean(a.dock.runtime.continuity.sessionId));
    const sourceId = a.dock.runtime.continuity.sessionId!;
    const sourceBefore = await authority.read(sourceId);

    b.dock.open();
    dockButton(b, "任务").click();
    await waitFor(() =>
      Array.from(b.dock.element.querySelectorAll(".pling-dock__task")).some((item) =>
        item.textContent?.includes("把「预约牙医」标记完成"),
      ),
    );
    dockButton(b, "跟随").click();
    await waitFor(() => b.dock.runtime.continuity.role === "follower");
    expect(b.dock.element.querySelector(".pling-dock__role")?.textContent).toContain("会分叉");

    const form = b.dock.element.querySelector<HTMLFormElement>(".pling-chat__composer")!;
    const input = form.querySelector<HTMLInputElement | HTMLTextAreaElement>("textarea, input")!;
    expect(input.disabled).toBe(false);
    expect(input.placeholder).toContain("分叉");
    input.value = "只处理今天到期的待办";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));

    await waitFor(() => b.dock.runtime.continuity.sessionId !== sourceId);
    const forkedId = b.dock.runtime.continuity.sessionId!;
    expect(b.dock.runtime.continuity.role).toBe("owner");
    expect(b.dock.runtime.session.events().some(
      (event) => event.type === "notice" && event.text.includes("分叉"),
    )).toBe(true);
    await waitFor(() =>
      b.dock.runtime.session.events().some((event) => event.type === "final"),
    );
    await b.dock.runtime.continuity.flush();

    const sourceAfter = await authority.read(sourceId);
    expect(sourceAfter!.revision).toBe(sourceBefore!.revision);
    expect(sourceAfter!.ownerId).toBe(sourceBefore!.ownerId);
    expect(sourceAfter!.leaseId).toBe(sourceBefore!.leaseId);
    expect(sourceAfter!.goal).toBe("把「预约牙医」标记完成");
    expect(sourceAfter!.status).toBe("active");

    const forked = await authority.read(forkedId);
    expect(forked).toMatchObject({ goal: "只处理今天到期的待办", status: "done" });
    expect(forked!.ownerId).toBeUndefined();
    expect(forked!.messages.some((message) => message.content.includes("B 的分叉完成了"))).toBe(true);
    expect((await authority.list()).length).toBe(2);

    slow.release();
    await expect(pendingA).resolves.toBe("A 完成");
    expect((await authority.list()).length).toBe(2);
  });

  it("任务列表的「分叉」按钮也会复制源检查点，并切回对话", async () => {
    const authority = createMemoryContinuityAuthority();
    const a = createTodoApp(mount(), {
      presence: false,
      onWarn: () => {},
      agent: {
        config: { baseUrl: "/llm/v1", model: "test-model" },
        gate: () => false,
        llm: async () => ({ content: "源任务完成" }),
        continuity: { scope: "browser", authority, leaseTtlMs: 30_000 },
      },
    });
    const b = createTodoApp(mount(), {
      presence: false,
      onWarn: () => {},
      agent: {
        config: { baseUrl: "/llm/v1", model: "test-model" },
        gate: () => false,
        llm: async () => ({ content: "不会执行" }),
        continuity: { scope: "browser", authority, leaseTtlMs: 30_000 },
      },
    });
    apps.push(a, b);
    a.dock.open();
    await a.dock.runtime.session.send("整理本周会议纪要");
    await a.dock.runtime.continuity.flush();
    const sourceId = a.dock.runtime.continuity.sessionId!;

    b.dock.open();
    dockButton(b, "任务").click();
    await waitFor(() =>
      Array.from(b.dock.element.querySelectorAll(".pling-dock__task")).some((item) =>
        item.textContent?.includes("整理本周会议纪要"),
      ),
    );
    dockButton(b, "分叉").click();
    await waitFor(() => Boolean(b.dock.runtime.continuity.sessionId));
    expect(b.dock.runtime.continuity.sessionId).not.toBe(sourceId);
    expect(b.dock.runtime.continuity.role).toBe("owner");
    expect(b.dock.element.querySelector<HTMLInputElement | HTMLTextAreaElement>(".pling-chat__composer textarea, .pling-chat__composer input")?.disabled).toBe(false);
    const forkedId = b.dock.runtime.continuity.sessionId!;
    expect(await authority.read(forkedId)).toMatchObject({ goal: "整理本周会议纪要", status: "active" });
    expect((await authority.read(sourceId))!.status).toBe("done");
  });

  it("远程 authority：B 接管后 A 通过 SSE 立即失权并停止", async () => {
    const { request } = remoteHandler();
    const slow = hangingLlm();
    const remoteAgent = (llm: Llm) => ({
      config: { baseUrl: "/llm/v1", model: "test-model", limits: { maxTurns: 100 } },
      gate: () => false,
      llm,
      continuity: {
        scope: "remote" as const,
        authority: createHttpContinuityAuthority({
          baseUrl: REMOTE_BASE,
          fetch: request,
          createEventSource: streamingEventSource(request),
        }),
        leaseTtlMs: 30_000,
        takeover: "manual" as const,
      },
    });

    const a = createTodoApp(mount(), { presence: false, onWarn: () => {}, agent: remoteAgent(slow.llm) });
    const b = createTodoApp(mount(), {
      presence: false,
      onWarn: () => {},
      agent: remoteAgent(async () => ({ content: "不应执行" })),
    });
    apps.push(a, b);
    a.dock.open();
    const pendingA = a.dock.runtime.session.send("整理跨设备任务");
    await waitFor(() => Boolean(a.dock.runtime.continuity.sessionId));

    b.dock.open();
    dockButton(b, "任务").click();
    await waitFor(() =>
      Array.from(b.dock.element.querySelectorAll(".pling-dock__task")).some((item) =>
        item.textContent?.includes("整理跨设备任务"),
      ),
    );
    dockButton(b, "接管").click();
    await waitFor(() => b.dock.runtime.continuity.role === "owner");
    expect(b.dock.runtime.continuity.sessionId).toBe(a.dock.runtime.continuity.sessionId);

    await waitFor(() => a.dock.runtime.continuity.leaseLost);
    expect(a.dock.runtime.session.events().some(
      (event) => event.type === "notice" && event.text.includes("失去任务执行权"),
    )).toBe(true);
    await expect(pendingA).resolves.toContain("(Cancelled)");
    expect(a.dock.runtime.session.status()).not.toBe("running");
  });
});
