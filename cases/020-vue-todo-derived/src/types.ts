export type Priority = "high" | "normal" | "low";

export type Filter = "all" | "active" | "completed";

export interface Todo {
  id: string;
  text: string;
  done: boolean;
  priority: Priority;
  createdAt: number;
}

export const PRIORITY_LABEL: Record<Priority, string> = {
  high: "高",
  normal: "中",
  low: "低",
};

export const PRIORITY_OPTIONS: { value: Priority; label: string }[] = [
  { value: "high", label: "高优先级" },
  { value: "normal", label: "中优先级" },
  { value: "low", label: "低优先级" },
];

export const FILTER_OPTIONS: { value: Filter; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "active", label: "未完成" },
  { value: "completed", label: "已完成" },
];
