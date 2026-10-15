export interface ToolParam {
  name: string;
  label?: string;
  type?: "text" | "number" | "select";
  /** 静态选项，或一个动态函数（如随列表变化） */
  options?: string[] | (() => string[]);
  placeholder?: string;
}

export interface ToolMeta {
  id: string;
  description: string;
  params?: ToolParam[];
}

export interface ToolCall {
  id: string;
  args: unknown[];
  /** ui = 用户点左栏按钮；panel = 点右栏工具按钮 */
  source: "ui" | "panel";
}
