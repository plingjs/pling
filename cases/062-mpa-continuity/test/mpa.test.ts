import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  CONTINUITY_VERSION,
  createMemoryContinuityStore,
  createReplayLlm,
  type ContinuitySnapshot,
} from "@plingjs/agent";
import type { Llm, LlmMessage } from "@plingjs/core";
import { createDetailPage, type DetailPage } from "../src/DetailPage";
import { createListPage, type ListPage } from "../src/ListPage";

let host: HTMLDivElement;
let page: ListPage | DetailPage | null = null;

function mount(): void {
  host = document.createElement("div");
  document.body.append(host);
}

function unmount(): void {
  page?.destroy();
  page = null;
  host.remove();
  document.body.innerHTML = "";
  sessionStorage.clear();
}

async function waitFor(read: () => boolean, timeoutMs = 2_000): Promise<void> {
  const startedAt = Date.now();
  while (!read()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error("等待超时");
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function clickByText(text: string): void {
  const button = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(
    (item) => item.textContent?.trim() === text,
  );
  if (!button) throw new Error(`找不到按钮：${text}`);
  button.click();
}

const SNAPSHOT: ContinuitySnapshot = {
  version: CONTINUITY_VERSION,
  updatedAt: 1_000,
  status: "active",
  goal: "打开 ACME 的详情页，把回访备注写成「客户确认周五回电」并保存",
  page: { path: "/demo/index.html", title: "客户回访" },
  summary: "",
  messages: [
    {
      role: "user",
      content: "打开 ACME 的详情页，把回访备注写成「客户确认周五回电」并保存",
    },
    { role: "assistant", content: "好的，我先打开 ACME 的详情页。" },
  ],
  events: [
    { type: "user", text: "打开 ACME 的详情页，把回访备注写成「客户确认周五回电」并保存" },
    { type: "assistant", text: "好的，我先打开 ACME 的详情页。" },
  ],
};

beforeEach(() => {
  sessionStorage.clear();
  mount();
});

afterEach(unmount);

describe("case 062 · MPA 会话连续性", () => {
  it("列表页的查看详情是真实 href：整页导航而不是路由内跳转", async () => {
    const navigations: string[] = [];
    page = createListPage(host, {
      navigate: (href) => navigations.push(href),
      presence: false,
      dock: false,
    });

    await expect(page.executor.execute("open@c1", "{}")).resolves.toMatchObject({
      result: { ok: true },
    });
    await expect(page.executor.execute("open@c2", "{}")).resolves.toMatchObject({
      result: { ok: true },
    });

    expect(navigations).toEqual(["./detail.html?id=c1", "./detail.html?id=c2"]);
  });

  it("详情页的动作走真实 DOM：填写、保存、归档都会落到业务对象", async () => {
    page = createDetailPage(host, { id: "c1", presence: false, dock: false });

    await expect(
      page.executor.execute("detail_note", JSON.stringify({ text: "客户确认周五回电" })),
    ).resolves.toMatchObject({ result: { ok: true } });
    expect(host.querySelector<HTMLTextAreaElement>("[data-note]")?.value).toBe("客户确认周五回电");

    await page.executor.execute("detail_save", "{}");
    expect(page.customer.note).toBe("客户确认周五回电");
    expect(page.customer.status).toBe("已回访");
    expect(host.querySelector("[data-status]")?.textContent).toBe("已回访");

    await page.executor.execute("detail_archive", "{}");
    expect(page.customer.status).toBe("已归档");
    expect(host.querySelector("[data-status]")?.textContent).toBe("已归档");
  });

  it("同一标签页跳到新 document 后，浮窗提示继续任务，并保留原目标与对话", async () => {
    const store = createMemoryContinuityStore(SNAPSHOT);
    page = createDetailPage(host, {
      id: "c1",
      presence: false,
      agent: {
        continuity: { store, now: () => 2_000 },
        llm: async () => ({ content: "已在新页面继续" }),
        config: { limits: { maxTurns: 100 } },
      },
    });
    const dock = page.dock!;

    expect(dock.runtime.continuity.restored).toBe(true);
    expect(dock.runtime.continuity.checkpoint?.goal).toContain("ACME");

    dock.open();
    await waitFor(() => Boolean(document.querySelector(".pling-chat__resume")));
    const resume = document.querySelector(".pling-chat__resume")!;
    expect(resume.textContent).toContain("上次任务");
    expect(resume.textContent).toContain("不会自动执行任何动作");
    expect(document.querySelector(".pling-chat__transcript")?.textContent).toContain("我先打开 ACME");

    clickByText("继续上次任务");
    await waitFor(() => dock.runtime.session.status() === "idle" && document.querySelector(".pling-chat__resume") === null);
    await waitFor(() => document.querySelector(".pling-chat__transcript")?.textContent?.includes("已在新页面继续") === true);

    // 「继续」是一条受控用户消息，不覆盖原来的目标。
    expect(store.load()?.goal).toContain("打开 ACME 的详情页");
    const user = dock.runtime.session.events().filter((event) => event.type === "user");
    expect(user.at(-1)).toMatchObject({ text: expect.stringContaining("Continue the previous task") });
  });

  it("页面跳转截断的 tool call 在恢复后补成「结果未知」，下一轮请求仍然合法", async () => {
    const interrupted: ContinuitySnapshot = {
      ...SNAPSHOT,
      messages: [
        { role: "user", content: "打开 ACME 的详情页" },
        {
          role: "assistant",
          content: "",
          toolCalls: [{ id: "call_1", name: "open@c1", arguments: "{}" }],
        },
      ],
      events: [
        { type: "user", text: "打开 ACME 的详情页" },
        { type: "tool_call", id: "open@c1", tool: "open@c1", args: {} },
      ],
    };
    const store = createMemoryContinuityStore(interrupted);
    let seen: LlmMessage[] = [];
    const llm: Llm = async (messages) => {
      seen = messages;
      return { content: "先观察新页面，再继续。" };
    };

    page = createDetailPage(host, {
      id: "c1",
      presence: false,
      agent: { continuity: { store, now: () => 2_000 }, llm, config: { limits: { maxTurns: 100 } } },
    });
    const dock = page.dock!;

    expect(dock.runtime.continuity.checkpoint?.interrupted).toBe(true);
    await dock.runtime.session.send("继续");

    const tool = seen.find((message) => message.role === "tool");
    expect(tool?.toolCallId).toBe("call_1");
    expect(tool?.content).toContain("the result of this step is unknown");
  });

  it("自动续跑完成详情页操作后，自动返回任务开始页且只返回一次", async () => {
    const navigations: string[] = [];
    const store = createMemoryContinuityStore({ ...SNAPSHOT, startPage: SNAPSHOT.page });
    const llm = createReplayLlm([
      { calls: [{ tool: "detail_note", args: { text: "客户确认周五回电" } }] },
      { calls: [{ tool: "detail_save" }] },
      { content: "备注已保存，正在返回列表。" },
    ]);

    page = createDetailPage(host, {
      id: "c1",
      presence: false,
      dockNavigate: (href) => navigations.push(href),
      agent: {
        continuity: {
          store,
          now: () => 2_000,
          resume: "auto",
          returnOnDone: { delayMs: 0 },
        },
        llm,
        config: { limits: { maxTurns: 100 } },
      },
    });

    await waitFor(() => navigations.length === 1);
    expect(navigations[0]).toBe(new URL("/demo/index.html", location.href).href);
    expect(page.customer.note).toBe("客户确认周五回电");
    expect(page.customer.status).toBe("已回访");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(navigations).toHaveLength(1);
  });

  it("新标签页（新 store）不会继承别的标签页的任务", () => {
    const store = createMemoryContinuityStore();
    page = createDetailPage(host, {
      id: "c1",
      presence: false,
      agent: {
        continuity: { store },
        llm: async () => ({ content: "好" }),
        config: { limits: { maxTurns: 100 } },
      },
    });

    expect(page.dock?.runtime.continuity.restored).toBe(false);
    expect(document.querySelector(".pling-chat__resume")).toBeNull();
  });
});
