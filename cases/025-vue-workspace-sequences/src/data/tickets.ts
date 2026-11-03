export type TicketColumn = "todo" | "doing" | "done";

export interface Attachment {
  name: string;
  size: number;
  uploaded: boolean;
}

export interface Ticket {
  id: string;
  title: string;
  customer: string;
  column: TicketColumn;
  amount: number;
  due?: string;
  attachments: Attachment[];
  archived: boolean;
  printed: number;
}

export const COLUMNS: readonly { id: TicketColumn; label: string }[] = [
  { id: "todo", label: "待处理" },
  { id: "doing", label: "处理中" },
  { id: "done", label: "已完成" },
];

export const COLUMN_LABEL: Record<TicketColumn, string> = {
  todo: "待处理",
  doing: "处理中",
  done: "已完成",
};

/** 日期选择器可选的年份 / 月份（字符串：原生 <select> 的值就是字符串） */
export const YEARS = ["2025", "2026", "2027"] as const;
export const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1));

/** 图表：近六个月金额（静态数据；动态选项给模型看「月份 + 金额」） */
export const MONTHLY = [
  { month: 7, label: "7 月", amount: 12800 },
  { month: 8, label: "8 月", amount: 18600 },
  { month: 9, label: "9 月", amount: 9200 },
  { month: 10, label: "10 月", amount: 24100 },
  { month: 11, label: "11 月", amount: 16700 },
  { month: 12, label: "12 月", amount: 20800 },
] as const;

export function makeTickets(): Ticket[] {
  return [
    {
      id: "T-1001",
      title: "登录页无法提交",
      customer: "ACME",
      column: "todo",
      amount: 12800,
      attachments: [],
      archived: false,
      printed: 0,
    },
    {
      id: "T-1002",
      title: "导出报表字段缺失",
      customer: "Globex",
      column: "todo",
      amount: 18600,
      attachments: [{ name: "log.txt", size: 2048, uploaded: true }],
      archived: false,
      printed: 0,
    },
    {
      id: "T-1003",
      title: "支付回调重复通知",
      customer: "Initech",
      column: "doing",
      amount: 9200,
      attachments: [],
      archived: false,
      printed: 0,
    },
    {
      id: "T-1004",
      title: "发票下载 404",
      customer: "Umbrella",
      column: "doing",
      amount: 24100,
      attachments: [],
      archived: false,
      printed: 0,
    },
    {
      id: "T-1005",
      title: "批量导入超时",
      customer: "Soylent",
      column: "done",
      amount: 16700,
      attachments: [],
      archived: false,
      printed: 0,
    },
  ];
}

/** 某年某月有多少天（month 是 1–12 的字符串或数字） */
export function daysInMonth(year: string | number, month: string | number): number {
  return new Date(Number(year), Number(month), 0).getDate();
}

export function dueText(ticket: Ticket): string {
  return ticket.due ?? "—";
}
