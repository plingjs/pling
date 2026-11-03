/**
 * 脚本模型（replay）的「参数化」：把用户这句话里的目标替换进写死的脚本。
 *
 * 为什么需要它：replay 模型读不懂语义，脚本里写死的是 `SO-1002`、写死的备注文本。
 * 用户说「SO-1042 备注改为 约吃饭」，脚本却去改 SO-1002 的写死备注 —— **说 A 做 B，
 * 比做不到更糟**。真模型（M2）靠页面上下文自己挑 id 和文本，这一层就该删掉。
 *
 * 单独放在这个文件里，是为了让它**可测**（`test/demo-args.test.ts`）。
 */
import type { ReplayTurn } from "@plingjs/agent";

/** 输入里提到的订单号（`SO-1001` 这种） */
export const ORDER_ID = /SO-\d+/i;

export function orderIdIn(text: string): string | null {
  return text.match(ORDER_ID)?.[0]?.toUpperCase() ?? null;
}

/**
 * 输入里提到的备注文本。两种说法最常见：
 *   1 带引号：「约吃饭」/“约吃饭”/`约吃饭` —— 引号里就是原话；
 *   2 直白：备注改为约吃饭 / 备注改成 X / 备注：X。
 * 两个都没有就返回 null（不动脚本）。
 */
export function noteIn(text: string): string | null {
  const quoted = text.match(/[「“"'`]([^」”"'`]+)[」”"'`]/);
  if (quoted?.[1]?.trim()) return quoted[1].trim();

  const plain = text.match(/备注\s*(?:就|先)?\s*(?:改|写|设|换)?\s*(?:为|成|是|：|:)\s*(.+)$/);
  return plain?.[1]?.trim() || null;
}

/** 把脚本里写死的订单号换成用户说的那个（话术、工具名、参数一起换） */
export function retarget(turns: readonly ReplayTurn[], orderId: string): ReplayTurn[] {
  const swap = (value: string): string => value.replace(/SO-\d+/gi, orderId);
  return turns.map((turn) => ({
    ...(turn.content === undefined ? {} : { content: swap(turn.content) }),
    ...(turn.calls === undefined
      ? {}
      : {
          calls: turn.calls.map((call) => ({
            ...call,
            tool: swap(call.tool),
            ...(call.args === undefined
              ? {}
              : { args: JSON.parse(swap(JSON.stringify(call.args))) as Record<string, unknown> }),
          })),
        }),
  }));
}

/**
 * 把脚本里写死的备注文本换成用户说的那句。
 *
 * 023 起它按**值**替换，不再按工具名判断：以前只认 `dialog_note` 的 `text`，
 * 而复合动作是把备注放在自己的调用参数里的（`fill_note { orderId, note }`）——
 * 照旧只认工具名的话，「改成 约吃饭」就会被替换失败，脚本会去改那条写死的备注
 * （说 A 做 B，比做不到更糟）。
 */
export function withNote(turns: readonly ReplayTurn[], note: string): ReplayTurn[] {
  const swapValue = (value: unknown): unknown => (value === DEFAULT_NOTE ? note : value);
  return turns.map((turn) => ({
    ...(turn.content === undefined ? {} : { content: turn.content.split(DEFAULT_NOTE).join(note) }),
    ...(turn.calls === undefined
      ? {}
      : {
          calls: turn.calls.map((call) =>
            call.args === undefined
              ? call
              : {
                  ...call,
                  args: Object.fromEntries(
                    Object.entries(call.args).map(([key, value]) => [key, swapValue(value)]),
                  ),
                },
          ),
        }),
  }));
}

/** 脚本里写死的备注文本（`withNote` 要替换的锚点，也是默认值） */
export const DEFAULT_NOTE = "重要客户，优先处理";

/** 一句话里的目标全都替换进来：订单号 + 备注文本 */
export function applyInput(turns: readonly ReplayTurn[], input: string): ReplayTurn[] {
  let next: readonly ReplayTurn[] = turns;
  const orderId = orderIdIn(input);
  if (orderId) next = retarget(next, orderId);
  const note = noteIn(input);
  if (note) next = withNote(next, note);
  return [...next];
}
