/**
 * `v-record`：把 `v-for` 的**一行**登记成「记录」（读得到的一等公民）。
 *
 * 两种写法（`PERCEPTION-01` §5 的 L1 / L2 思路，但**只有声明式，没有 DOM 兜底**）：
 *
 * ```vue
 * <!-- 傻瓜式：给这一行数据，id 取 data.id（或 data.key），其余字段就是可读字段 -->
 * <tr v-for="order in orders" :key="order.id" v-record="order">
 *
 * <!-- 灵活：主键不叫 id、只想暴露几个字段、或者要给模型一句说明 -->
 * <tr v-record="{ data: order, id: order.code, label: `订单 ${order.code}`,
 *                 fields: { 客户: order.customer, 金额: order.amount } }">
 * ```
 *
 * 为什么不做「自动从 DOM 文本里猜字段」（PERCEPTION-01 §6 分叉 1）：
 * 那是**读数据**，猜错了没有报错、只有幻觉（金额读成「¥3,200.00」、备注和状态串行），
 * 还可能把不该给模型看的东西读出去。动作不兜底是原则，数据更不该兜底。
 * 需要「零改动也能读」的场景，走 S2b：从行内动作的 id 形状里认出行的 **id**（不含字段）。
 */
import type { RecordDeclaration } from "@pageelf/core";
import { unref } from "vue";

/** `v-record` 的取值：一行数据，或「数据 + 主键 / 说明 / 字段」的完整写法 */
export type RecordValue =
  | Record<string, unknown>
  | {
      /** 这一行的业务数据 */
      data: Record<string, unknown>;
      /** 业务主键（默认取 `data.id`，其次 `data.key`） */
      id?: string | number;
      /** 面向模型的一句说明 */
      label?: string;
      /** 只暴露这几个字段（默认：`data` 去掉主键那一项） */
      fields?: Record<string, unknown>;
    };

/** 归一化之后的记录（还没有作用域） */
export interface NormalizedRecord {
  id: string;
  label?: string;
  fields: Record<string, unknown>;
}

/** 没有显式写 `id` 时，按这个顺序找主键 */
export const RECORD_ID_KEYS = ["id", "key"] as const;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 从数据里认出主键（字符串 / 有限数字；空串不算） */
function pickId(data: Record<string, unknown>): { key: string; id: string } | null {
  for (const key of RECORD_ID_KEYS) {
    const raw = data[key];
    if (typeof raw === "string" && raw.trim()) return { key, id: raw.trim() };
    if (typeof raw === "number" && Number.isFinite(raw)) return { key, id: String(raw) };
  }
  return null;
}

/** 去掉主键那一项之后的所有字段 */
function fieldsOf(data: Record<string, unknown>, skipKey: string | null): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(data)) {
    if (key === skipKey) continue;
    out[key] = data[key];
  }
  return out;
}

/**
 * 把 `v-record` 的取值归一化。**不抛异常**：声明不出来就返回 `problem`，
 * 由适配器在开发期告警 —— 一行读不出来不该把整页渲染搞崩。
 */
export function normalizeRecordValue(value: RecordValue | null | undefined): {
  record: NormalizedRecord | null;
  problem?: string;
} {
  if (!isPlainObject(value)) {
    return { record: null, problem: "v-record 需要一个对象（一般是 v-for 的那一行）" };
  }

  const isFull = "data" in value && isPlainObject(value.data);
  const data = isFull ? (value.data as Record<string, unknown>) : value;
  const declaredId = isFull ? (value as { id?: string | number }).id : undefined;
  const label = isFull ? (value as { label?: string }).label : undefined;
  const declaredFields = isFull ? (value as { fields?: Record<string, unknown> }).fields : undefined;

  const picked = pickId(data);
  const id = declaredId === undefined || declaredId === null ? picked?.id : String(declaredId).trim();
  if (!id) {
    return {
      record: null,
      problem:
        "v-record 没有主键：模型要靠它引用这一行。给数据加 id（或 key），或用 v-record=\"{ data, id }\" 指定主键",
    };
  }

  return {
    record: {
      id,
      ...(label === undefined ? {} : { label }),
      // 显式给了 fields 就用它；否则整行数据去掉主键那一项
      fields: declaredFields ?? fieldsOf(data, picked?.key ?? null),
    },
  };
}

/** 注册签名：只有这些变了才需要重新登记（字段内容是**实时读**的，不进签名） */
export function recordSignature(record: NormalizedRecord): string {
  return JSON.stringify([record.id, record.label]);
}

/**
 * 字段**实时读**：快照组装时才把值取出来。
 *
 * 两个理由：
 *   1. 一行的数据会变（勾选、改备注），登记一次就够了 —— 不必每渲染一次就注销重登记；
 *   2. Vue 的 `ref` 套在**普通对象**里不会被自动解包（只有顶层才会），直接读会把
 *      `{ __v_isRef: true, … }` 这种内部结构喂给模型 —— 这里顺手解掉。
 */
function liveFields(fields: Record<string, unknown>): () => Record<string, unknown> {
  return () => {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(fields)) out[key] = unref(fields[key]);
    return out;
  };
}

/** 供适配器直接登记：把归一化结果补上动态作用域解析与实时字段读取 */
export function toDeclaration(record: NormalizedRecord, resolveScope: () => string | undefined): RecordDeclaration {
  return { id: record.id, ...(record.label === undefined ? {} : { label: record.label }), fields: liveFields(record.fields), resolveScope };
}

/** 同一行、数据变了：只换字段读取，不动登记 */
export function rewireFields(declaration: RecordDeclaration, fields: Record<string, unknown>): void {
  declaration.fields = liveFields(fields);
}
