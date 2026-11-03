import { reactive } from "vue";

/** 业务页面侧的操作日志（演示用）：让 agent 做过的事对人也可见 */
export interface ActivityEntry {
  seq: number;
  id: string;
  ok: boolean;
  detail: string;
}

export const activity = reactive<ActivityEntry[]>([]);
let seq = 0;

export function recordActivity(id: string, ok: boolean, detail: string): void {
  activity.unshift({ seq: ++seq, id, ok, detail });
  if (activity.length > 60) activity.pop();
}
