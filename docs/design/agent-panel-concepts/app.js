const concepts = {
  paper: {
    number: "01",
    english: "Paper",
    title: "纸面",
    summary: "像原系统的一部分，而不是嵌进去的聊天工具。",
    noteTitle: "先让界面安静下来",
    note: "去掉消息外框与多余容器，用字号、留白和细线建立层级。任务区只保留一个打开的步骤，让用户始终知道现在在做什么。",
  },
  workbench: {
    number: "02",
    english: "Workbench",
    title: "工作台",
    summary: "把任务、状态与操作压缩到一屏，适合高频业务。",
    noteTitle: "让状态始终可见",
    note: "把任务进度放进面板的第一视觉层，消息更短，动作更直接。任务卡用轻微底色和当前步骤区隔，不再依赖一层层边框。",
  },
  console: {
    number: "03",
    english: "Console",
    title: "操作台",
    summary: "更像专业工具：执行、证据与运行细节同屏。",
    noteTitle: "把“做了什么”说清楚",
    note: "深色不是目的，而是把注意力留给状态、动作与证据。适合内部运营、技术支持和高频批量操作；普通顾客场景会显得过重。",
  },
};

const params = new URLSearchParams(window.location.search);
const allowedConcepts = Object.keys(concepts);
const allowedStates = ["active", "approval", "done"];
const allowedLayouts = ["overlay", "fused"];

const root = document.documentElement;
const stage = document.querySelector(".stage");
const conversation = document.querySelector(".conversation");
const taskKicker = document.querySelector(".task-kicker");
const taskCount = document.querySelector(".task-count");
const taskMenu = document.querySelector("[data-task-menu]");
const taskToggle = document.querySelector("[data-task-toggle]");
const chatView = document.querySelector(".conversation");
const runView = document.querySelector(".run-view");
const debugDetail = document.querySelector("[data-debug-detail]");
const debugToggle = document.querySelector("[data-debug-toggle]");
const composer = document.querySelector("[data-composer]");

function setPressedGroup(selector, activeValue, attribute) {
  document.querySelectorAll(selector).forEach((button) => {
    const value = button.getAttribute(attribute);
    button.setAttribute("aria-pressed", String(value === activeValue));
  });
}

function setConcept(id) {
  const concept = concepts[id] ?? concepts.paper;
  const resolvedId = concepts[id] ? id : "paper";
  root.dataset.concept = resolvedId;
  document.title = `Pling · ${concept.title} / Agent 面板设计研究`;

  document.querySelector("#conceptNumber").textContent = concept.number;
  document.querySelector("#conceptEnglish").textContent = concept.english;
  document.querySelector("#conceptTitle").textContent = concept.title;
  document.querySelector("#conceptSummary").textContent = concept.summary;
  document.querySelector("#conceptNoteTitle").textContent = concept.noteTitle;
  document.querySelector("#conceptNote").textContent = concept.note;

  document.querySelectorAll("[data-concept-choice]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.conceptChoice === resolvedId));
  });

  const nextUrl = new URL(window.location.href);
  nextUrl.searchParams.set("concept", resolvedId);
  window.history.replaceState({}, "", nextUrl);
}

function setState(state) {
  const next = allowedStates.includes(state) ? state : "active";
  conversation.dataset.state = next;
  setPressedGroup("[data-state-choice]", next, "data-state-choice");

  if (taskKicker) {
    taskKicker.innerHTML = next === "done" ? "<i></i>已完成" : next === "approval" ? "<i></i>等待确认" : "<i></i>正在执行";
    taskKicker.style.color = next === "approval" ? "var(--panel-accent)" : "";
  }
  if (taskCount) taskCount.textContent = next === "done" ? "完成" : "2 / 4";

  const nextUrl = new URL(window.location.href);
  nextUrl.searchParams.set("state", next);
  window.history.replaceState({}, "", nextUrl);

  window.requestAnimationFrame(() => {
    conversation.scrollTop = next === "active" ? 0 : conversation.scrollHeight;
  });
}

function setLayout(layout) {
  const next = allowedLayouts.includes(layout) ? layout : "overlay";
  stage.dataset.layout = next;
  setPressedGroup("[data-layout-choice]", next, "data-layout-choice");

  const nextUrl = new URL(window.location.href);
  nextUrl.searchParams.set("layout", next);
  window.history.replaceState({}, "", nextUrl);
}

function setView(view) {
  const next = view === "run" ? "run" : "chat";
  document.querySelectorAll("[data-panel-tab]").forEach((button) => {
    const selected = button.dataset.panelTab === next;
    button.classList.toggle("is-active", selected);
    button.setAttribute("aria-selected", String(selected));
  });
  chatView.hidden = next !== "chat";
  runView.hidden = next !== "run";
}

function closeTaskMenu() {
  taskMenu.hidden = true;
  taskToggle.setAttribute("aria-expanded", "false");
}

document.querySelectorAll("[data-concept-choice]").forEach((button) => {
  button.addEventListener("click", () => setConcept(button.dataset.conceptChoice));
});

document.querySelectorAll("[data-state-choice]").forEach((button) => {
  button.addEventListener("click", () => setState(button.dataset.stateChoice));
});

document.querySelectorAll("[data-layout-choice]").forEach((button) => {
  button.addEventListener("click", () => setLayout(button.dataset.layoutChoice));
});

document.querySelectorAll("[data-panel-tab]").forEach((button) => {
  button.addEventListener("click", () => setView(button.dataset.panelTab));
});

taskToggle.addEventListener("click", () => {
  const opening = taskMenu.hidden;
  taskMenu.hidden = !opening;
  taskToggle.setAttribute("aria-expanded", String(opening));
});

document.addEventListener("click", (event) => {
  if (taskMenu.hidden) return;
  if (taskMenu.contains(event.target) || taskToggle.contains(event.target)) return;
  closeTaskMenu();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeTaskMenu();
});

debugToggle?.addEventListener("click", () => {
  debugDetail.hidden = !debugDetail.hidden;
  debugToggle.textContent = debugDetail.hidden ? "请求详情" : "收起详情";
});

composer?.addEventListener("submit", (event) => {
  event.preventDefault();
  const input = composer.querySelector("input");
  if (!input?.value.trim()) {
    input?.focus();
    return;
  }
  input.value = "";
  input.placeholder = "静态预览：这里不发起真实模型请求";
  window.setTimeout(() => {
    input.placeholder = "继续告诉助手，或补充一项要求…";
  }, 2200);
});

setConcept(params.get("concept") || "paper");
setState(params.get("state") || "active");
setLayout(params.get("layout") || "overlay");
setView(params.get("view") === "run" ? "run" : "chat");

if (params.get("menu") === "1") {
  taskMenu.hidden = false;
  taskToggle.setAttribute("aria-expanded", "true");
}
