import { createPling } from "@plingjs/vanilla";
import { copyFor, quickPrompts, resolveDemoLocale, ticketFor } from "../../../shared/assistant-preferences/copy";
import "../../../shared/assistant-preferences/styles.css";

const locale = resolveDemoLocale();
const copy = copyFor(locale);
const ticket = ticketFor(locale);
const pling = createPling({
  ui: { locale: locale === "zh" ? "zh-CN" : "en-US" },
  agent: {
    profileStorageKey: copy.profileStorageKey.replace("example-support", "example-support-vanilla"),
    config: { limits: { maxTurns: 100 } },
  },
  onWarn: (message) => console.warn(message),
});

const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
}[char] ?? char));

const root = document.querySelector<HTMLElement>("#app");
if (!root) throw new Error("Missing #app mount point");
root.innerHTML = `
  <main class="preferences-case">
    <header class="preferences-case__hero">
      <p class="preferences-case__eyebrow">${escapeHtml(copy.eyebrow)}</p>
      <h1>${escapeHtml(copy.title)}</h1>
      <p class="preferences-case__description">${escapeHtml(copy.description)}</p>
    </header>
    <div class="preferences-case__grid">
      <div>
        <section class="preferences-case__card ticket-card" aria-labelledby="ticket-title">
          <header class="ticket-card__top"><h2 id="ticket-title">${escapeHtml(copy.ticketLabel)}</h2><span class="ticket-card__badge">${escapeHtml(ticket.id)}</span></header>
          <h3 class="ticket-card__subject">${escapeHtml(ticket.subject)}</h3>
          <p class="ticket-card__message">${escapeHtml(ticket.message)}</p>
          <dl class="ticket-facts">
            <div><dt>${escapeHtml(copy.planLabel)}</dt><dd>${escapeHtml(ticket.plan)}</dd></div>
            <div><dt>${escapeHtml(copy.paymentLabel)}</dt><dd>${escapeHtml(ticket.payment)}</dd></div>
            <div><dt>${escapeHtml(copy.usageLabel)}</dt><dd>${ticket.usedSessions}</dd></div>
            <div><dt>${escapeHtml(copy.refundLabel)}</dt><dd>${escapeHtml(ticket.refundStatus)}</dd></div>
          </dl>
        </section>
        <section class="preferences-case__card draft-card" aria-labelledby="draft-title">
          <div class="draft-card__head"><h2 id="draft-title">${escapeHtml(copy.draftLabel)}</h2><span class="draft-card__state">${escapeHtml(copy.notSent)}</span></div>
          <textarea class="reply-draft" aria-label="reply draft" placeholder="${escapeHtml(copy.draftPlaceholder)}"></textarea>
        </section>
      </div>
      <aside class="preferences-case__card setup-card">
        <h2>${escapeHtml(copy.setupTitle)}</h2>
        <ol class="setup-steps">${copy.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol>
        <section class="example-note"><h3>${escapeHtml(copy.memoryLabel)}</h3><p>${escapeHtml(copy.memoryText)}</p></section>
        <section class="example-note"><h3>${escapeHtml(copy.skillLabel)}</h3><p>${escapeHtml(copy.skillText)}</p></section>
        <p class="setup-card__foot">${escapeHtml(copy.prompt)}</p>
      </aside>
    </div>
  </main>`;

const ticketElement = root.querySelector<HTMLElement>(".ticket-card");
const replyElement = root.querySelector<HTMLTextAreaElement>(".reply-draft");
if (!ticketElement || !replyElement) throw new Error("Ticket or reply field is missing");

const offRecord = pling.record(ticketElement, {
  id: ticket.id,
  label: ticket.subject,
  fields: {
    subject: ticket.subject,
    message: ticket.message,
    plan: ticket.plan,
    payment: ticket.payment,
    usedSessions: ticket.usedSessions,
    refundStatus: ticket.refundStatus,
  },
});
const offReply = pling.tool(replyElement, {
  id: "reply_draft",
  action: "fill",
  desc: copy.draftLabel,
});
const dock = pling.dock({ title: copy.dockTitle, placeholder: copy.dockPlaceholder, quick: quickPrompts(locale) });

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    dock.destroy();
    offReply();
    offRecord();
    pling.destroy();
  });
}
