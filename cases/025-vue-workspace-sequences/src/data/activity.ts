import { reactive } from "vue";

/** 业务侧自己的审计（demo 用）：agent 每执行一个动作就记一条 */
export interface ActivityEntry {
  seq: number;
  id: string;
  ok: boolean;
  detail: string;
}

let seq = 0;

export const activity = reactive<ActivityEntry[]>([]);

export function recordActivity(id: string, ok: boolean, detail = "ok"): void {
  activity.unshift({ seq: ++seq, id, ok, detail });
  if (activity.length > 30) activity.length = 30;
}
