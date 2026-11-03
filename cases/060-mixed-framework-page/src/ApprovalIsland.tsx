import { useState } from "react";
import { usePlingRecord, usePlingScope, usePlingTool } from "@plingjs/react";

interface Approval {
  id: string;
  title: string;
  amount: string;
  status: "pending" | "approved" | "rejected";
}

const INITIAL: Approval[] = [
  { id: "r1", title: "差旅报销", amount: "¥1,280", status: "pending" },
  { id: "r2", title: "采购申请", amount: "¥8,600", status: "pending" },
];

export function ApprovalIsland() {
  const [items, setItems] = useState(INITIAL);
  const scope = usePlingScope<HTMLElement>({
    id: "react-approvals",
    label: "React 审批",
    description: "React 岛内的审批队列，状态只存在 React 本地 state",
    role: "list",
  });

  const decide = (id: string, status: "approved" | "rejected"): void => {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, status } : item)));
  };

  return (
    <section className="island island--react" data-island="react" ref={scope}>
      <header className="island__head">
        <span className="badge badge--react">React</span>
        <h2>待审批</h2>
      </header>
      <ul className="rows">
        {items.map((item) => (
          <ApprovalRow key={item.id} item={item} onDecide={decide} />
        ))}
      </ul>
    </section>
  );
}

function ApprovalRow({
  item,
  onDecide,
}: {
  item: Approval;
  onDecide: (id: string, status: "approved" | "rejected") => void;
}) {
  const record = usePlingRecord<HTMLLIElement>({
    data: item,
    label: `审批：${item.title}`,
  });
  const pending = item.status === "pending";
  const reason = () => (pending ? true : `这条审批已经${item.status === "approved" ? "通过" : "驳回"}`);
  const approve = usePlingTool<HTMLButtonElement>({
    id: `react_approve@${item.id}`,
    desc: `批准「${item.title}」`,
    available: reason,
  });
  const reject = usePlingTool<HTMLButtonElement>({
    id: `react_reject@${item.id}`,
    desc: `驳回「${item.title}」`,
    kind: "danger",
    available: reason,
  });
  const statusText = item.status === "pending" ? "待处理" : item.status === "approved" ? "已通过" : "已驳回";

  return (
    <li className="row" data-approval-id={item.id} ref={record}>
      <div className="row__main">
        <span className="row__text">
          {item.title}
          <small>{item.amount}</small>
        </span>
        <span className={`pill pill--${item.status}`} data-approval-status>
          {statusText}
        </span>
      </div>
      <div className="row__actions">
        <button ref={approve} disabled={!pending} onClick={() => onDecide(item.id, "approved")}>
          批准
        </button>
        <button className="row__danger" ref={reject} disabled={!pending} onClick={() => onDecide(item.id, "rejected")}>
          驳回
        </button>
      </div>
    </li>
  );
}
