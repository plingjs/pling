import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createExecutor, createPolicy, type ExecResult } from "@plingjs/core";
import { createPling } from "@plingjs/vue";
import { setLatency } from "../src/api/backend";
import TodoApp from "../src/components/TodoApp.vue";

/**
 * 案例 021 的主角：**期望（S4）**。
 *
 * 前几版的 demo 全是同步的，把「点了 ≠ 事情发生了」这件事藏起来了。
 * 这一版业务走假后端（默认 400ms，测试里按需调小），于是：
 *
 *   · 声明了 `expect` 的动作 → 框架**等它成立**再下结论，回执里带着这句判据；
 *   · 没声明的动作 → 框架只能看「点完之后快照变了没有」，异步的那些会被说成「无变化」。
 *
 * 这里走的是**完整执行流水线**（`createExecutor`），不是直接调 `binding.run` ——
 * 期望是流水线里的一步，绕过它就等于没测。
 */
const allowAll = createPolicy(async () => true);

function setup() {
  const pi = createPling(undefined, { ui: { locale: "zh-CN" }, derive: true, onWarn: () => {} });
  const wrapper = mount(TodoApp, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  const executor = createExecutor({ registry: pi.registry, policy: allowAll });
  return {
    pi,
    wrapper,
    execute: (id: string, args: Record<string, unknown> = {}): Promise<ExecResult> =>
      executor.execute(id, JSON.stringify(args)),
    texts: () => wrapper.findAll("li.item").map((row) => row.find(".item__text").text()),
  };
}

/** 断言用的取字段小工具（结果形状在 `@plingjs/core` 里） */
type Rich = {
  result?: { ok: true; expect?: string; changed?: { observed: boolean; records?: { added: string[]; removed: string[] } }; warning?: string };
  error?: { code: string; message: string };
};

beforeEach(() => {
  localStorage.clear();
});

describe("慢后端：声明了 expect 的动作", () => {
  it("添加：等这条待办**真的进列表**才回话，回执里带上这句判据", async () => {
    setLatency(40);
    const { execute, texts } = setup();
    await execute("composer_text", { text: "买牛奶" });

    const out = (await execute("composer_submit")) as Rich;
    expect(out.result?.expect).toBe("新待办出现在列表里");
    // 等过了才有这份证据：新记录是「加上去的」，不是「无变化」
    expect(out.result?.changed?.observed).toBe(true);
    expect(out.result?.changed?.records?.added).toEqual(["t7"]);
    expect(out.result?.warning).toBeUndefined();
    expect(texts()[0]).toBe("买牛奶");
  });

  it("删除：等那一行真的消失；id 和 020 派生出来的完全一致", async () => {
    setLatency(40);
    const { execute, texts } = setup();

    const out = (await execute("remove@t4")) as Rich;
    expect(out.result?.expect).toBe("「给猫买猫粮」从列表里消失");
    expect(out.result?.changed?.records?.removed).toEqual(["t4"]);
    expect(texts()).not.toContain("给猫买猫粮");
  });

  it("保存编辑：等服务端确认之后再算成功", async () => {
    setLatency(40);
    const { execute, texts } = setup();
    // 进编辑态 → 改文本 → 保存（第三个动作要走接口，所以它声明了 expect）
    await execute("edit@t4");
    await execute("edit_text@t4", { text: "给猫买冻干" });

    const out = (await execute("save@t4")) as Rich;
    expect(out.result?.expect).toBe("这一条退出编辑态（服务端已确认）");
    expect(texts()).toContain("给猫买冻干");
  });
});

describe("慢后端：没声明 expect 的动作（对照组）", () => {
  it("勾选完成：动作没错，但框架只能说「没观察到变化」—— 因为快照是在接口回来之前取的", async () => {
    setLatency(60);
    const { execute, pi } = setup();

    const out = (await execute("toggle@t4")) as Rich;
    expect(out.result?.ok).toBe(true);
    expect(out.result?.expect).toBeUndefined();
    expect(out.result?.changed?.observed).toBe(false);
    expect(out.result?.warning).toContain("No change was observed between snapshots");

    // 变化确实发生了，只是晚了一步 —— 这正是 021 要修的那件事
    await new Promise((resolve) => setTimeout(resolve, 80));
    await nextTick();
    expect(pi.registry.snapshot().records.find((record) => record.id === "t4")?.fields.已完成).toBe(true);
  });

  it("派生出来的「编辑」照旧能用（021 没有把它写回声明）", async () => {
    setLatency(60);
    const { execute, pi } = setup();

    await execute("edit@t4");
    await nextTick();
    expect(pi.registry.snapshot().actions.some((action) => action.id === "save@t4")).toBe(true);
  });
});
