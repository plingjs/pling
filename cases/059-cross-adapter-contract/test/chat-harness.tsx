import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { mount, type VueWrapper } from "@vue/test-utils";
import { defineComponent, nextTick } from "vue";
import type { Llm, LlmCallOptions, LlmMessage, LlmResult, LlmToolSchema } from "@plingjs/core";
import type { SessionEvent } from "@plingjs/agent";
import {
  AgentDock,
  PlingProvider,
  createPling as createReactPling,
  usePlingTool,
} from "@plingjs/react";
import {
  AgentDock as VueAgentDock,
  createPling as createVuePling,
} from "@plingjs/vue";
import { createPling as createVanillaPling } from "@plingjs/vanilla";

export interface ControlledCall {
  readonly options?: LlmCallOptions;
  readonly resolve: (result: LlmResult) => void;
  readonly reject: (error: unknown) => void;
}

export interface ControlledLlm {
  readonly llm: Llm;
  readonly calls: ControlledCall[];
  emit(index: number, text: string): void;
  finish(index: number, result: LlmResult): void;
}

export function createControlledLlm(): ControlledLlm {
  const calls: ControlledCall[] = [];

  const llm: Llm = (_messages: LlmMessage[], _tools: LlmToolSchema[], options?: LlmCallOptions) =>
    new Promise<LlmResult>((resolve, reject) => {
      let settled = false;
      let onAbort = (): void => {};
      const finish = (result: LlmResult): void => {
        if (settled) return;
        settled = true;
        options?.signal?.removeEventListener("abort", onAbort);
        resolve(result);
      };
      const fail = (error: unknown): void => {
        if (settled) return;
        settled = true;
        options?.signal?.removeEventListener("abort", onAbort);
        reject(error);
      };

      onAbort = () => fail(new DOMException("The operation was aborted.", "AbortError"));
      calls.push({ options, resolve: finish, reject: fail });
      if (options?.signal?.aborted) onAbort();
      else options?.signal?.addEventListener("abort", onAbort, { once: true });
    });

  return {
    llm,
    calls,
    emit(index, text) {
      calls[index]?.options?.onDelta?.(text);
    },
    finish(index, result) {
      calls[index]?.resolve(result);
    },
  };
}

export interface ChatHarness {
  readonly name: "react" | "vue" | "vanilla";
  readonly host: HTMLElement;
  readonly llm: ControlledLlm;
  readonly events: SessionEvent[];
  readonly count: () => number;
  send(text: string): Promise<void>;
  emit(index: number, text: string): Promise<void>;
  finish(index: number, result: LlmResult): Promise<void>;
  stop(): Promise<void>;
  transcriptText(): string;
  assistantTexts(): string[];
  running(): boolean;
  destroy(): Promise<void>;
}

const config = { baseUrl: "/llm/v1", model: "test-model" } as const;
const gate = (): boolean => false;

function ReactSave({ counter }: { counter: { value: number } }) {
  const ref = usePlingTool<HTMLButtonElement>({ id: "save", desc: "保存当前待办", kind: "write" });
  return <button ref={ref} onClick={() => { counter.value += 1; }}>保存</button>;
}

async function mountReactChat(): Promise<ChatHarness> {
  const host = document.createElement("div");
  document.body.append(host);
  const pling = createReactPling({ presence: false, onWarn: () => {} });
  const root: Root = createRoot(host);
  const llm = createControlledLlm();
  const events: SessionEvent[] = [];
  const counter = { value: 0 };

  const run = async <T,>(fn: () => T | Promise<T>): Promise<T> => {
    let value!: T;
    await act(async () => {
      value = await fn();
    });
    return value;
  };

  await run(() => {
    root.render(
      createElement(
        PlingProvider,
        { pling },
        createElement(ReactSave, { counter }),
        createElement(AgentDock, {
          defaultOpen: true,
          llm: llm.llm,
          gate,
          config,
          onSessionEvent: (event: SessionEvent) => events.push(event),
        }),
      ),
    );
  });

  return makeChatHarness({
    name: "react",
    host,
    llm,
    events,
    count: () => counter.value,
    run,
    async destroy() {
      await run(() => root.unmount());
      pling.destroy();
      host.remove();
    },
  });
}

function mountVueChat(): ChatHarness {
  const host = document.createElement("div");
  document.body.append(host);
  const pling = createVuePling({ presence: false, onWarn: () => {} });
  const llm = createControlledLlm();
  const events: SessionEvent[] = [];
  const counter = { value: 0 };

  const View = defineComponent({
    components: { AgentDock: VueAgentDock },
    setup() {
      return {
        llm: llm.llm,
        gate,
        config,
        events,
        save: () => { counter.value += 1; },
        tool: { id: "save", desc: "保存当前待办", kind: "write" as const },
      };
    },
    template: `
      <div>
        <button v-tool="tool" @click="save">保存</button>
        <AgentDock
          default-open
          :llm="llm"
          :gate="gate"
          :config="config"
          @event="events.push($event)"
        />
      </div>
    `,
  });

  const wrapper: VueWrapper = mount(View, {
    attachTo: host,
    global: { plugins: [pling.plugin] },
  });
  const run = async <T,>(fn: () => T | Promise<T>): Promise<T> => {
    const value = await fn();
    await nextTick();
    await Promise.resolve();
    return value;
  };

  return makeChatHarness({
    name: "vue",
    host,
    llm,
    events,
    count: () => counter.value,
    run,
    async destroy() {
      wrapper.unmount();
      pling.destroy();
      host.remove();
    },
  });
}

function mountVanillaChat(): ChatHarness {
  const host = document.createElement("div");
  document.body.append(host);
  const pling = createVanillaPling({ presence: false, onWarn: () => {} });
  const llm = createControlledLlm();
  const events: SessionEvent[] = [];
  const counter = { value: 0 };
  const save = document.createElement("button");
  save.textContent = "保存";
  save.addEventListener("click", () => { counter.value += 1; });
  host.append(save);
  pling.tool(save, { id: "save", desc: "保存当前待办", kind: "write" });
  const dock = pling.dock({
    defaultOpen: true,
    llm: llm.llm,
    gate,
    config,
    onSessionEvent: (event) => events.push(event),
  });
  // dock 默认挂到 body；测试把它收回自己的 host，查询与清理都不会串到别的适配器。
  host.append(dock.element);
  const run = async <T,>(fn: () => T | Promise<T>): Promise<T> => {
    const value = await fn();
    await Promise.resolve();
    return value;
  };

  return makeChatHarness({
    name: "vanilla",
    host,
    llm,
    events,
    count: () => counter.value,
    run,
    async destroy() {
      dock.destroy();
      pling.destroy();
      host.remove();
    },
  });
}

function makeChatHarness(options: {
  name: ChatHarness["name"];
  host: HTMLElement;
  llm: ControlledLlm;
  events: SessionEvent[];
  count: () => number;
  run<T>(fn: () => T | Promise<T>): Promise<T>;
  destroy(): Promise<void>;
}): ChatHarness {
  const input = (): HTMLInputElement | HTMLTextAreaElement => {
    const element = options.host.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      "form textarea, form input",
    );
    if (!element) throw new Error(`${options.name}: 聊天输入框不存在`);
    return element;
  };
  const form = (): HTMLFormElement => {
    const element = options.host.querySelector<HTMLFormElement>("form");
    if (!element) throw new Error(`${options.name}: 聊天表单不存在`);
    return element;
  };
  const transcript = (): HTMLElement => {
    const element = options.host.querySelector<HTMLElement>(".pling-chat__transcript, .transcript");
    if (!element) throw new Error(`${options.name}: transcript 不存在`);
    return element;
  };
  const stopButton = (): HTMLButtonElement | null => {
    const element = options.host.querySelector<HTMLButtonElement>(".pling-chat__stop, .stop");
    return element && !element.hidden ? element : null;
  };

  let destroyed = false;
  return {
    name: options.name,
    host: options.host,
    llm: options.llm,
    events: options.events,
    count: options.count,
    async send(text) {
      await options.run(() => {
        const field = input();
        const prototype = field instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(prototype, "value")!.set!;
        setter.call(field, text);
        field.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await options.run(() => {
        form().dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      });
    },
    emit(index, text) {
      return options.run(() => options.llm.emit(index, text));
    },
    finish(index, result) {
      return options.run(() => options.llm.finish(index, result));
    },
    stop() {
      return options.run(() => stopButton()?.click());
    },
    transcriptText: () => transcript().textContent ?? "",
    assistantTexts: () => [...options.host.querySelectorAll<HTMLElement>(
      ".pling-chat__line.is-assistant, .line.assistant",
    )].map((element) => element.textContent ?? ""),
    running: () => stopButton() !== null,
    async destroy() {
      if (destroyed) return;
      destroyed = true;
      await options.destroy();
    },
  };
}

export async function mountChat(name: ChatHarness["name"]): Promise<ChatHarness> {
  if (name === "react") return mountReactChat();
  if (name === "vue") return mountVueChat();
  return mountVanillaChat();
}

export async function waitFor(read: () => boolean, timeoutMs = 3_000): Promise<void> {
  const startedAt = Date.now();
  while (!read()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error("等待超时");
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}
