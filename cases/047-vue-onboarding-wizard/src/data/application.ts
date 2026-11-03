export const APPLICATION_ID = "APP-2047";

export type ApplicationStatus = "draft" | "submitted" | "withdrawn";
export type WizardStep = 1 | 2 | 3;
export type TabName = "form" | "history";

export interface Industry {
  id: string;
  name: string;
  code: string;
}

export const INDUSTRIES: readonly Industry[] = [
  { id: "manufacturing", name: "制造业", code: "C" },
  { id: "software", name: "软件与信息服务", code: "I" },
  { id: "logistics", name: "物流与供应链", code: "G" },
  { id: "retail", name: "批发与零售", code: "F" },
  { id: "finance", name: "金融服务", code: "J" },
];

export interface Approver {
  id: string;
  name: string;
  role: string;
}

export const DEFAULT_APPROVERS: readonly Approver[] = [
  { id: "finance", name: "林财务", role: "财务审核" },
  { id: "legal", name: "周法务", role: "法务审核" },
  { id: "owner", name: "陈负责人", role: "业务负责人" },
];

export interface UploadedDocument {
  fileName: string;
  sizeKb: number;
}

export interface Application {
  id: string;
  status: ApplicationStatus;
  step: WizardStep;
  tab: TabName;
  companyName: string;
  industryId: string;
  employees: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  license: UploadedDocument | null;
  authorization: UploadedDocument | null;
  approvers: Approver[];
  submittedAt: string | null;
}

export function makeApplication(): Application {
  return {
    id: APPLICATION_ID,
    status: "draft",
    step: 1,
    tab: "form",
    companyName: "",
    industryId: "",
    employees: "",
    contactName: "",
    contactEmail: "",
    contactPhone: "",
    license: null,
    authorization: null,
    approvers: [...DEFAULT_APPROVERS],
    submittedAt: null,
  };
}

export function industryOf(id: string): Industry | undefined {
  return INDUSTRIES.find((industry) => industry.id === id);
}

export function approverLabel(approver: Approver): string {
  return `${approver.name}（${approver.role}）`;
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export function isValidPhone(value: string): boolean {
  return /^1\d{10}$/.test(value.trim());
}

export function nowText(): string {
  return new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date());
}
