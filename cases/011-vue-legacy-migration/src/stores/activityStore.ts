import { defineStore } from "pinia";
import { ref } from "vue";

export interface ActivityEntry {
  seq: number;
  id: string;
  ok: boolean;
  detail: string;
}

/** 页面上的「最近操作」列表：人和 agent 动过什么，都在这里留痕 */
export const useActivityStore = defineStore("activity", () => {
  const entries = ref<ActivityEntry[]>([]);
  let seq = 0;

  function record(id: string, ok: boolean, detail: string): void {
    entries.value.unshift({ seq: ++seq, id, ok, detail });
    if (entries.value.length > 60) entries.value.pop();
  }

  return { entries, record };
});
