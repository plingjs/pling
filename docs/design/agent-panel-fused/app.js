const concepts = {
  plain: {
    number: "01 / DEFAULT · FUSED",
    title: "素白",
    summary: "最接近参考：干净、克制，不把面板做成另一个品牌。",
    noteTitle: "先把聊天做得像聊天",
    note: "顶部只保留视图切换和三个操作；推荐任务进入空会话；消息以“我”和“Pling”为两个主体，不再叠加多层卡片。",
  },
  paper: {
    number: "02 / FUSED",
    title: "宣纸",
    summary: "低装饰、编辑化排版，更像工作记录，而不是聊天工具。",
    noteTitle: "让操作记录有阅读感",
    note: "用留白、细线和衬线标题建立层级；消息不套气泡，任务与运行记录仍然清楚可辨。",
  },
  mist: {
    number: "03 / FUSED",
    title: "雾蓝",
    summary: "更紧凑的企业工作台气质，信息密度高但不显拥挤。",
    noteTitle: "兼顾密度与秩序",
    note: "浅蓝灰作为页面分区，控件更紧凑；适合长时间处理记录、审批和运行检查的后台。",
  },
};

const validConcept = new Set(Object.keys(concepts));
const validChat = new Set(["empty", "active"]);
const validTask = new Set(["active", "approval", "done"]);
const validView = new Set(["chat", "run"]);
const params = new URLSearchParams(window.location.search);

const state = {
  concept: validConcept.has(params.get("concept")) ? params.get("concept") : "plain",
  chat: validChat.has(params.get("chat")) ? params.get("chat") : "empty",
  task: validTask.has(params.get("state")) ? params.get("state") : "active",
  view: validView.has(params.get("view")) ? params.get("view") : "chat",
  menu: params.get("menu") === "1",
  debug: params.get("debug") === "1",
  collapsed: params.get("collapsed") === "1",
};

const root = document.documentElement;
const fusedApp = document.querySelector(".fused-app");
const panel = document.querySelector(".agent-panel");
const panelBody = document.querySelector(".panel-body");
const chatScroll = document.querySelector("#chatScroll");
const taskToggle = document.querySelector("[data-task-toggle]");
const taskMenu = document.querySelector("[data-task-menu]");
const textarea = document.querySelector(".composer-shell textarea");
const runView = document.querySelector('[data-panel-view="run"]');
const debugDetail = document.querySelector("[data-debug-detail]");
const debugToggle = document.querySelector("[data-debug-toggle]");
const taskCard = document.querySelector(".task-card");
const taskSteps = [...document.querySelectorAll(".task-steps li")];

const conceptNumber = document.querySelector("#conceptNumber");
const conceptTitle = document.querySelector("#conceptTitle");
const conceptSummary = document.querySelector("#conceptSummary");
const conceptNoteTitle = document.querySelector("#conceptNoteTitle");
const conceptNote = document.querySelector("#conceptNote");

function setPressed(groupSelector, attribute, value) {
  document.querySelectorAll(groupSelector).forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset[attribute] === value));
  });
}

function updateUrl() {
  const next = new URLSearchParams();
  next.set("concept", state.concept);
  next.set("chat", state.chat);
  next.set("state", state.task);
  next.set("view", state.view);
  if (state.menu) next.set("menu", "1");
  if (state.debug) next.set("debug", "1");
  if (state.collapsed) next.set("collapsed", "1");
  window.history.replaceState(null, "", `${window.location.pathname}?${next.toString()}`);
}

function syncConcept() {
  const concept = concepts[state.concept];
  root.dataset.concept = state.concept;
  setPressed("[data-concept-choice]", "conceptChoice", state.concept);
  conceptNumber.textContent = concept.number;
  conceptTitle.textContent = concept.title;
  conceptSummary.textContent = concept.summary;
  conceptNoteTitle.textContent = concept.noteTitle;
  conceptNote.textContent = concept.note;
}

function syncChatState() {
  setPressed("[data-chat-choice]", "chatChoice", state.chat);
  setPressed("[data-state-choice]", "stateChoice", state.task);
  panelBody.dataset.chat = state.chat;
  panel.dataset.taskState = state.task;

  const runStatus = document.querySelector(".run-live");
  const taskStateLabel = document.querySelector("[data-task-state-label]");
  const taskSubtitle = document.querySelector("[data-task-subtitle]");
  const taskProgress = document.querySelector(".task-progress > span");
  const stepTitle = document.querySelector("[data-step-title]");
  const stepCopy = document.querySelector("[data-step-copy]");
  if (runStatus) {
    runStatus.textContent = state.task === "done" ? "已完成" : state.task === "approval" ? "等待确认" : "进行中";
  }
  if (taskStateLabel) {
    taskStateLabel.textContent = state.task === "done" ? "已完成" : state.task === "approval" ? "等待确认" : "进行中";
    taskStateLabel.classList.toggle("is-done", state.task === "done");
    taskStateLabel.classList.toggle("is-approval", state.task === "approval");
  }
  if (taskSubtitle) {
    taskSubtitle.textContent = state.task === "done"
      ? "4 个步骤已完成"
      : state.task === "approval"
        ? "第 4 步，共 4 步"
        : "第 2 步，共 4 步";
  }
  if (taskProgress) taskProgress.style.width = state.task === "done" ? "100%" : state.task === "approval" ? "75%" : "25%";
  if (stepTitle) stepTitle.textContent = state.task === "approval" ? "确认并写入客户记录" : "确认新的跟进日期";
  if (stepCopy) {
    stepCopy.textContent = state.task === "approval"
      ? "将更新下次跟进日期，并新增一条跟进备注；保存后会回读校验。"
      : "11 月 24 日是周五。保存后会更新客户记录，不会改动原有跟进历史。";
  }

  const stepState = state.task === "done"
    ? ["done", "done", "done", "done"]
    : state.task === "approval"
      ? ["done", "done", "done", "current"]
      : ["done", "current", "waiting", "waiting"];
  const stepLabels = state.task === "done"
    ? ["完成", "完成", "完成", "完成"]
    : state.task === "approval"
      ? ["完成", "完成", "完成", "当前"]
      : ["完成", "当前", "待开始", "待开始"];
  taskSteps.forEach((step, index) => {
    step.classList.toggle("is-done", stepState[index] === "done");
    step.classList.toggle("is-current", stepState[index] === "current");
    if (stepState[index] === "current") step.setAttribute("aria-current", "step");
    else step.removeAttribute("aria-current");
    const status = step.querySelector("em");
    if (status) status.textContent = stepLabels[index];
  });
}

function syncPanelView() {
  document.querySelectorAll("[data-panel-tab]").forEach((button) => {
    const active = button.dataset.panelTab === state.view;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-selected", String(active));
  });
  panelBody.dataset.view = state.view;
  runView.hidden = state.view !== "run";
  if (state.view === "run") state.menu = false;
}

function syncTaskMenu() {
  taskMenu.hidden = !state.menu || state.collapsed;
  taskToggle.setAttribute("aria-expanded", String(state.menu && !state.collapsed));
}

function syncDebug() {
  debugDetail.hidden = !state.debug;
  debugToggle.textContent = state.debug ? "收起详情" : "请求详情";
}

function syncCollapsed() {
  fusedApp.classList.toggle("is-collapsed", state.collapsed);
  panel.classList.toggle("is-collapsed", state.collapsed);
  const expand = document.querySelector("[data-expand]");
  expand.hidden = !state.collapsed;
  if (state.collapsed) state.menu = false;
}

function resizeComposer() {
  const minHeight = 46;
  const maxHeight = 150;
  textarea.style.height = "auto";
  const nextHeight = Math.min(maxHeight, Math.max(minHeight, textarea.scrollHeight));
  textarea.style.height = `${nextHeight}px`;
  textarea.style.overflowY = textarea.scrollHeight > maxHeight ? "auto" : "hidden";
}

function scrollToContent() {
  window.requestAnimationFrame(() => {
    if (state.view === "run" || state.chat === "empty") {
      chatScroll.scrollTop = 0;
      return;
    }

    const offset = taskCard.offsetTop - 70;
    chatScroll.scrollTop = Math.max(0, offset);
  });
}

function render() {
  syncConcept();
  syncChatState();
  syncPanelView();
  syncTaskMenu();
  syncDebug();
  syncCollapsed();
  updateUrl();
  scrollToContent();
}

document.querySelectorAll("[data-concept-choice]").forEach((button) => {
  button.addEventListener("click", () => {
    state.concept = button.dataset.conceptChoice;
    render();
  });
});

document.querySelectorAll("[data-chat-choice]").forEach((button) => {
  button.addEventListener("click", () => {
    state.chat = button.dataset.chatChoice;
    state.view = "chat";
    state.menu = false;
    render();
  });
});

document.querySelectorAll("[data-state-choice]").forEach((button) => {
  button.addEventListener("click", () => {
    state.task = button.dataset.stateChoice;
    state.chat = "active";
    state.view = "chat";
    state.menu = false;
    render();
  });
});

document.querySelectorAll("[data-panel-tab]").forEach((button) => {
  button.addEventListener("click", () => {
    state.view = button.dataset.panelTab;
    render();
  });
});

taskToggle.addEventListener("click", (event) => {
  event.stopPropagation();
  state.menu = !state.menu;
  syncTaskMenu();
  updateUrl();
});

document.querySelector('[aria-label="清空会话"]').addEventListener("click", () => {
  state.chat = "empty";
  state.task = "active";
  state.view = "chat";
  state.menu = false;
  textarea.value = "";
  resizeComposer();
  render();
  textarea.focus();
});

document.querySelector("[data-collapse]").addEventListener("click", () => {
  state.collapsed = true;
  render();
});

document.querySelector("[data-expand]").addEventListener("click", () => {
  state.collapsed = false;
  render();
});

document.querySelectorAll(".prompt-item").forEach((button) => {
  button.addEventListener("click", () => {
    const prompt = button.querySelector("strong")?.textContent ?? "";
    textarea.value = prompt;
    resizeComposer();
    textarea.focus();
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  });
});

document.querySelector(".send-button").addEventListener("click", () => {
  if (!textarea.value.trim()) {
    textarea.focus();
    return;
  }
  state.chat = "active";
  state.task = "active";
  state.view = "chat";
  textarea.value = "";
  resizeComposer();
  render();
});

textarea.addEventListener("input", resizeComposer);
textarea.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    document.querySelector(".send-button").click();
  }
});

debugToggle.addEventListener("click", () => {
  state.debug = !state.debug;
  syncDebug();
  updateUrl();
});

document.addEventListener("click", (event) => {
  if (!state.menu) return;
  if (taskMenu.contains(event.target) || taskToggle.contains(event.target)) return;
  state.menu = false;
  syncTaskMenu();
  updateUrl();
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (state.menu) {
    state.menu = false;
    syncTaskMenu();
    updateUrl();
    taskToggle.focus();
  }
});

resizeComposer();
render();
