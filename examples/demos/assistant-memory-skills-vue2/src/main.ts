import { Vue, createPling } from "./vue2-runtime";
import { copyFor, quickPrompts, resolveDemoLocale, ticketFor } from "../../../shared/assistant-preferences/copy";
import "../../../shared/assistant-preferences/styles.css";

const locale = resolveDemoLocale();
const copy = copyFor(locale);
const ticket = ticketFor(locale);
const pling = createPling({
  ui: { locale: locale === "zh" ? "zh-CN" : "en-US" },
  agent: {
    profileStorageKey: copy.profileStorageKey.replace("example-support", "example-support-vue2"),
    config: { limits: { maxTurns: 100 } },
  },
  onWarn: (message: string) => console.warn(message),
});

Vue.use(pling.plugin);

const Page = Vue.extend({
  data() {
    return { reply: "" };
  },
  render(h: any) {
    const ticketRecord = {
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
    };
    return h("main", { class: "preferences-case" }, [
      h("header", { class: "preferences-case__hero" }, [
        h("p", { class: "preferences-case__eyebrow" }, copy.eyebrow),
        h("h1", null, copy.title),
        h("p", { class: "preferences-case__description" }, copy.description),
      ]),
      h("div", { class: "preferences-case__grid" }, [
        h("div", [
          h("section", {
            class: "preferences-case__card ticket-card",
            attrs: { "aria-labelledby": "ticket-title" },
            directives: [{ name: "record", value: { data: ticketRecord, label: ticket.subject } }],
          }, [
            h("header", { class: "ticket-card__top" }, [
              h("h2", { attrs: { id: "ticket-title" } }, copy.ticketLabel),
              h("span", { class: "ticket-card__badge" }, ticket.id),
            ]),
            h("h3", { class: "ticket-card__subject" }, ticket.subject),
            h("p", { class: "ticket-card__message" }, ticket.message),
            h("dl", { class: "ticket-facts" }, [
              [copy.planLabel, ticket.plan],
              [copy.paymentLabel, ticket.payment],
              [copy.usageLabel, String(ticket.usedSessions)],
              [copy.refundLabel, ticket.refundStatus],
            ].map(([label, value]) => h("div", [h("dt", null, label), h("dd", null, value)]))),
          ]),
          h("section", { class: "preferences-case__card draft-card", attrs: { "aria-labelledby": "draft-title" } }, [
            h("div", { class: "draft-card__head" }, [
              h("h2", { attrs: { id: "draft-title" } }, copy.draftLabel),
              h("span", { class: "draft-card__state" }, copy.notSent),
            ]),
            h("textarea", {
              class: "reply-draft",
              attrs: { "aria-label": "reply draft", placeholder: copy.draftPlaceholder },
              domProps: { value: this.reply },
              on: { input: (event: Event) => { this.reply = (event.target as HTMLTextAreaElement).value; } },
              directives: [{ name: "tool", value: { id: "reply_draft", action: "fill", desc: copy.draftLabel } }],
            }),
          ]),
        ]),
        h("aside", { class: "preferences-case__card setup-card" }, [
          h("h2", null, copy.setupTitle),
          h("ol", { class: "setup-steps" }, copy.steps.map((step) => h("li", null, step))),
          h("section", { class: "example-note" }, [h("h3", null, copy.memoryLabel), h("p", null, copy.memoryText)]),
          h("section", { class: "example-note" }, [h("h3", null, copy.skillLabel), h("p", null, copy.skillText)]),
          h("p", { class: "setup-card__foot" }, copy.prompt),
        ]),
      ]),
    ]);
  },
});

const root = document.querySelector<HTMLElement>("#app");
if (!root) throw new Error("Missing #app mount point");
const app = new Vue({ render: (h) => h(Page) }).$mount(root);
const dock = pling.dock({ title: copy.dockTitle, placeholder: copy.dockPlaceholder, quick: quickPrompts(locale) });

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    dock.destroy();
    app.$destroy();
    pling.destroy();
  });
}
