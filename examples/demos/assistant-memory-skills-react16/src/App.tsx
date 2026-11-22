import * as React from "react";
import { AgentDock, PlingRecord, PlingTool } from "@plingjs/react/legacy";
import { copyFor, ticketFor, type DemoLocale } from "../../../shared/assistant-preferences/copy";

interface AppProps { locale: DemoLocale; quick: readonly string[] }
interface AppState { reply: string }

export class App extends React.Component<AppProps, AppState> {
  state: AppState = { reply: "" };

  private readonly updateReply = (event: React.ChangeEvent<HTMLTextAreaElement>): void => {
    this.setState({ reply: event.currentTarget.value });
  };

  render(): React.ReactNode {
    const copy = copyFor(this.props.locale);
    const ticket = ticketFor(this.props.locale);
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

    return (
      <main className="preferences-case">
        <header className="preferences-case__hero">
          <p className="preferences-case__eyebrow">{copy.eyebrow}</p>
          <h1>{copy.title}</h1>
          <p className="preferences-case__description">{copy.description}</p>
        </header>
        <div className="preferences-case__grid">
          <div>
            <PlingRecord value={ticketRecord}>
              {(ref) => (
                <section ref={ref as React.Ref<HTMLElement>} className="preferences-case__card ticket-card" aria-labelledby="ticket-title">
                  <header className="ticket-card__top">
                    <h2 id="ticket-title">{copy.ticketLabel}</h2>
                    <span className="ticket-card__badge">{ticket.id}</span>
                  </header>
                  <h3 className="ticket-card__subject">{ticket.subject}</h3>
                  <p className="ticket-card__message">{ticket.message}</p>
                  <dl className="ticket-facts">
                    <div><dt>{copy.planLabel}</dt><dd>{ticket.plan}</dd></div>
                    <div><dt>{copy.paymentLabel}</dt><dd>{ticket.payment}</dd></div>
                    <div><dt>{copy.usageLabel}</dt><dd>{ticket.usedSessions}</dd></div>
                    <div><dt>{copy.refundLabel}</dt><dd>{ticket.refundStatus}</dd></div>
                  </dl>
                </section>
              )}
            </PlingRecord>
            <section className="preferences-case__card draft-card" aria-labelledby="draft-title">
              <div className="draft-card__head">
                <h2 id="draft-title">{copy.draftLabel}</h2>
                <span className="draft-card__state">{copy.notSent}</span>
              </div>
              <PlingTool options={{ id: "reply_draft", action: "fill", desc: copy.draftLabel }}>
                {(ref) => (
                  <textarea
                    ref={ref as React.Ref<HTMLTextAreaElement>}
                    value={this.state.reply}
                    onChange={this.updateReply}
                    placeholder={copy.draftPlaceholder}
                    aria-label="reply draft"
                  />
                )}
              </PlingTool>
            </section>
          </div>
          <aside className="preferences-case__card setup-card">
            <h2>{copy.setupTitle}</h2>
            <ol className="setup-steps">{copy.steps.map((step) => <li key={step}>{step}</li>)}</ol>
            <section className="example-note"><h3>{copy.memoryLabel}</h3><p>{copy.memoryText}</p></section>
            <section className="example-note"><h3>{copy.skillLabel}</h3><p>{copy.skillText}</p></section>
            <p className="setup-card__foot">{copy.prompt}</p>
          </aside>
        </div>
        <AgentDock title={copy.dockTitle} placeholder={copy.dockPlaceholder} quick={this.props.quick} />
      </main>
    );
  }
}
