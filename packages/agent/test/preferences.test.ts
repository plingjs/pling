import { describe, expect, it } from "vitest";
import {
  detectLocalStorage,
  explicitMemoryRequest,
  readAgentPreferences,
  rememberExplicitRequest,
  renderAgentPreferencesContext,
  writeAgentPreferences,
  type AgentPreferences,
} from "../src/preferences";

function profile(): AgentPreferences {
  return {
    version: 1,
    memory: { enabled: true, content: "", autoCapture: true },
    skills: [],
  };
}

describe("browser-local assistant preferences", () => {
  it("migrates old skills as global and keeps memory capture opt-in with the memory switch", () => {
    const old = {
      version: 1,
      memory: { enabled: true, content: "Concise answers" },
      skills: [{ id: "refund", name: "Refund", instructions: "Check eligibility", enabled: true }],
    };
    const storage = {
      getItem: () => JSON.stringify(old),
      setItem: () => undefined,
      removeItem: () => undefined,
    } as unknown as Storage;
    const migrated = readAgentPreferences(storage);
    expect(migrated.memory.autoCapture).toBe(true);
    expect(migrated.skills[0]).toMatchObject({ always: true, keywords: [] });
  });

  it("recognizes explicit Chinese and English requests but ignores ordinary chat", () => {
    expect(explicitMemoryRequest("记住我叫小明。")).toEqual({ text: "我叫小明", unsafe: false });
    expect(explicitMemoryRequest("Please remember that I prefer concise answers.")).toEqual({
      text: "I prefer concise answers",
      unsafe: false,
    });
    expect(explicitMemoryRequest("我今天喜欢这家咖啡店")).toBeNull();
  });

  it("stores an explicit request only when memory and automatic capture are enabled", () => {
    const request = explicitMemoryRequest("记住我叫小明")!;
    const enabled = profile();
    const saved = rememberExplicitRequest(enabled, request);
    expect(saved.memory.content).toBe("我叫小明");
    expect(rememberExplicitRequest(saved, request)).toBe(saved);
    const disabled = { ...enabled, memory: { ...enabled.memory, enabled: false } };
    expect(rememberExplicitRequest(disabled, request)).toBe(disabled);
    const captureOff = { ...enabled, memory: { ...enabled.memory, autoCapture: false } };
    expect(rememberExplicitRequest(captureOff, request)).toBe(captureOff);
  });

  it("refuses to store credentials and contact details", () => {
    expect(explicitMemoryRequest("记住我的密码是 hunter2")?.unsafe).toBe(true);
    expect(explicitMemoryRequest("remember my email is person@example.com")?.unsafe).toBe(true);
    expect(explicitMemoryRequest("记住我的手机号是 13800138000")?.unsafe).toBe(true);
    expect(explicitMemoryRequest("记住我的手机号是 138-0013-8000")?.unsafe).toBe(true);
  });

  it("does not truncate a new memory fact when the local note is full", () => {
    const full = { ...profile(), memory: { enabled: true, autoCapture: true, content: "x".repeat(2_000) } };
    const request = explicitMemoryRequest("记住我喜欢简洁回答")!;
    expect(rememberExplicitRequest(full, request)).toBe(full);
    expect(renderAgentPreferencesContext(full, { userMessage: "记住我喜欢简洁回答" })).toContain("memory is full");
  });

  it("reports blocked localStorage without throwing", () => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() { throw new Error("blocked"); },
    });
    try {
      expect(detectLocalStorage()).toEqual({ supported: false, storage: null });
    } finally {
      if (previous) Object.defineProperty(globalThis, "localStorage", previous);
      else Reflect.deleteProperty(globalThis, "localStorage");
    }
  });

  it("selects only matching skills, includes global skills, and caps context at three", () => {
    const preferences = profile();
    preferences.skills = [
      { id: "global", name: "Global", instructions: "Use short sentences", enabled: true, always: true },
      { id: "refund", name: "退款处理", instructions: "Check policy before drafting", enabled: true, always: false, keywords: ["退款"] },
      { id: "schedule", name: "课程排期", instructions: "Check timezone", enabled: true, always: false, keywords: ["排课"] },
      { id: "unrelated", name: "Invoice", instructions: "Check tax", enabled: true, always: false, keywords: ["invoice"] },
      { id: "other", name: "Cancellation", instructions: "Check notice", enabled: true, always: true },
    ];
    const refund = renderAgentPreferencesContext(preferences, { userMessage: "帮我处理退款" });
    expect(refund).toContain('"Global"');
    expect(refund).toContain('"退款处理"');
    expect(refund).not.toContain('"课程排期"');
    expect(refund).not.toContain('"Invoice"');
    expect(refund).toContain('"Cancellation"');
    expect(renderAgentPreferencesContext(preferences, { pageText: "/classes/schedule 排课" })).toContain('"课程排期"');
    expect(renderAgentPreferencesContext(preferences, { userMessage: "hi" })).not.toContain('"退款处理"');
  });

  it("explains an explicit request without falsely claiming it was saved", () => {
    const request = explicitMemoryRequest("记住我叫小明")!;
    const disabled = { ...profile(), memory: { enabled: false, content: "", autoCapture: true } };
    const prompt = renderAgentPreferencesContext(disabled, { userMessage: "记住我叫小明" });
    expect(prompt).toContain("memory is disabled");
    expect(prompt).not.toContain("has been saved");
    const unsafe = renderAgentPreferencesContext(profile(), { userMessage: "记住我的密码是 hunter2" });
    expect(unsafe).toContain("It was not saved");
    expect(unsafe).not.toContain("hunter2");
    expect(request.text).toBe("我叫小明");
  });

  it("writes and reads the updated preference shape", () => {
    let raw = "";
    const storage = {
      getItem: () => raw || null,
      setItem: (_key: string, value: string) => { raw = value; },
      removeItem: () => { raw = ""; },
    } as unknown as Storage;
    const preferences = profile();
    preferences.skills = [{
      id: "class",
      name: "Class scheduling",
      instructions: "Check the instructor first",
      enabled: true,
      always: false,
      keywords: ["class", "schedule"],
    }];
    expect(writeAgentPreferences(preferences, storage)).toBe(true);
    expect(readAgentPreferences(storage)).toEqual(preferences);
  });
});
