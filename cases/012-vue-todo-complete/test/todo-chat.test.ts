import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import type { Llm, LlmMessage } from "@plingjs/core";
import type { SessionEvent } from "@plingjs/agent";
import TodoChat from "../src/components/TodoChat.vue";
import { createChat, type Chat } from "../src/agent/chat";
import { DEFAULT_LIMITS, type AgentConfig, type AgentLimits } from "../agent.config";

const fakeConfig = (overrides: Partial<AgentConfig> = {}): AgentConfig => ({
  baseUrl: "https://api.example.com/v1",
  model: "fake-model",
  apiKey: "sk-test",
  temperature: 0.3,
  maxTokens: 512,
  systemPrompt: "你是测试助手。",
  stream: true,
  limits: { ...DEFAULT_LIMITS },
  ...overrides,
});

const fakeLimits = (overrides: Partial<AgentLimits> = {}): AgentLimits => ({ ...DEFAULT_LIMITS, ...overrides });

/** 假模型：不联网。记下每次收到的完整消息，方便断言「历史有没有带过去」。 */
function scriptedLlm(replies: string[]): { llm: Llm; calls: LlmMessage[][] } {
  const calls: LlmMessage[][] = [];
  let index = 0;
  const llm: Llm = async (messages) => {
    calls.push([...messages]);
    const content = replies[Math.min(index, replies.length - 1)] ?? "";
    index += 1;
    return { content };
  };
  return { llm, calls };
}

function mountChat(options: { replies?: string[]; config?: AgentConfig; llm?: Llm } = {}) {
  const scripted = options.llm ? null : scriptedLlm(options.replies ?? ["我收到啦。"]);
  const llm = options.llm ?? scripted!.llm;
  const config = options.config ?? fakeConfig();

  // 组件建会话时会走这个工厂：顺手把 chat 本体留一份，测试可以直接问它框架层的实际取值
  let created: Chat | null = null;
  const wrapper = mount(TodoChat, {
    props: {
      createSession: (onEvent: (event: SessionEvent) => void): Chat => {
        created = createChat({ config, llm, onEvent });
        return created;
      },
    },
  });
  return { wrapper, calls: scripted?.calls ?? [], chat: (): Chat => created! };
}

const show = async (wrapper: VueWrapper): Promise<void> => {
  if (!wrapper.find(".chat-entry__panel").exists()) await wrapper.find(".chat-entry__launcher").trigger("click");
};

const send = async (wrapper: VueWrapper, text: string): Promise<void> => {
  await show(wrapper);
  await wrapper.find(".chat-entry__input").setValue(text);
  await wrapper.find("form.chat-entry__composer").trigger("submit");
  await flushPromises();
};

const bubbles = (wrapper: VueWrapper): string[] =>
  wrapper.findAll(".line:not(.line--empty)").map((line) => line.text());

describe("聊天入口：先是一个入口，点开才是面板", () => {
  it("默认收起，入口按钮一直在", () => {
    const { wrapper } = mountChat();
    expect(wrapper.find(".chat-entry__launcher").exists()).toBe(true);
    expect(wrapper.find(".chat-entry__panel").exists()).toBe(false);
  });

  it("点一次展开、再点收起", async () => {
    const { wrapper } = mountChat();
    await wrapper.find(".chat-entry__launcher").trigger("click");
    expect(wrapper.find(".chat-entry__panel").exists()).toBe(true);
    await wrapper.find(".chat-entry__launcher").trigger("click");
    expect(wrapper.find(".chat-entry__panel").exists()).toBe(false);
  });

  it("面板上标着这次连的是哪个模型", async () => {
    const { wrapper } = mountChat();
    await show(wrapper);
    expect(wrapper.find(".chat-entry__model").text()).toBe("fake-model");
  });
});

describe("聊天本身：一问一答，历史会累积", () => {
  it("发一句话，用户气泡和回复都在", async () => {
    const { wrapper, calls } = mountChat({ replies: ["今天的待办有三条没做完。"] });
    await send(wrapper, "我有哪几件没做完？");

    expect(bubbles(wrapper)).toEqual(["我有哪几件没做完？", "今天的待办有三条没做完。"]);
    expect(calls).toHaveLength(1);
  });

  it("多轮：第二轮把第一轮的历史带给了模型（所以能追问）", async () => {
    const { wrapper, calls } = mountChat({ replies: ["第一答", "第二答"] });
    await send(wrapper, "第一条");
    await send(wrapper, "那第二条呢");

    expect(bubbles(wrapper)).toEqual(["第一条", "第一答", "那第二条呢", "第二答"]);
    expect(calls[1]!.filter((message) => message.role !== "system").map((message) => message.content)).toEqual([
      "第一条",
      "第一答",
      "那第二条呢",
    ]);
  });

  it("聊完能看到这轮花了多少（telemetry 是框架里的，不是面板拼的）", async () => {
    const { wrapper } = mountChat();
    await send(wrapper, "你好");
    expect(wrapper.find(".chat-entry__usage").text()).toContain("1 次调用");
  });

  it("清空：会话历史一起清掉，下一轮从零开始", async () => {
    const { wrapper, calls } = mountChat({ replies: ["嗯"] });
    await send(wrapper, "第一次");
    await wrapper.find(".chat-entry__ghost").trigger("click");

    expect(bubbles(wrapper)).toEqual([]);
    await send(wrapper, "第二次");
    expect(calls[1]!.map((message) => message.content)).not.toContain("第一次");
  });
});

describe("流式与停止：面板只是把事件流画出来", () => {
  it("流式：增量并进同一个气泡，收口用权威文本（不重复）", async () => {
    const streaming: Llm = async (_messages, _tools, options) => {
      for (const chunk of ["我", "这", "边看不到你的待办数据。"]) options?.onDelta?.(chunk);
      return { content: "我这边看不到你的待办数据。" };
    };
    const { wrapper } = mountChat({ llm: streaming });

    await send(wrapper, "我有什么没做完？");

    expect(bubbles(wrapper)).toEqual(["我有什么没做完？", "我这边看不到你的待办数据。"]);
  });

  it("生成中那一行带 streaming 标记（面板据此画光标）", async () => {
    let release: (() => void) | null = null;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const streaming: Llm = async (_messages, _tools, options) => {
      options?.onDelta?.("正在想");
      await gate;
      return { content: "正在想完了" };
    };
    const { wrapper } = mountChat({ llm: streaming });

    await send(wrapper, "在吗");

    // 还没收口：气泡是 streaming 状态
    expect(wrapper.find(".line--streaming").exists()).toBe(true);
    release!();
    await flushPromises();
    expect(wrapper.find(".line--streaming").exists()).toBe(false);
    expect(bubbles(wrapper)).toEqual(["在吗", "正在想完了"]);
  });

  it("点「停止」真的打断在飞的请求，给出「已取消」而不是红色错误", async () => {
    let aborted = false;
    const hanging: Llm = (_messages, _tools, options) =>
      new Promise((_resolve, reject) => {
        options?.signal?.addEventListener("abort", () => {
          aborted = true;
          reject(new DOMException("Aborted", "AbortError"));
        });
      });
    const { wrapper } = mountChat({ llm: hanging });

    await show(wrapper);
    await wrapper.find(".chat-entry__input").setValue("在吗");
    await wrapper.find("form.chat-entry__composer").trigger("submit");
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(wrapper.find(".chat-entry__stop").exists()).toBe(true);
    await wrapper.find(".chat-entry__stop").trigger("click");
    await flushPromises();

    expect(aborted).toBe(true);
    expect(bubbles(wrapper)).toEqual(["在吗", "已取消"]);
    expect(wrapper.find(".chat-entry__stop").exists()).toBe(false);
  });

  it("流式默认开着，但配置里能关掉（网关不支持 SSE 时）", () => {
    const { chat } = mountChat({ config: fakeConfig({ stream: false }) });
    expect(chat().readiness.ready).toBe(true);
  });
});

describe("限额：配置里的数字真的交到框架手里", () => {
  it("上下文预算进的是 History（不是面板自己记的）", () => {
    const { chat } = mountChat({ config: fakeConfig({ limits: fakeLimits({ contextTokens: 2048 }) }) });
    // 直接问会话本体：循环里那个 History 的预算就是配置里的这个数
    expect(chat().session.loop.history.budget).toBe(2048);
  });

  it("maxTurns 进的是循环：填 1 就真的只走一轮", async () => {
    // 模型一直空回复 —— 默认会在「最多 10 轮」里被 nudge 两次后放弃；
    // 限制成 1 轮时，第一轮之后直接到顶，回答变成框架的英文最大轮数提示。
    const calls: LlmMessage[][] = [];
    const empty: Llm = async (messages) => {
      calls.push([...messages]);
      return { content: "" };
    };
    const { wrapper } = mountChat({ config: fakeConfig({ limits: fakeLimits({ maxTurns: 1 }) }), llm: empty });

    await send(wrapper, "在吗");

    expect(calls).toHaveLength(1);
    expect(bubbles(wrapper).at(-1)).toContain("Maximum turns reached");
  });

  it("面板上能看到当前上下文填了多少、以及压缩水位", async () => {
    const { wrapper } = mountChat({
      config: fakeConfig({ limits: fakeLimits({ contextTokens: 4096, reserveForOutput: 512, compactRatio: 0.5 }) }),
    });
    await send(wrapper, "你好");

    const usage = wrapper.find(".chat-entry__usage").text();
    expect(usage).toContain("上下文");
    expect(usage).toContain("/ 4096");
    expect(usage).toContain("1792 起压缩");
  });

  it("模型徽标上挂着整份限额（鼠标悬停能看到）", async () => {
    const { wrapper } = mountChat();
    await show(wrapper);
    const title = wrapper.find(".chat-entry__model").attributes("title")!;
    expect(title).toContain("fake-model");
    expect(title).toContain("上下文 8192");
    expect(title).toContain("约 5734 起压缩");
    expect(title).toContain("每次最多 10 轮");
  });
});

describe("没配置模型时：给提示，不发请求", () => {
  it("开着面板就能看到「缺什么、怎么补」", async () => {
    const { wrapper } = mountChat({ config: fakeConfig({ apiKey: "" }) });
    await show(wrapper);
    expect(wrapper.find(".chat-entry__warn").text()).toContain("VITE_AGENT_API_KEY");
  });

  it("硬发一条也只会得到提示，不会真的打模型", async () => {
    const llm = vi.fn(async () => ({ content: "不该被调用" }));
    const { wrapper } = mountChat({ config: fakeConfig({ apiKey: "" }), llm });

    await send(wrapper, "帮我加一条待办");

    expect(llm).not.toHaveBeenCalled();
    const [, diagnostic] = bubbles(wrapper);
    expect(diagnostic).toMatch(/^NOT_CONFIGURED[:：]/);
    expect(diagnostic).toContain("https://api.example.com/v1");
    expect(diagnostic).toContain("VITE_AGENT_API_KEY");
    expect(diagnostic).toContain("cases/012-vue-todo-complete/");
  });
});
