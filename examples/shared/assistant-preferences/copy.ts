export type DemoLocale = "en" | "zh";

export function resolveDemoLocale(): DemoLocale {
  return new URLSearchParams(window.location.search).get("lang")?.toLowerCase().startsWith("zh") ? "zh" : "en";
}

export interface Ticket {
  id: string;
  subject: string;
  message: string;
  plan: string;
  payment: string;
  usedSessions: number;
  refundStatus: string;
}

const COPY = {
  en: {
    eyebrow: "Personal context · Example 01",
    title: "Draft a customer reply in your own style",
    description: "Set a preference and a reusable support procedure in the assistant. Ask it to draft a reply using the current ticket.",
    ticketLabel: "Current ticket",
    ticketSubject: "Cancel a plan and request a refund",
    ticketMessage: "I bought a monthly class card yesterday, but I need to travel. I have not attended any classes. Can I get a refund?",
    planLabel: "Plan",
    plan: "Monthly class card",
    paymentLabel: "Payment",
    payment: "Paid yesterday",
    usageLabel: "Sessions used",
    refundLabel: "Refund status",
    refundStatus: "Not reviewed",
    draftLabel: "Reply draft",
    draftPlaceholder: "Ask Pling to draft a reply. Review it before using it.",
    notSent: "Draft only · Nothing is sent or refunded by this example.",
    setupTitle: "Try it in the assistant",
    steps: [
      "Open Personal settings in the chat panel.",
      "Enable Memory and leave automatic capture on.",
      "Send: ‘Remember that I prefer concise, warm replies.’ The note is saved locally; ordinary chat is not.",
      "Add a refund skill and keywords such as refund and cancellation. Edits save automatically.",
      "Return to chat and ask Pling to draft a reply for the current ticket.",
    ],
    memoryLabel: "Example memory",
    memoryText: "Use concise, warm English. Do not promise an outcome before checking the account.",
    skillLabel: "Example skill",
    skillText: "For refund requests, check the plan, payment, and usage shown on the page. If a policy or fact is missing, ask before making a promise. Draft a reply for review; do not claim a refund is complete.",
    prompt: "Using my memory and refund skill, draft a reply to the current ticket. Do not issue a refund.",
    emptyState: "Your draft will appear here.",
    dockTitle: "Support assistant",
    dockPlaceholder: "Ask about this ticket…",
    quickPrompt: "Draft a reply using my memory and refund skill",
    profileStorageKey: "pling:assistant-preferences:example-support-en",
  },
  zh: {
    eyebrow: "个人上下文 · 案例 01",
    title: "按自己的习惯起草客服回复",
    description: "在助手面板里设置个人偏好和可复用的客服流程，再让 Pling 根据当前工单起草回复。",
    ticketLabel: "当前工单",
    ticketSubject: "申请取消课程卡并退款",
    ticketMessage: "我昨天买了月卡，但临时要出差，还没有上过课，可以帮我退款吗？",
    planLabel: "课程卡",
    plan: "月度课程卡",
    paymentLabel: "付款情况",
    payment: "昨天已付款",
    usageLabel: "已使用课次",
    refundLabel: "退款状态",
    refundStatus: "尚未审核",
    draftLabel: "回复草稿",
    draftPlaceholder: "让 Pling 起草回复。使用前请先检查。",
    notSent: "仅生成草稿 · 本案例不会发送消息或执行退款。",
    setupTitle: "在助手面板里试一遍",
    steps: [
      "打开聊天面板中的“个人设置”。",
      "启用“记忆”，自动保存开关保持开启。",
      "在聊天里发送：“记住我喜欢简洁、友好的回复。”内容会自动保存在本机；普通聊天不会被保存成记忆。",
      "添加退款处理 Skill，写下核对步骤，并设置“退款”“取消”等关键词。修改会自动保存。",
      "回到聊天，要求 Pling 根据当前工单起草回复。",
    ],
    memoryLabel: "记忆示例",
    memoryText: "请用简洁、友好、自然的中文回复。没有核实前，不要承诺处理结果。",
    skillLabel: "Skill 示例",
    skillText: "处理退款咨询时，先核对页面上的课程卡、付款情况和已使用课次。缺少退款规则或必要信息时，先询问，不要猜测。只起草回复供我检查，不要说退款已经完成。",
    prompt: "按我的记忆和退款处理 Skill，根据当前工单起草回复。不要执行退款。",
    emptyState: "起草后的回复会显示在这里。",
    dockTitle: "客服助手",
    dockPlaceholder: "询问当前工单……",
    quickPrompt: "按我的记忆和退款 Skill 起草回复",
    profileStorageKey: "pling:assistant-preferences:example-support-zh",
  },
} as const;

export function copyFor(locale: DemoLocale) {
  return COPY[locale];
}

export function ticketFor(locale: DemoLocale): Ticket {
  const copy = COPY[locale];
  return {
    id: "ticket-1042",
    subject: copy.ticketSubject,
    message: copy.ticketMessage,
    plan: copy.plan,
    payment: copy.payment,
    usedSessions: 0,
    refundStatus: copy.refundStatus,
  };
}

export function quickPrompts(locale: DemoLocale): readonly string[] {
  const copy = COPY[locale];
  return [copy.prompt];
}
