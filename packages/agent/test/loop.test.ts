import { describe, expect, it } from "vitest";
import type { Availability } from "@pageelf/core";
import { Telemetry } from "../src/telemetry";
import { HookRegistry } from "../src/hooks";
import { createAgentLoop, defaultSettle, type LoopOptions } from "../src/loop";
import { createReplayLlm, type ReplayTurn } from "../src/replay";
import { allowAll, collectEvents, denyWrites, makeRegistry, noSettle, ofType, type FakeAction } from "./helpers";

function setup(turns: readonly ReplayTurn[], actions: readonly FakeAction[], extra: Partial<LoopOptions> = {}) {
  const registry = makeRegistry(actions);
  const llm = createReplayLlm(turns);
  const { events, onEvent } = collectEvents();
  const loop = createAgentLoop({ registry, policy: allowAll, llm, onEvent, settle: noSettle, ...extra });
  return { loop, llm, events, registry };
}

const toolMessages = (loop: { history: { recent: readonly { role: string; content: string }[] } }) =>
  loop.history.recent.filter((message) => message.role === "tool");

describe("循环：多步编排", () => {
  it("拆成多轮：输入 → 回车 → 审批，最后给出结论", async () => {
    const called: string[] = [];
    const { loop, events } = setup(
      [
        { calls: [{ tool: "search_query", args: { text: "SO-1001" } }, { tool: "search_enter", args: { key: "Enter" } }] },
        { calls: [{ tool: "approve@order:SO-1001" }] },
        { content: "已搜索并审批 SO-1001。" },
      ],
      [
        { id: "search_query", primitive: "type", onRun: () => called.push("search_query") },
        { id: "search_enter", primitive: "press", onRun: () => called.push("search_enter") },
        { id: "approve@order:SO-1001", onRun: () => called.push("approve") },
      ],
    );

    const answer = await loop.run("帮我审批 SO-1001");

    expect(called).toEqual(["search_query", "search_enter", "approve"]);
    expect(answer).toBe("已搜索并审批 SO-1001。");
    expect(ofType(events, "final")).toHaveLength(1);
    expect(ofType(events, "tool_call").map((event) => event.id)).toEqual([
      "search_query",
      "search_enter",
      "approve@order:SO-1001",
    ]);
  });

  it("同一轮里的多个调用：每个都回填一条 tool 消息（配对不能断）", async () => {
    const { loop } = setup(
      [{ calls: [{ tool: "a" }, { tool: "b" }, { tool: "c" }] }, { content: "完成" }],
      [{ id: "a" }, { id: "b" }, { id: "c" }],
    );
    await loop.run("跑三个动作");

    const assistant = loop.history.recent.filter((message) => message.role === "assistant");
    const tool = toolMessages(loop);
    expect(assistant[0]!.toolCalls).toHaveLength(3);
    expect(tool).toHaveLength(3);
    // 配对：每条 tool 消息都指回一个 tool_call id
    const ids = new Set(
      assistant.flatMap((message) => (message as { toolCalls?: { id: string }[] }).toolCalls?.map((call) => call.id) ?? []),
    );
    for (const message of tool) expect(ids.has((message as { toolCallId?: string }).toolCallId!)).toBe(true);
  });
});

describe("循环：协议层（id ↔ function name）", () => {
  it("模型看到的是合法 name，执行与事件里是页面原始 id", async () => {
    const { loop, llm, events } = setup(
      [{ calls: [{ tool: "approve@order:SO-1001" }] }, { content: "好了" }],
      [{ id: "approve@order:SO-1001" }],
    );
    await loop.run("审批");

    expect(llm.toolsSeen[0]!.map((tool) => tool.function.name)).toEqual(["approve_order_SO-1001"]);
    const call = ofType(events, "tool_call")[0]!;
    expect(call.tool).toBe("approve_order_SO-1001");
    expect(call.id).toBe("approve@order:SO-1001");
  });
});

describe("循环：错误要可行动（模型靠它自救）", () => {
  it("未知动作 → 附上当前可用动作清单，并向面板/审计发出可见事件", async () => {
    const { loop, events } = setup(
      [{ calls: [{ tool: "not_declared" }] }, { content: "我改用搜索" }],
      [{ id: "search_query", primitive: "type" }],
    );
    const answer = await loop.run("随便点点");

    const first = toolMessages(loop)[0]!;
    expect(first.content).toContain("ACTION_NOT_FOUND");
    expect(first.content).toContain("当前可用动作");
    expect(first.content).toContain("search_query");
    expect(answer).toBe("我改用搜索");

    // 静默是 bug：面板与业务审计必须看得到「模型猜了一个不存在的动作」
    const results = ofType(events, "tool_result");
    expect(results).toHaveLength(1);
    expect(results[0]!.id).toBe("not_declared");
    expect(ofType(events, "tool_call")).toHaveLength(0); // 动作不存在，不谎报「要执行」
  });

  it("快照之后元素被卸载（浏览器里的真实竞态）→ ACTION_UNAVAILABLE + 提示先探索", async () => {
    // 第一轮里 refresh 先执行并把列表换掉，导致同一轮第二个动作的目标已不在 DOM 上
    let mounted = true;
    const { loop } = setup(
      [{ calls: [{ tool: "refresh" }, { tool: "row_delete" }] }, { content: "列表刷新了" }],
      [
        { id: "refresh", kind: "read", onRun: () => { mounted = false; } },
        { id: "row_delete", available: () => mounted },
        { id: "search_query", primitive: "type" },
      ],
    );
    await loop.run("删掉那一条");

    const content = toolMessages(loop)[1]!.content;
    expect(content).toContain("ACTION_UNAVAILABLE");
    expect(content).toContain("探索动作");
  });

  it("无确认通道时写动作被拒（fail-closed），循环继续而不是崩", async () => {
    const registry = makeRegistry([{ id: "delete_order", kind: "danger" }]);
    const llm = createReplayLlm([{ calls: [{ tool: "delete_order" }] }, { content: "删除被拒绝了" }]);
    const { events, onEvent } = collectEvents();
    const loop = createAgentLoop({ registry, policy: denyWrites, llm, onEvent, settle: noSettle });

    const answer = await loop.run("删除订单");

    expect(toolMessages(loop)[0]!.content).toContain("PERMISSION_DENIED");
    expect(ofType(events, "tool_result")[0]!.result).toMatchObject({ error: { code: "PERMISSION_DENIED" } });
    expect(answer).toBe("删除被拒绝了");
  });
});

describe("循环：防失控（只拦「原地打转」，不拦「天生要重复的流程」）", () => {
  it("真实翻车现场：填内容 → 提交，连着来四条都该落进去", async () => {
    // 浏览器实测翻车：让助手连加 4 条待办，`composer_submit{}` 的参数每次都是空对象，
    // 旧的「同名同参累计 3 次」把它判成死循环，还把当轮剩下的调用全跳过 —— 第 3、4 条没进页面。
    const ran: string[] = [];
    const { loop } = setup(
      [
        { calls: [{ tool: "composer_text", args: { text: "学习计划" } }, { tool: "composer_submit" }] },
        { calls: [{ tool: "composer_text", args: { text: "第 1 周" } }, { tool: "composer_submit" }] },
        // 这一批多打了一次提交（模型看不到上一条结果）→ 批内重复只执行第一条
        {
          calls: [
            { tool: "composer_text", args: { text: "第 2 周" } },
            { tool: "composer_submit" },
            { tool: "composer_submit" },
          ],
        },
        { calls: [{ tool: "composer_text", args: { text: "第 3 周" } }, { tool: "composer_submit" }] },
        { content: "四条都加好了" },
      ],
      [
        { id: "composer_text", primitive: "type", onRun: (args) => void ran.push(`text:${String(args.text)}`) },
        { id: "composer_submit", onRun: () => void ran.push("submit") },
      ],
    );

    const answer = await loop.run("制定一个四周学习计划");

    expect(answer).toBe("四条都加好了");
    expect(ran).toEqual([
      "text:学习计划",
      "submit",
      "text:第 1 周",
      "submit",
      "text:第 2 周",
      "submit",
      "text:第 3 周",
      "submit",
    ]);
    // 只有那条批内重复被拦，其余一次都没被误伤
    const blocked = toolMessages(loop).filter((message) => message.content.includes("LOOP_DETECTED"));
    expect(blocked).toHaveLength(1);
    expect(blocked[0]!.content).toContain("同一批");
  });

  it("连着三轮只做同一件事、中间什么都没做 → 第 3 次拦下", async () => {
    const ran: string[] = [];
    const { loop, events } = setup(
      [
        { calls: [{ tool: "a" }] },
        { calls: [{ tool: "a" }] },
        { calls: [{ tool: "a" }] },
        { content: "我停下" },
      ],
      [{ id: "a", onRun: () => void ran.push("a") }],
    );

    const answer = await loop.run("卡住了吧");

    expect(answer).toBe("我停下");
    expect(ran).toEqual(["a", "a"]); // 前两次照跑，第三次才是打转
    expect(toolMessages(loop)).toHaveLength(3); // 一条都不能少（配对不能断）
    const detected = toolMessages(loop).filter((message) => message.content.includes("LOOP_DETECTED"));
    expect(detected).toHaveLength(1);
    expect(detected[0]!.content).toContain("原地打转");
    expect(ofType(events, "notice").some((event) => event.text.includes("原地打转"))).toBe(true);
  });

  it("同一批里重复：只执行第一条，其余跳过但照样回填", async () => {
    const ran: string[] = [];
    const { loop } = setup(
      [{ calls: [{ tool: "a" }, { tool: "a" }, { tool: "a" }] }, { content: "好" }],
      [{ id: "a", onRun: () => void ran.push("a") }],
    );

    await loop.run("连点三次");

    expect(ran).toEqual(["a"]);
    expect(toolMessages(loop)).toHaveLength(3);
    expect(
      toolMessages(loop).filter((message) => message.content.includes("LOOP_DETECTED")),
    ).toHaveLength(2);
  });

  it("错误预算耗尽 → 催模型直接回答（且只催一次）", async () => {
    const { loop, events } = setup(
      [
        { calls: [{ tool: "nope_1" }] },
        { calls: [{ tool: "nope_2" }] },
        { calls: [{ tool: "nope_3" }] },
        { content: "我答不上来" },
      ],
      [{ id: "search_query", primitive: "type" }],
      { errorBudget: 2 },
    );
    await loop.run("乱试");

    const nudges = loop.history.recent.filter(
      (message) => message.role === "user" && message.content.includes("已经失败"),
    );
    expect(nudges).toHaveLength(1);
    expect(ofType(events, "notice").filter((event) => event.text.includes("错误预算"))).toHaveLength(1);
  });

  it("模型空回复 → 先催一次；再空就停", async () => {
    const { loop, events } = setup([{ content: "" }, { content: "" }], [{ id: "a" }], { maxNudges: 1 });
    const answer = await loop.run("在吗");
    expect(answer).toBe("（模型没有给出回答）");
    expect(ofType(events, "notice").some((event) => event.text.includes("不要再调用动作"))).toBe(true);
    expect(loop.history.recent.filter((message) => message.content.includes("不要再调用动作"))).toHaveLength(1);
  });

  it("达到最大轮数 → 明确告知未完成", async () => {
    const { loop } = setup(
      [{ calls: [{ tool: "a" }] }, { calls: [{ tool: "a", args: { i: 1 } }] }],
      [{ id: "a" }],
      { maxTurns: 2 },
    );
    expect(await loop.run("转圈")).toContain("最大轮数");
  });

  it("取消：在下一个安全点退出", async () => {
    const { loop, events, onEvent } = (() => {
      const registry = makeRegistry([{ id: "a" }, { id: "b" }]);
      const llm = createReplayLlm([{ calls: [{ tool: "a" }] }, { calls: [{ tool: "b" }] }, { content: "不该到这" }]);
      const collected = collectEvents();
      let stop = false;
      const loop = createAgentLoop({
        registry,
        policy: allowAll,
        llm,
        settle: noSettle,
        shouldStop: () => stop,
        onEvent: (event) => {
          collected.onEvent(event);
          if (event.type === "tool_call") stop = true;
        },
      });
      return { loop, events: collected.events, onEvent: collected.onEvent };
    })();

    const answer = await loop.run("取消我");
    expect(answer).toBe("（已取消）");
    expect(ofType(events, "cancelled")).toHaveLength(1);
    expect(ofType(events, "tool_call")).toHaveLength(1); // 第二个动作没跑
  });
});

describe("循环：钩子（业务接管点）", () => {
  it("PreToolUse 可拦截；PostToolUse 可改写结果", async () => {
    const hooks = new HookRegistry();
    const seen: string[] = [];
    hooks.addPreToolUse(({ id }) => {
      seen.push(`pre:${id}`);
      return id === "dangerous" ? { blocked: true, reason: "风控拦截" } : undefined;
    });
    hooks.addPostToolUse(({ result }) => {
      seen.push("post");
      if ("result" in result && result.result && typeof result.result === "object") {
        (result.result as Record<string, unknown>).masked = true;
      }
    });

    const { loop, events } = setup(
      [{ calls: [{ tool: "dangerous" }, { tool: "harmless" }] }, { content: "一个被拦了" }],
      [{ id: "dangerous" }, { id: "harmless" }],
      { hooks },
    );
    await loop.run("试试");

    expect(ofType(events, "blocked")[0]!.reason).toBe("风控拦截");
    const contents = toolMessages(loop).map((message) => message.content);
    expect(contents[0]).toContain("HOOK_BLOCKED");
    expect(contents[1]).toContain("masked"); // PostToolUse 改写生效
    expect(seen).toEqual(["pre:dangerous", "pre:harmless", "post"]);
  });
});

describe("循环：观测", () => {
  it("每个动作记一条 toolCall（成功 / 失败都记）", async () => {
    const telemetry = new Telemetry();
    const { loop } = setup(
      [{ calls: [{ tool: "ok_action" }, { tool: "not_declared" }] }, { content: "完" }],
      [{ id: "ok_action" }],
      { telemetry },
    );
    await loop.run("跑");

    const summary = telemetry.summary();
    expect(summary.toolCalls).toBe(2);
    // 猜 id 也算一次调用记录，状态是 unknown —— 提示工程质量的核心指标
    expect(telemetry.events.filter((event) => event.type === "tool" && event.status === "unknown")).toHaveLength(1);
  });
});

describe("循环：页面落定（settle）", () => {
  it("每轮取快照前先 settle：上一步刚带出来的动作，下一步就调用得到", async () => {
    // 复现浏览器里的真实竞态：动作 A 让页面长出动作 B，
    // 但 B 要在「页面落定」之后才进快照（可见性 / 作用域是异步观察者更新的）。
    const registry = makeRegistry([{ id: "narrow" }]);
    const { events, onEvent } = collectEvents();
    let settled = 0;
    const loop = createAgentLoop({
      registry,
      policy: allowAll,
      llm: createReplayLlm([
        { calls: [{ tool: "narrow" }] },
        { calls: [{ tool: "row_action@row:1" }] },
        { content: "好了" },
      ]),
      onEvent,
      settle: async () => {
        settled += 1;
        // 第 2 次 settle = 第 1 轮取快照前：模拟「页面落定后」新出现的行内动作
        if (settled === 2) {
          registry.bind({
            descriptor: { id: "row_action@row:1", primitive: "click", description: "行内动作" },
            isAvailable: () => true,
            run: async () => {},
          });
        }
      },
    });

    // 不 settle 的话，第 2 轮的快照里没有 row_action@row:1，会被判成未知动作
    const answer = await loop.run("收敛后操作那一行");

    expect(answer).toBe("好了");
    expect(settled).toBeGreaterThanOrEqual(3);
    expect(ofType(events, "tool_call").map((event) => event.id)).toEqual(["narrow", "row_action@row:1"]);
    expect(ofType(events, "tool_result").every((event) => !("error" in event.result))).toBe(true);
  });

  it("同一轮里：前一步动作带出来的动作，后一步也调用得到（解析时重取快照）", async () => {
    // 真实场景：输入框是空的 → 「提交」按钮 disabled → 它压根不在本轮开头的快照里。
    // 模型却完全可能在一句话里连做两步（先填入，再提交）。
    // 这时不能按「未知动作」把它挡回去 —— 先落定，再拿新快照重新解析。
    const ran: string[] = [];
    let settled = 0;
    const registry = makeRegistry([
      {
        id: "composer_text",
        primitive: "type",
        onRun: () => {
          ran.push("composer_text");
          // 填入内容之后，「提交」才出现在页面上
          registry.bind({
            descriptor: { id: "composer_submit", primitive: "click", description: "提交" },
            isAvailable: () => true,
            run: async () => void ran.push("composer_submit"),
          });
        },
      },
    ]);
    const { events, onEvent } = collectEvents();
    const loop = createAgentLoop({
      registry,
      policy: allowAll,
      llm: createReplayLlm([
        { calls: [{ tool: "composer_text", args: { text: "周五团建" } }, { tool: "composer_submit" }] },
        { content: "加好了" },
      ]),
      onEvent,
      settle: async () => void (settled += 1),
    });

    const answer = await loop.run("新增一条「周五团建」");

    expect(answer).toBe("加好了");
    expect(ran).toEqual(["composer_text", "composer_submit"]);
    expect(ofType(events, "tool_result").every((event) => !("error" in event.result))).toBe(true);
    // 3 次：第 1 轮取快照前、解析新名字前、第 2 轮取快照前
    expect(settled).toBe(3);
  });

  it("名字在最新的快照里也对不上，就还是按未知动作报错", async () => {
    const { loop } = setup(
      [{ calls: [{ tool: "不存在的动作" }] }, { content: "换个说法" }],
      [{ id: "real" }],
    );
    await loop.run("随便做点什么");

    const tool = toolMessages(loop);
    expect(tool[0]!.content).toContain("ACTION_NOT_FOUND");
    expect(tool[0]!.content).toContain("real");
  });

  it("defaultSettle 不会挂住：一轮宏任务 + 一帧（有渲染环境）", async () => {
    await expect(defaultSettle()).resolves.toBeUndefined();
  });
});

/**
 * 上一轮见过、这一轮不可用的动作，不能报「未知动作」。
 *
 * 实测病症：模型刚做成功一个动作，页面状态变了、它从清单里消失，
 * 模型转头告诉用户「这个页面没有这个功能」。报错必须说清「存在 + 为什么」。
 */
describe("报错不能把「不可用」说成「不存在」", () => {
  it("还用上一轮见过的名字 → ACTION_UNAVAILABLE + 真实原因", async () => {
    let availability: Availability = true;
    const { loop } = setup(
      [
        { calls: [{ tool: "clear_completed" }] },
        { calls: [{ tool: "clear_completed" }] },
        { content: "没有了。" },
      ],
      [
        {
          id: "clear_completed",
          description: "清除已完成",
          available: () => availability,
          onRun: () => {
            // 清完就没得清了 —— 动作从清单里消失的经典场景
            availability = { available: false, reason: "列表里已经没有已完成的待办" };
          },
        },
      ],
    );

    await loop.run("把已完成的清掉");

    const second = toolMessages(loop)[1]!.content;
    expect(second).toContain("ACTION_UNAVAILABLE");
    expect(second).toContain("列表里已经没有已完成的待办");
    expect(second).not.toContain("未知动作");
    expect(second).not.toContain("ACTION_NOT_FOUND");
    // 有确切原因时不能再猜「多半被裁剪了」：那会把模型支使去滚动 / 搜索，而它该做的是别的
    expect(second).not.toContain("先调用探索动作");
  });

  it("从没见过的名字仍然是 ACTION_NOT_FOUND（不兜底）", async () => {
    const { loop } = setup(
      [{ calls: [{ tool: "delete_everything" }] }, { content: "做不到。" }],
      [{ id: "toggle_sort", description: "切换排序" }],
    );

    await loop.run("全删了");

    const message = toolMessages(loop)[0]!.content;
    expect(message).toContain("ACTION_NOT_FOUND");
    expect(message).toContain("当前可用动作");
  });
});

/**
 * 「人性化延迟」：**动作和动作之间**至少停多久。
 *
 * 015 的真实反馈：一次模型响应里「填备注 → 保存」两个动作只隔一帧，
 * 弹窗唰地开完又关，人根本看不清发生了什么 —— 同一批里的动作之间是没有任何等待的。
 *
 * 语义是「上一个动作**结束**之后，下一个动作至少等这么久再开始」：
 * 目的不是限速，而是让人看清刚刚发生了什么。
 */
describe("每步之间的最小间隔（minActionIntervalMs）", () => {
  /** 假时钟 + 假睡眠：断言「等了多久」，不真的等 */
  function pacing(minActionIntervalMs: number, actionCost: number, betweenActions = 0) {
    let clock = 0;
    const slept: number[] = [];
    return {
      slept,
      now: () => clock,
      async sleep(ms: number) {
        slept.push(ms);
        clock += ms;
      },
      /** 一轮动作执行本身耗时 */
      advance: (ms: number) => (clock += ms),
      /** 动作之间框架自己的开销（settle + 取快照） */
      settle: async () => {
        clock += betweenActions;
      },
      actionCost,
    };
  }

  function makeLoop(pacer: ReturnType<typeof pacing>) {
    const ran: string[] = [];
    const { loop } = setup(
      [
        { calls: [{ tool: "a" }, { tool: "b" }, { tool: "c" }] },
        { calls: [{ tool: "d" }] },
        { content: "完成" },
      ],
      [
        { id: "a", onRun: () => { ran.push("a"); pacer.advance(pacer.actionCost); } },
        { id: "b", onRun: () => { ran.push("b"); pacer.advance(pacer.actionCost); } },
        { id: "c", onRun: () => { ran.push("c"); pacer.advance(pacer.actionCost); } },
        { id: "d", onRun: () => { ran.push("d"); pacer.advance(pacer.actionCost); } },
      ],
      {
        minActionIntervalMs: 100,
        now: pacer.now,
        sleep: pacer.sleep,
        settle: pacer.settle,
        observe: async () => pacer.settle(),
      },
    );
    return { loop, ran };
  }

  it("同一个 run 的第一个动作不等（点了立刻有反应），之后每个动作前都等", async () => {
    const pacer = pacing(100, 0);
    const { loop, ran } = makeLoop(pacer);
    await loop.run("来一遍");

    expect(ran).toEqual(["a", "b", "c", "d"]);
    expect(pacer.slept).toEqual([100, 100, 100]);
  });

  it("是「最少间隔」而不是固定睡眠：中间已经花掉的时间算得进去", async () => {
    const pacer = pacing(100, 0, 30);
    const { loop } = makeLoop(pacer);
    await loop.run("来一遍");
    // 批内：动作自己的观察窗口（observe）算在动作里 → 每步补满 100；
    // 跨轮：取快照前还有一次 settle（30ms）→ 那一步只补 70。
    expect(pacer.slept).toEqual([100, 100, 70]);
  });

  it("动作本身很慢时不额外叠成越来越慢", async () => {
    const pacer = pacing(100, 400); // 每个动作自己耗时 400ms
    const { loop } = makeLoop(pacer);
    await loop.run("来一遍");
    // 停的还是「每步之间 100ms」，不会变成 500（否则长流程会越来越拖）
    expect(pacer.slept).toEqual([100, 100, 100]);
  });

  it("默认 0：完全不等（老行为一点没变）", async () => {
    const slept: number[] = [];
    const { loop } = setup(
      [{ calls: [{ tool: "a" }, { tool: "b" }] }, { content: "完成" }],
      [{ id: "a" }, { id: "b" }],
      { sleep: async (ms) => void slept.push(ms) },
    );
    await loop.run("来一遍");
    expect(slept).toEqual([]);
  });
});
