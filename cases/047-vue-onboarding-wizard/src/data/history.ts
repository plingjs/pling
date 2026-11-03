import { reactive } from "vue";
import { nowText } from "./application";

export interface HistoryEntry {
  seq: number;
  at: string;
  text: string;
}

export const history = reactive<HistoryEntry[]>([]);
let seq = 0;

export function recordHistory(text: string): void {
  history.unshift({ seq: ++seq, at: nowText(), text });
}

export function resetHistory(): void {
  history.splice(0, history.length);
  seq = 0;
}
