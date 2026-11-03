import type { VanillaPling } from "@plingjs/vanilla";

interface Notice {
  id: string;
  text: string;
}

export function mountVanillaIsland(host: HTMLElement, pling: VanillaPling): () => void {
  let seq = 2;
  let notices: Notice[] = [
    { id: "n1", text: "今晚 20:00 发布窗口" },
    { id: "n2", text: "客服队列已清空" },
  ];

  host.innerHTML = `
    <section class="island island--vanilla" data-island="vanilla">
      <header class="island__head">
        <span class="badge badge--vanilla">Vanilla</span>
        <h2>运营通知</h2>
      </header>
      <div class="composer">
        <input data-notice-input aria-label="新通知" placeholder="写一条通知" />
        <button data-notice-add>发布</button>
      </div>
      <ul class="rows" data-notice-list></ul>
    </section>
  `;

  const section = host.querySelector<HTMLElement>("[data-island='vanilla']")!;
  const input = host.querySelector<HTMLInputElement>("[data-notice-input]")!;
  const add = host.querySelector<HTMLButtonElement>("[data-notice-add]")!;
  const list = host.querySelector<HTMLUListElement>("[data-notice-list]")!;

  pling.scope(section, {
    id: "vanilla-notices",
    label: "原生 JS 通知",
    description: "原生 DOM 岛里的运营通知，和 Vue / React 共用同一个页面 Agent",
    role: "list",
  });
  pling.tool(input, {
    id: "vanilla_notice_text",
    desc: "填写原生 JS 通知输入框",
    action: "fill",
    params: [{ name: "text", label: "通知内容" }],
  });
  pling.tool(add, {
    id: "vanilla_notice_add",
    desc: "发布输入框里的运营通知",
    available: () => (input.value.trim() ? true : "输入框为空，先填写通知"),
  });

  let rowUnbinds: Array<() => void> = [];
  const render = (): void => {
    for (const unbind of rowUnbinds.splice(0)) unbind();
    list.replaceChildren();
    for (const notice of notices) {
      const row = document.createElement("li");
      row.className = "row";
      row.dataset.noticeId = notice.id;
      const text = document.createElement("span");
      text.className = "row__text";
      text.textContent = notice.text;
      const dismiss = document.createElement("button");
      dismiss.className = "row__danger";
      dismiss.textContent = "移除";
      dismiss.addEventListener("click", () => remove(notice.id));
      row.append(text, dismiss);
      list.append(row);
      rowUnbinds.push(pling.record(row, { data: notice, label: `通知：${notice.text}` }));
      rowUnbinds.push(
        pling.tool(dismiss, {
          id: `vanilla_notice_dismiss@${notice.id}`,
          desc: `移除运营通知「${notice.text}」`,
          kind: "danger",
        }),
      );
    }
  };

  const addNotice = (): void => {
    const text = input.value.trim();
    if (!text) return;
    notices.push({ id: `n${++seq}`, text });
    input.value = "";
    render();
  };
  const remove = (id: string): void => {
    notices = notices.filter((notice) => notice.id !== id);
    render();
  };

  add.addEventListener("click", addNotice);
  render();

  return () => {
    add.removeEventListener("click", addNotice);
    for (const unbind of rowUnbinds.splice(0)) unbind();
    host.replaceChildren();
  };
}
