export type TicketStatus = "open" | "progress" | "closed";
export type TicketPriority = "high" | "normal" | "low";

export interface Ticket {
  id: string;
  subject: string;
  customer: string;
  status: TicketStatus;
  priority: TicketPriority;
  updatedAt: string;
}

export const INITIAL_TICKETS: readonly Ticket[] = [
  {
    id: "T-1001",
    subject: "导出报表字段缺失",
    customer: "星海零售",
    status: "open",
    priority: "high",
    updatedAt: "10-21 09:20",
  },
  {
    id: "T-1002",
    subject: "登录后跳转空白页",
    customer: "明远科技",
    status: "progress",
    priority: "high",
    updatedAt: "10-21 09:05",
  },
  {
    id: "T-1003",
    subject: "发票抬头无法修改",
    customer: "青禾设计",
    status: "open",
    priority: "normal",
    updatedAt: "10-20 18:42",
  },
  {
    id: "T-1004",
    subject: "批量导入一直转圈",
    customer: "云杉物流",
    status: "open",
    priority: "normal",
    updatedAt: "10-20 16:31",
  },
  {
    id: "T-1005",
    subject: "账号权限申请未生效",
    customer: "北岸咨询",
    status: "progress",
    priority: "low",
    updatedAt: "10-20 14:08",
  },
];

export const cloneTickets = (): Ticket[] => INITIAL_TICKETS.map((ticket) => ({ ...ticket }));

export function statusLabel(status: TicketStatus): string {
  if (status === "open") return "待处理";
  if (status === "progress") return "处理中";
  return "已关闭";
}

export function priorityLabel(priority: TicketPriority): string {
  if (priority === "high") return "高";
  if (priority === "low") return "低";
  return "普通";
}
