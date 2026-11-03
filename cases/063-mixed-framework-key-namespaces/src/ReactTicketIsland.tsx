import { useState } from "react";
import { usePlingRecord, usePlingScope, usePlingState, usePlingTool } from "@plingjs/react";

interface Ticket {
  id: string;
  text: string;
}

function TicketRow({ ticket }: { ticket: Ticket }) {
  const row = usePlingRecord<HTMLLIElement>(ticket);
  return (
    <li className="row" ref={row}>
      <span className="row__text">{ticket.text}</span>
    </li>
  );
}

export function ReactTicketIsland() {
  const [draft, setDraft] = useState("");
  const [tickets, setTickets] = useState<Ticket[]>([]);
  usePlingState(
    "summary",
    () => ({ total: tickets.length, last: tickets[tickets.length - 1]?.text ?? null }),
    { description: "React 岛当前的工单条数与最后一条内容" },
  );
  const scope = usePlingScope<HTMLElement>({
    id: "inbox",
    label: "React 工单",
    description: "三岛都使用局部区域 id inbox",
    role: "form",
  });

  const draftTool = usePlingTool<HTMLInputElement>({
    id: "draft",
    desc: "填写 React 岛的工单内容",
    action: "fill",
    params: [{ name: "text", label: "工单内容" }],
  });

  const submitTool = usePlingTool<HTMLButtonElement>({
    id: "submit",
    desc: "提交 React 岛输入框里的工单",
    available: () => (draft.trim() ? true : "输入框为空，先填写工单"),
  });

  const submit = (): void => {
    const text = draft.trim();
    if (!text) return;
    setTickets((current) => [...current, { id: `item-${current.length + 1}`, text }]);
    setDraft("");
  };

  return (
    <section className="island island--react" data-island="react" ref={scope}>
      <header className="island__head">
        <span className="badge badge--react">React</span>
        <h2>IT 工单</h2>
      </header>

      <div className="composer">
        <input
          ref={draftTool}
          value={draft}
          aria-label="React 工单"
          placeholder="描述一个问题"
          onChange={(event) => setDraft(event.target.value)}
          data-react-input
        />
        <button ref={submitTool} disabled={!draft.trim()} onClick={submit} data-react-submit>
          提交
        </button>
      </div>

      <ul className="rows" data-react-tickets>
        {tickets.map((ticket) => <TicketRow key={ticket.id} ticket={ticket} />)}
      </ul>
    </section>
  );
}
