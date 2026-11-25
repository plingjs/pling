import { mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createExecutor, createPolicy, describeDiff, pendingCount, type ExecResult } from "@plingjs/core";
import { createAgentLoop, createReplayLlm, defaultSettle, SETTLE_IDLE_TIMEOUT } from "@plingjs/agent";
import { createPling, scrollWatcher, type PlingElement } from "@plingjs/vue";
import OrderAdmin from "../src/components/OrderAdmin.vue";

/**
 * S4b · 滚动是异步的 —— `settle` 要等页面**停下来**再取快照。
 *
 * 这一版要证的事情只有一句：**业务写滚动时不需要写「等」**。
 * 表容器上的 `v-tool="scrollOrders"` 里就是最普通的 `scrollTo({ behavior: "smooth" })`，
 * 而「滚到第 N 条」之后紧接着的那一步（审批 / 删除某一行的动作）必须看得见那一行。
 *
 * 没有这一步时会发生什么，是三个**不报错**的误判（docs/PERCEPTION-01.md §17.1）：
 *   · 那一行的动作进不了快照（模型够不着它 → ACTION_NOT_FOUND）；
 *   · `isAvailable()` 说「不在视口内」；
 *   · `changed` 说「没有观察到变化」（还反过来告警「点了没用」）。
 *
 * 所以这组用例是**成对**的：同一个动作、同一份业务代码，只差取 after 快照前有没有 `settle`。
 * 对照比断言更有说服力 —— 「不等落定」那一条就是这一版之前的行为。
 */

/** 和 `OrderAdmin.vue` 的 `ROW_H` / `.table-wrap` 的 `max-height` 对齐 */
const ROW_H = 28;
const BOX_H = 340;
/** 目标行（0 基）：第 30 条，在可视区之外 */
const TARGET_INDEX = 29;

/** 「平滑滚动」在 jsdom 里的替身：走几步、每步派发一次 scroll（真实浏览器在滚动期间就是这么做的） */
const SCROLL_STEPS = 6;
const SCROLL_STEP_MS = 8;
const SCROLL_MS = SCROLL_STEPS * SCROLL_STEP_MS;

const rect = (top: number, bottom: number, width = 600): DOMRect =>
  ({
    top,
    bottom,
    left: 0,
    right: width,
    width,
    height: bottom - top,
    x: 0,
    y: top,
    toJSON: () => ({}),
  }) as DOMRect;

/**
 * jsdom 里「滚动」这件事根本不存在：`scrollTo` 连函数都没有（不是没实现，是 undefined）、
 * 也没有任何 scroll 事件。这里补一个**和浏览器同构**的平滑滚动：分几步把 `scrollTop` 推过去，
 * 每步派发一次 scroll 事件。于是「立刻取快照」拿到的就是滚动**途中**的位置。
 */
function installSmoothScroll(): void {
  Object.defineProperty(Element.prototype, "scrollTo", {
    configurable: true,
    writable: true,
    value: function scrollTo(this: HTMLElement, options?: ScrollToOptions): void {
      const target = typeof options?.top === "number" ? options.top : this.scrollTop;
      if (options?.behavior !== "smooth") {
        this.scrollTop = target;
        this.dispatchEvent(new Event("scroll"));
        return;
      }
      const from = this.scrollTop;
      let step = 0;
      const tick = (): void => {
        step += 1;
        this.scrollTop = from + ((target - from) * step) / SCROLL_STEPS;
        this.dispatchEvent(new Event("scroll"));
        if (step < SCROLL_STEPS) setTimeout(tick, SCROLL_STEP_MS);
      };
      setTimeout(tick, SCROLL_STEP_MS);
    },
  });
}

const ORIGINAL_RECT = Object.getOwnPropertyDescriptor(Element.prototype, "getBoundingClientRect");

/**
 * 给这张表一份「假布局」：容器高 340、每行 28，位置跟着容器的 `scrollTop` 走。
 *
 * 为什么必须装在**挂载前**、而且是全局的：作用域在 `declare` 的那一刻就会广播一次
 * 「我在不在视口里」（`scope.ts` 的 `declare` → `notify`），注册表据此决定这个区域活不活跃；
 * 等挂载完再逐个元素打补丁就晚了 —— 那一刻量到的全是 0，整个区域会被判成不在视口里。
 *
 * 不在表里的元素如实返回**零矩形**（jsdom 本来就没有布局），所以框架对它们
 * 该判不了就判不了（见 `coverOfNow` 的「判不了就返回 null，不臆断」）。
 */
function installTableLayout(): void {
  Object.defineProperty(Element.prototype, "getBoundingClientRect", {
    configurable: true,
    writable: true,
    value(this: Element): DOMRect {
      const box = this.closest?.("[data-pling-scope]") as HTMLElement | null;
      if (!box) return rect(0, 0, 0);
      if (this === box) return rect(0, BOX_H);
      const row = this.closest("tr[data-order]");
      if (!row) return rect(0, 0, 0);
      const rows = Array.from(box.querySelectorAll("tbody tr"));
      const top = rows.indexOf(row) * ROW_H - box.scrollTop;
      return rect(top, top + ROW_H);
    },
  });
}

function setup() {
  const pi = createPling({
    ui: { locale: "zh-CN" },
    onWarn: () => {},
    // jsdom 既没有布局也没有 IntersectionObserver。浏览器里几何判定是**默认**，
    // 这里显式点名要它（见 scope.ts 的 useGeometry）。
    scopes: { visibility: "geometry" },
  });
  const wrapper = mount(OrderAdmin, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  const box = wrapper.get(".table-wrap").element as HTMLElement;
  const policy = createPolicy(async () => true);

  /** 同一条流水线，只差「取 after 快照前等不等页面停下来」（executor 不给 settle = 立刻取） */
  const executor = (settle?: () => Promise<void>) =>
    createExecutor({ registry: pi.registry, policy, ...(settle ? { settle } : {}) });

  const makeLoop = (turns: Parameters<typeof createReplayLlm>[0]) =>
    createAgentLoop({ registry: pi.registry, policy, llm: createReplayLlm(turns) });


  return { pi, wrapper, box, executor, makeLoop };
}

const actionIds = (pi: PlingElement): string[] => pi.registry.snapshot().actions.map((action) => action.id);

const rowIdAt = (wrapper: VueWrapper, index: number): string =>
  wrapper.findAll("tbody tr")[index]!.attributes("data-order")!;

const statusTextOf = (wrapper: VueWrapper, id: string): string =>
  wrapper.findAll("tbody tr").find((row) => row.attributes("data-order") === id)!.findAll("td")[3]!.text();

/** 成功回执（`execute` 永不抛异常：失败在 `error` 里） */
const ok = (out: ExecResult): { ok: true; changed?: { observed: boolean }; warning?: string } =>
  (out as { result: { ok: true; changed?: { observed: boolean }; warning?: string } }).result;

const toolMessages = (loop: { history: { recent: readonly { role: string; content: string }[] } }) =>
  loop.history.recent.filter((message) => message.role === "tool");

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** 滚到第 N 条 —— 走业务自己那条动作，和 agent 调它时一模一样 */
const scrollArgs = (position: number): string => JSON.stringify({ position });

beforeEach(() => {
  installSmoothScroll();
  installTableLayout();
});

afterEach(() => {
  // 别把「还在动」的登记漏给下一个用例（观察器按窗口共享，全进程一份）
  scrollWatcher(window)?.stop();
  if (ORIGINAL_RECT) Object.defineProperty(Element.prototype, "getBoundingClientRect", ORIGINAL_RECT);
  document.body.innerHTML = "";
});

describe("滚动动作本身（业务侧只有一处声明）", () => {
  it("目标行一开始不在可视区：它的动作不进快照，但「滚过去」的手段在", () => {
    const { pi, wrapper } = setup();

    expect(actionIds(pi)).toContain(`approve@order:${rowIdAt(wrapper, 0)}`); // 第一屏可见
    expect(actionIds(pi)).not.toContain(`approve@order:${rowIdAt(wrapper, TARGET_INDEX)}`); // 第 30 条不可见
    // 滚动动作挂在容器上（`v-scope` 的那个元素）→ 它自己属于这个区域：
    // 区域整块不在页面视口里时它也会收起来，那时该用的是框架生成的 pling_reveal_orders
    expect(actionIds(pi)).toContain("scroll_orders");
    expect(pi.registry.snapshot().records).toHaveLength(30);
  });

  it("调用一次就滚到位；滚动期间不断的 scroll 事件被登记成「页面还在动」", async () => {
    const { box, executor } = setup();

    const running = executor().execute("scroll_orders", scrollArgs(TARGET_INDEX + 1));
    expect(box.scrollTop).toBe(0); // 刚发起：平滑滚动还没开始动（浏览器也是这样）
    await running;

    await sleep(SCROLL_STEP_MS + 4);
    expect(pendingCount()).toBeGreaterThan(0); // 框架知道「页面在动」—— settle 等的就是这个

    await defaultSettle();
    expect(box.scrollTop).toBe(TARGET_INDEX * ROW_H); // 到了终点，不是途中某一帧
    expect(pendingCount()).toBe(0);
  });
});

describe("★ 对照组：同一动作，只差「取快照前等不等页面停下来」", () => {
  it("不等落定（旧行为）：证据说「没观察到变化」—— 可几十毫秒之后位置真的到了，那一行的动作也在", async () => {
    const { pi, wrapper, box, executor } = setup();
    const target = rowIdAt(wrapper, TARGET_INDEX);
    const targetTop = TARGET_INDEX * ROW_H;

    const result = ok(await executor().execute("scroll_orders", scrollArgs(TARGET_INDEX + 1)));

    expect(result.changed?.observed).toBe(false); // ← 滚动途中取的快照：什么都没「观察到」
    expect(describeDiff(result.changed as never)).toBe("无变化");
    expect(result.warning).toBeTruthy(); // 并如实告警（S3 的机制）
    expect(actionIds(pi)).not.toContain(`approve@order:${target}`); // 模型这一轮也够不着它
    expect(box.scrollTop).toBeLessThan(targetTop); // 页面确实还在动

    // 「没变化」是**时序**误判：滚到位之后再看，一切都在
    await defaultSettle();
    expect(box.scrollTop).toBe(targetTop);
    expect(actionIds(pi)).toContain(`approve@order:${target}`);
  });

  it("★ 等落定（S4b）：等到的就是终点 —— 变更证据如实说出滚进来 / 滚出去了哪些动作", async () => {
    const { pi, wrapper, box, executor } = setup();
    const target = rowIdAt(wrapper, TARGET_INDEX);
    const first = rowIdAt(wrapper, 0);

    const result = ok(await executor(defaultSettle).execute("scroll_orders", scrollArgs(TARGET_INDEX + 1)));

    expect(result.changed?.observed).toBe(true);
    expect(result.warning).toBeUndefined(); // 观察到了变化，就没有「点了没用」的告警
    expect(box.scrollTop).toBe(TARGET_INDEX * ROW_H);
    expect(actionIds(pi)).toContain(`approve@order:${target}`); // 滚进来的行
    expect(actionIds(pi)).not.toContain(`approve@order:${first}`); // 滚出去的行

    const summary = describeDiff(result.changed as never);
    expect(summary).toContain("新增");
    expect(summary).toContain("个动作不可用 / 消失");
    expect(summary).toContain(`approve@order:${target}`);
  });

  it("一直有人在动也不把这一步挂死：到点就走（SETTLE_IDLE_TIMEOUT）", async () => {
    const { box, executor } = setup();
    const startedAt = Date.now();
    // 「永远滚不完」的替身：每 20ms 派发一次 scroll，安静期永远不来
    const keepMoving = setInterval(() => box.dispatchEvent(new Event("scroll")), 20);

    const result = ok(await executor(defaultSettle).execute("scroll_orders", scrollArgs(TARGET_INDEX + 1)));
    const elapsed = Date.now() - startedAt;
    clearInterval(keepMoving);

    expect(elapsed).toBeGreaterThanOrEqual(SETTLE_IDLE_TIMEOUT);
    // 上界只用来证明「到点会走」，不参与性能断言；给调度 / 负载留足余量。
    expect(elapsed).toBeLessThan(SETTLE_IDLE_TIMEOUT + 2_000);
    expect(result.ok).toBe(true); // 超时只是「没等到安静」，不是失败
    expect(box.scrollTop).toBe(TARGET_INDEX * ROW_H);
  });
});

describe("agent 的真实路径（循环）：不兜底 + 滚过去就够得着", () => {
  it("没滚过去就直接操作那一行 → ACTION_UNAVAILABLE，业务毫发无损", async () => {
    const { wrapper, makeLoop } = setup();
    const target = rowIdAt(wrapper, TARGET_INDEX);

    const loop = makeLoop([
      { calls: [{ tool: `approve@order:${target}` }] },
      { content: "这一条现在操作不了。" },
    ]);
    await loop.run(`审批 ${target}`);

    // S12 起：视口外的行内动作仍可解析；执行器会先尝试 reveal，jsdom 里滚不动，
    // 于是返回「已尝试滚动但仍不可见」的 ACTION_UNAVAILABLE，而不是说动作不存在。
    expect(toolMessages(loop)[0]!.content).toContain("ACTION_UNAVAILABLE");
    expect(statusTextOf(wrapper, target)).toBe("待审批"); // 不兜底：没声明 / 看不见就不做
  });

  it("★ 「滚到第 30 条 → 审批它」：两步都成（第二轮的快照里那一行已经可见）", async () => {
    const { wrapper, makeLoop } = setup();
    const target = rowIdAt(wrapper, TARGET_INDEX);
    expect(statusTextOf(wrapper, target)).toBe("待审批");

    const loop = makeLoop([
      { calls: [{ tool: "scroll_orders", args: { position: TARGET_INDEX + 1 } }] },
      { calls: [{ tool: `approve@order:${target}` }] },
      { content: "滚下去之后审批了它。" },
    ]);
    const answer = await loop.run("把列表滚到下面，审批那一条");

    expect(toolMessages(loop).map((message) => message.content).join("\n")).not.toContain("ACTION_NOT_FOUND");
    expect(answer).toContain("审批");
    expect(statusTextOf(wrapper, target)).toBe("已通过");
  });
});

async function waitFor(read: () => boolean, timeoutMs = 20_000): Promise<void> {
  const startedAt = Date.now();
  while (!read()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error("等待超时");
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

describe("演示页面：一句话里的「滚下去 + 审批」", () => {
  it("浮窗里的任务「滚到列表下面，审批最后一条」：两步都成，业务真的变了", async () => {
    const { default: App } = await import("../demo/App.vue");
    const { pacing } = await import("../demo/pacing");
    pacing.stepDelayMs = 0;
    pacing.minActionIntervalMs = 0;
    // 这条走的是脚本任务；`.env.local` 里配了真模型也不能把它顶掉（不联网）
    pacing.preferRealModel = false;

    const pi = createPling({ ui: { locale: "zh-CN" }, onWarn: () => {}, scopes: { visibility: "geometry" } });
    const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pi.plugin] } });

    // 演示脚本从行数据里挑目标（最后一条）；这里用同一份数据算出它是谁
    const records = pi.registry.snapshot().records;
    const target = records[records.length - 1]!.id;

    await wrapper.find(".dock__launcher").trigger("click");
    await wrapper.find(".pling-dock__action-wrap > button").trigger("click");
    const task = wrapper.findAll('.pling-dock__actions-menu [role="menuitem"]')
      .find((button) => button.text().includes("滚到下面"));
    expect(task).toBeDefined();
    await task!.trigger("click");
    await waitFor(() => wrapper.find(".dock__chat").text().includes("已审批通过"));

    // 业务真的变了：滚下去才够得着的那一行被审批了
    expect(statusTextOf(wrapper, target)).toBe("已通过");

    // 「运行」里两步都在（滚动 + 审批）—— 审批准成功，说明滚动那一步真的等到了位
    await wrapper.findAll(".dock__tabs button").find((button) => button.text().includes("运行"))!.trigger("click");
    const ids = wrapper.findAll(".dock__activity li code").map((code) => code.text());
    expect(ids).toContain("scroll_orders");
    expect(ids).toContain(`approve@order:${target}`);
  });
});
