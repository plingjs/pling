import type { VanillaPling } from "@plingjs/vanilla";

interface Notice {
  id: string;
  text: string;
}

export function mountVanillaIsland(host: HTMLElement, pling: VanillaPling): () => void {
  host.innerHTML = `
    <section class="island island--vanilla" data-island="vanilla">
      <header class="island__head">
        <span class="badge badge--vanilla">Vanilla JS</span>
        <h2>运营通知</h2>
      </header>
      <div class="composer">
        <input aria-label="原生通知" placeholder="写一条通知" data-vanilla-input />
        <button data-vanilla-submit>发布</button>
      </div>
      <ul class="rows" data-vanilla-notices></ul>
    </section>
  `;

  const root = host.querySelector<HTMLElement>("[data-island='vanilla']")!;
  const input = host.querySelector<HTMLInputElement>("[data-vanilla-input]")!;
  const submitButton = host.querySelector<HTMLButtonElement>("[data-vanilla-submit]")!;
  const list = host.querySelector<HTMLUListElement>("[data-vanilla-notices]")!;
  let notices: Notice[] = [];
  let seq = 0;
  let rowUnbinds: Array<() => void> = [];

  const render = (): void => {
    for (const unbind of rowUnbinds) unbind();
    rowUnbinds = [];
    list.replaceChildren();
    for (const notice of notices) {
      const row = document.createElement("li");
      row.className = "row";
      row.dataset.noticeId = notice.id;
      const text = document.createElement("span");
      text.className = "row__text";
      text.textContent = notice.text;
      row.append(text);
      list.append(row);
      rowUnbinds.push(pling.record(row, notice));
    }
  };

  const submit = (): void => {
    const text = input.value.trim();
    if (!text) return;
    notices = [...notices, { id: `item-${++seq}`, text }];
    input.value = "";
    render();
  };

  const offScope = pling.scope(root, {
    id: "inbox",
    label: "原生通知",
    description: "三岛都使用局部区域 id inbox",
    role: "form",
  });
  const offState = pling.state(
    "summary",
    () => ({ total: notices.length, last: notices[notices.length - 1]?.text ?? null }),
    { description: "原生 JS 岛当前的通知条数与最后一条内容" },
  );
  const offDraft = pling.tool(input, {
    id: "draft",
    desc: "填写原生 JS 岛的通知内容",
    action: "fill",
    params: [{ name: "text", label: "通知内容" }],
  });
  const offSubmit = pling.tool(submitButton, {
    id: "submit",
    desc: "发布原生 JS 岛输入框里的通知",
    available: () => (input.value.trim() ? true : "输入框为空，先填写通知"),
  });

  submitButton.addEventListener("click", submit);
  render();

  return () => {
    submitButton.removeEventListener("click", submit);
    for (const unbind of rowUnbinds) unbind();
    rowUnbinds = [];
    offState();
    offSubmit();
    offDraft();
    offScope();
    host.replaceChildren();
  };
}
