import { mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { describe, expect, it } from "vitest";
import { createPolicy } from "@pageelf/core";
import { createAgentLoop, createReplayLlm, type ReplayTurn } from "@pageelf/agent";
import { createPageelf } from "@pageelf/vue";
import { nextTick, type Plugin } from "vue";
import { exposeOrderState } from "../demo/expose";
import MigratedWorkspace from "../src/components/OrderWorkspace.vue";
import { useActivityStore } from "../src/stores/activityStore";
import { useOrderStore } from "../src/stores/orderStore";

// 迁移演练的第二条底线：迁移之后，**没有任何业务 API 被改写**的页面，依然能被 agent 驱动。
//
// 用脚本模型（replay）跑真循环：协议映射 / 目标定位 / 作用域裁剪 / 权限全部真跑，
// 只有「模型说什么」是录好的。
//
// 状态暴露走的就是 demo/main.ts 里那条路径（`app.runWithContext`），测试与线上同一份代码。
const exposeOnReady: Plugin = {
  install(app) {
    app.runWithContext(exposeOrderState);
  },
};

function setup() {
  const pinia = createPinia();
  const pageelf = createPageelf(undefined, { onWarn: () => {} });
  const wrapper = mount(MigratedWorkspace, {
    attachTo: document.body,
    global: { plugins: [pinia, pageelf.plugin, exposeOnReady] },
  });
  // 每次调用都批准本次。注意不能用 "always"：danger 动作**刻意**不接受「始终允许」
  // （确认闸门的设计，见 packages/core/src/policy.ts）—— 删除必须一次一批。
  const policy = createPolicy(async () => true);

  const makeLoop = (turns: readonly ReplayTurn[]) => {
    const llm = createReplayLlm(turns);
    const loop = createAgentLoop({ registry: pageelf.registry, policy, llm });
    return { loop, llm };
  };

  return {
    pageelf,
    wrapper,
    makeLoop,
    policy,
    order: () => useOrderStore(),
    activity: () => useActivityStore(),
  };
}

const rowIds = (wrapper: ReturnType<typeof setup>["wrapper"]) =>
  wrapper.findAll("tbody tr").map((row) => row.attributes("data-order")!);

const systemMessages = (llm: { received: readonly (readonly { role: string; content: string }[])[] }): string[] =>
  llm.received.map((messages) => messages.find((message) => message.role === "system")?.content ?? "");

describe("一句话 → agent 真的改动了业务（迁移后的页面）", () => {
  it("「按金额从低到高排序」：行顺序真的变了", async () => {
    const { wrapper, makeLoop } = setup();
    expect(rowIds(wrapper)[0]).toBe("SO-1042");

    const { loop } = makeLoop([{ calls: [{ tool: "toggle_sort" }] }, { content: "已改成升序。" }]);
    await loop.run("把订单按金额从低到高排序");
    await nextTick();

    expect(rowIds(wrapper)[0]).toBe("SO-1001");
  });

  it("「搜索 SO-1005」：注入到 PEInput 内层 input 的两步（输入 + 回车）都生效", async () => {
    const { wrapper, makeLoop } = setup();
    const { loop } = makeLoop([
      {
        calls: [
          { tool: "search_query", args: { text: "SO-1005" } },
          { tool: "search_enter", args: { key: "Enter" } },
        ],
      },
      { content: "搜好了。" },
    ]);

    await loop.run("搜索订单 SO-1005");
    await nextTick();

    expect(rowIds(wrapper)).toEqual(["SO-1005"]);
  });

  it("「只看待审批」：自研下拉靠 run 注入，一次调用就把 store 改了", async () => {
    const { wrapper, makeLoop, order } = setup();
    const { loop } = makeLoop([
      { calls: [{ tool: "set_status", args: { value: "pending" } }] },
      { content: "筛好了。" },
    ]);

    await loop.run("只看待审批的订单");
    await nextTick();

    expect(order().status).toBe("pending");
    expect(rowIds(wrapper)).toHaveLength(14);
  });

  it("「删除 SO-1042」：行内动作生效，且业务自己的审计日志留痕", async () => {
    const { wrapper, makeLoop, activity, policy } = setup();
    const { loop } = makeLoop([{ calls: [{ tool: "remove@order:SO-1042" }] }, { content: "已删除。" }]);

    await loop.run("删除订单 SO-1042");
    await nextTick();

    expect(rowIds(wrapper)).toHaveLength(41);
    expect(rowIds(wrapper)).not.toContain("SO-1042");
    expect(activity().entries.map((entry) => entry.id)).toEqual(["remove@order:SO-1042"]);
    // danger 动作不会被记进「始终允许」—— 每删一次都要重新确认
    expect(policy.alwaysAllow.size).toBe(0);
  });

  it("没有为接入而新增业务 API：动的只是声明，store 的公开接口一个没多、一个没少", () => {
    const { order } = setup();
    const keys = Object.keys(order()).filter((key) => !key.startsWith("$") && !key.startsWith("_"));
    expect(keys.sort()).toEqual(
      [
        "appliedQuery",
        "approve",
        "ascending",
        "orders",
        "pendingCount",
        "query",
        "remove",
        "setStatus",
        "shown",
        "sorted",
        "status",
        "submitSearch",
        "toggleSort",
        "total",
      ].sort(),
    );
  });
});

describe("状态暴露：迁移后在入口处一次性接上", () => {
  it("模型每轮都能看到「此刻列表是什么样」，而且是 store 里的实时值", async () => {
    const { makeLoop } = setup();
    const { loop, llm } = makeLoop([
      {
        calls: [
          { tool: "search_query", args: { text: "SO-1007" } },
          { tool: "search_enter", args: { key: "Enter" } },
        ],
      },
      { content: "搜好了。" },
    ]);

    await loop.run("搜索订单 SO-1007");
    const [before, after] = systemMessages(llm);

    expect(before).toContain("<page_data>");
    expect(before).toContain('"shown":42');
    expect(after).toContain('"query":"SO-1007"');
    expect(after).toContain('"shown":1');
  });
});

describe("未注册不兜底", () => {
  it("模型点一个没声明过的动作 → ACTION_NOT_FOUND，并给出可用清单", async () => {
    const { makeLoop } = setup();
    const { loop } = makeLoop([{ calls: [{ tool: "purge_all_orders" }] }, { content: "失败了。" }]);

    await loop.run("清空所有订单");
    const toolMessages = loop.history.recent.filter((message) => message.role === "tool");

    expect(JSON.stringify(toolMessages)).toContain("ACTION_NOT_FOUND");
  });
});
