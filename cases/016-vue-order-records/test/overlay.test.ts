import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createPolicy, createRuntime } from "@pageelf/core";
import { createAgentLoop, createReplayLlm, type ReplayTurn } from "@pageelf/agent";
import { createPageelf } from "@pageelf/vue";
import { nextTick } from "vue";
import OrderAdmin from "../src/components/OrderAdmin.vue";
import { DEFAULT_NOTE, applyInput } from "../demo/replay-args";

/**
 * 层叠（S1②③）：**弹窗打开时，底下的动作点不到**。
 *
 * 为什么这是个真问题：遮罩一旦铺开，底下那些按钮几何上还在视口里，
 * 以前框架照旧认为「可操作」—— agent 于是朝遮罩点了一下，还以为自己点到了。
 * 人的做法很朴素：先关掉弹窗 / 先取消。
 *
 * 这一版靠的是**语义信号**：真实 UI 库打开模态时会给背景加 `inert` + `aria-hidden`
 * （Element Plus、Ant Design 都这么做），所以在没有布局的环境里也判得出来。
 * 几何上还叠了一层命中测试（`scopes.coverOf`），布局真实存在时更准。
 */

function setup() {
  const pageelf = createPageelf(undefined, { onWarn: () => {} });
  const wrapper = mount(OrderAdmin, { attachTo: document.body, global: { plugins: [pageelf.plugin] } });
  const runtime = createRuntime({
    registry: pageelf.registry,
    policy: createPolicy(async () => true),
    llm: async () => ({ content: "" }),
  });
  return { pageelf, wrapper, runtime };
}

type Wrapper = ReturnType<typeof setup>["wrapper"];

const ids = (pageelf: ReturnType<typeof setup>["pageelf"]) => pageelf.registry.snapshot().actions.map((a) => a.id);
const unavailable = (pageelf: ReturnType<typeof setup>["pageelf"]) => pageelf.registry.snapshot().unavailable;
/**
 * 按**形状**取原因：快照里同形状只留一条代表（42 行不该产生 42 条一样的原因），
 * 具体留下的是哪一行取决于列表顺序，所以按前缀找。
 */
const reasonOfShape = (pageelf: ReturnType<typeof setup>["pageelf"], shape: string) =>
  unavailable(pageelf).find((item) => item.id.startsWith(shape))?.reason;

/** 点某一行「编辑」按钮（等于人自己点） */
async function openEditor(wrapper: Wrapper, id: string): Promise<void> {
  const row = wrapper.findAll("tbody tr").find((r) => r.attributes("data-order") === id)!;
  await row.findAll("button")[0]!.trigger("click");
  await nextTick();
}

describe("业务本身：编辑弹窗能用", () => {
  it("点「编辑」打开弹窗，保存后备注写进列表；取消则不改", async () => {
    const { wrapper } = setup();
    const noteOf = (id: string): string =>
      wrapper.findAll("tbody tr").find((r) => r.attributes("data-order") === id)!.findAll("td")[4]!.text();

    expect(noteOf("SO-1001")).toBe("—");

    await openEditor(wrapper, "SO-1001");
    expect(wrapper.find(".overlay").exists()).toBe(true);
    await wrapper.find(".overlay input").setValue("等客户确认发票");
    await wrapper.findAll(".overlay button")[0]!.trigger("click");
    await nextTick();

    expect(wrapper.find(".overlay").exists()).toBe(false);
    expect(noteOf("SO-1001")).toBe("等客户确认发票");
    // 业务改动只碰了被编辑的这一行
    expect(noteOf("SO-1002")).toBe("—");
  });

  it("取消不动业务数据", async () => {
    const { wrapper } = setup();
    await openEditor(wrapper, "SO-1001");
    await wrapper.find(".overlay input").setValue("临时输入");
    await wrapper.findAll(".overlay button")[1]!.trigger("click");
    await nextTick();

    expect(wrapper.find(".overlay").exists()).toBe(false);
    expect(
      wrapper.findAll("tbody tr").find((r) => r.attributes("data-order") === "SO-1001")!.findAll("td")[4]!.text(),
    ).toBe("—");
  });
});

describe("弹窗打开时：底层动作消失，且原因可读", () => {
  it("列表行内动作 + 全局动作全部不可用，弹窗自己的动作可用", async () => {
    const { pageelf, wrapper } = setup();
    expect(ids(pageelf)).toContain("approve@order:SO-1001");
    expect(ids(pageelf)).toContain("toggle_sort");

    await openEditor(wrapper, "SO-1002");

    const live = ids(pageelf);
    // 弹窗自己的动作在
    expect(live).toContain("dialog_save");
    expect(live).toContain("dialog_cancel");
    expect(live).toContain("dialog_note");
    // 底下的一个都不该在（行内 + 全局：搜索框、筛选器、排序、导出全被盖住了）
    expect(live).not.toContain("approve@order:SO-1001");
    expect(live).not.toContain("remove@order:SO-1001");
    expect(live).not.toContain("edit@order:SO-1001");
    expect(live).not.toContain("toggle_sort");
    expect(live).not.toContain("search_query");

    // 原因要能指认「是谁把它盖住了」—— 不然模型没法据此行动
    const rowReason = reasonOfShape(pageelf, "approve@order:");
    expect(rowReason).toContain("inert");
    expect(rowReason).toContain("section.admin");
    expect(reasonOfShape(pageelf, "toggle_sort")).toContain("inert");
    // 同一形状只有一个代表，不会把 126 个行内动作全塞进来
    expect(unavailable(pageelf).filter((item) => item.id.startsWith("approve@order:")).length).toBe(1);
  });

  it("关掉弹窗后，底层动作回到清单里", async () => {
    const { pageelf, wrapper } = setup();
    await openEditor(wrapper, "SO-1002");
    expect(ids(pageelf)).not.toContain("approve@order:SO-1001");

    await wrapper.findAll(".overlay button")[1]!.trigger("click"); // 取消
    await nextTick();

    expect(ids(pageelf)).toContain("approve@order:SO-1001");
    // 行内动作一个都不该留在「不可用」里（框架自带的探索动作除外，它们本来就按需出现）
    expect(unavailable(pageelf).some((item) => item.id.startsWith("approve@") || item.id.startsWith("edit@"))).toBe(false);
  });

  it("硬调被盖住的动作用 → ACTION_UNAVAILABLE + 原因（不是静默点到遮罩上）", async () => {
    const { wrapper, runtime } = setup();
    await openEditor(wrapper, "SO-1002");

    const out = await runtime.execute("approve@order:SO-1001", "{}");
    expect(out).toMatchObject({ error: { code: "ACTION_UNAVAILABLE" } });
    const message = (out as { error: { message: string } }).error.message;
    expect(message).toContain("inert");
    // 业务毫发无损：SO-1001 还是待审批
    expect(
      wrapper.findAll("tbody tr").find((r) => r.attributes("data-order") === "SO-1001")!.findAll("td")[3]!.text(),
    ).toBe("待审批");
  });
});

describe("端到端：agent 在弹窗里干活", () => {
  it("「把 SO-1002 的备注改成…」：打开弹窗 → 填备注 → 保存", async () => {
    const { pageelf, wrapper } = setup();
    const llm = createReplayLlm([
      { calls: [{ tool: "edit@order:SO-1002" }] },
      { calls: [{ tool: "dialog_note", args: { text: "重要客户，优先处理" } }, { tool: "dialog_save" }] },
      { content: "备注已改好。" },
    ] satisfies ReplayTurn[]);
    const loop = createAgentLoop({ registry: pageelf.registry, policy: createPolicy(async () => true), llm });

    const answer = await loop.run("把 SO-1002 的备注改成「重要客户，优先处理」");
    await nextTick();

    expect(answer).toContain("备注");
    const noteOf = wrapper.findAll("tbody tr").find((r) => r.attributes("data-order") === "SO-1002")!.findAll("td")[4]!.text();
    expect(noteOf).toBe("重要客户，优先处理");
    expect(wrapper.find(".overlay").exists()).toBe(false);

    // 第二轮的系统提示里，弹窗打开后底下的动作是「存在但不可用 + 原因」，
    // 而不是干脆不出现（模型会因此说「这个功能不存在」）
    const system = llm.received[1]![0]!.content;
    expect(system).toContain("## 存在但现在不可用的动作");
    expect(system).toContain("inert");
    expect(system).toContain("dialog_save");
  });

  it("弹窗开着时模型去点底层按钮 → 报不可用并给出原因，模型接着改走正确路径", async () => {
    const { pageelf, wrapper } = setup();
    const llm = createReplayLlm([
      { calls: [{ tool: "edit@order:SO-1002" }] },
      // 弹窗开着，模型想顺手审批底下那一条 —— 会被拦住
      { calls: [{ tool: "approve@order:SO-1001" }] },
      { calls: [{ tool: "dialog_cancel" }] },
      { content: "已取消弹窗。" },
    ] satisfies ReplayTurn[]);
    const loop = createAgentLoop({ registry: pageelf.registry, policy: createPolicy(async () => true), llm });

    await loop.run("编辑 SO-1002，顺便审批 SO-1001");
    await nextTick();

    const messages = loop.history.recent.filter((m) => m.role === "tool").map((m) => m.content).join("\n");
    expect(messages).toContain("ACTION_UNAVAILABLE");
    expect(messages).toContain("inert");
    // 没有静默失败：页面状态没被那次调用改动
    expect(
      wrapper.findAll("tbody tr").find((r) => r.attributes("data-order") === "SO-1001")!.findAll("td")[3]!.text(),
    ).toBe("待审批");
    expect(wrapper.find(".overlay").exists()).toBe(false);
  });
});

describe("★ 照实测的输入跑一遍（用户说 A，就必须做 A）", () => {
  it("「SO-1002 备注改为 约吃饭」→ 备注就是「约吃饭」，不是脚本里写死的那句", async () => {
    const { pageelf, wrapper } = setup();

    // 与 demo 的「编辑 SO-1002 的备注（弹窗）」任务同形（见 demo/App.vue）：
    // 演示模式的脚本是替身模型，用户这句话里的目标必须替换进去。
    const scripted = applyInput(
      [
        { content: "SO-1002 不在可见区，我先把它搜出来。", calls: [{ tool: "search_query", args: { text: "SO-1002" } }, { tool: "search_enter", args: { key: "Enter" } }] },
        { content: "打开编辑弹窗。", calls: [{ tool: "edit@order:SO-1002" }] },
        { content: "填上备注。", calls: [{ tool: "dialog_note", args: { text: DEFAULT_NOTE } }] },
        { content: "保存并关闭弹窗。", calls: [{ tool: "dialog_save" }] },
        { content: "备注已保存，弹窗已关闭。" },
      ],
      "SO-1002 备注改为 约吃饭",
    );

    const llm = createReplayLlm(scripted);
    const loop = createAgentLoop({ registry: pageelf.registry, policy: createPolicy(async () => true), llm });
    await loop.run("SO-1002 备注改为 约吃饭");
    await nextTick();

    const noteOf = wrapper.findAll("tbody tr").find((r) => r.attributes("data-order") === "SO-1002")!.findAll("td")[4]!.text();
    expect(noteOf).toBe("约吃饭");
    expect(noteOf).not.toBe(DEFAULT_NOTE);
  });
});
