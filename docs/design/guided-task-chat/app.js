const STEP_TITLES = ["课程信息", "教学与约课", "课程封面", "核对并保存"];

const elements = {
  messages: document.querySelector("#messages"),
  taskCard: document.querySelector("#task-card"),
  chatBody: document.querySelector("#chat-body"),
  modalLayer: document.querySelector("#modal-layer"),
  courseList: document.querySelector(".course-list"),
  openCourse: document.querySelector("#open-course"),
  closeModal: document.querySelector("#close-modal"),
  cancelModal: document.querySelector("#cancel-modal"),
  saveCourse: document.querySelector("#save-course"),
  fieldName: document.querySelector("#field-name"),
  fieldTeacher: document.querySelector("#field-teacher"),
  fieldCards: document.querySelector("#field-cards"),
  fieldIntro: document.querySelector("#field-intro"),
  fieldNote: document.querySelector("#field-note"),
  fieldDeduct: document.querySelector("#field-deduct"),
  fieldPrice: document.querySelector("#field-price"),
  difficulty: document.querySelector("#difficulty"),
  uploadTile: document.querySelector("#upload-tile"),
  taskMenuButton: document.querySelector("#task-menu-button"),
  taskMenu: document.querySelector("#task-menu"),
  resetDemo: document.querySelector("#reset-demo"),
  composer: document.querySelector("#composer"),
  composerInput: document.querySelector("#composer-input")
};

let state;
let highlightTimer;

function createState() {
  return {
    step: 1,
    done: false,
    saving: false,
    course: {
      name: "瑜伽基础",
      difficulty: 3,
      teacher: "周敏",
      cards: "月卡",
      intro: "从基础呼吸和体式开始，建立稳定的练习节奏。",
      note: "请提前 10 分钟到店；开课前 2 小时内不可取消。",
      cover: false,
      deduct: "1.0",
      price: "200"
    }
  };
}

function resetPageForm() {
  setInputValue(elements.fieldName, "");
  setInputValue(elements.fieldTeacher, "");
  setInputValue(elements.fieldCards, "");
  setInputValue(elements.fieldIntro, "");
  setInputValue(elements.fieldNote, "");
  setInputValue(elements.fieldDeduct, "1.0");
  setInputValue(elements.fieldPrice, "200");
  elements.difficulty.querySelectorAll("[data-star]").forEach((button) => button.classList.remove("is-active"));
  elements.uploadTile.classList.remove("is-uploaded");
  updateFieldCount(elements.fieldIntro);
  updateFieldCount(elements.fieldNote);
  refreshFilledFields();
}

function escapeHTML(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function starRow(value) {
  return Array.from({ length: 5 }, (_, index) => {
    const score = index + 1;
    const active = score <= value ? " is-active" : "";
    return `<button type="button" class="${active.trim()}" data-score="${score}" aria-label="${score} 星">★</button>`;
  }).join("");
}

function selectedChip(selected, value, group, label) {
  return `<button type="button" class="choice-chip${selected === value ? " is-selected" : ""}" data-choice="${group}" data-value="${escapeHTML(value)}">${escapeHTML(label)}</button>`;
}

function taskStepsMarkup() {
  return STEP_TITLES.map((title, index) => {
    const step = index + 1;
    const complete = state.done || step < state.step;
    const current = !state.done && step === state.step;
    const classes = ["task-step", complete ? "is-done" : "", current ? "is-current" : ""].filter(Boolean).join(" ");
    const status = complete ? "已完成" : current ? "当前" : "待开始";
    return `
      <li class="${classes}">
        <span class="step-dot">${complete ? "✓" : step}</span>
        <span>${title}</span>
        <small>${status}</small>
      </li>
    `;
  }).join("");
}

function basicStepMarkup() {
  return `
    <p class="task-panel-title">先确定课程内容</p>
    <p class="task-panel-copy">下面三项会写进页面里的原表单。你也可以直接在页面上改，保存前我会重新读取。</p>
    <label class="task-field">
      <span>课程名称</span>
      <input id="task-name" value="${escapeHTML(state.course.name)}" placeholder="例如：瑜伽基础" />
    </label>
    <div class="task-field">
      <span>难度</span>
      <div class="mini-rating" aria-label="课程难度">${starRow(state.course.difficulty)}</div>
    </div>
    <label class="task-field">
      <span>课程介绍</span>
      <textarea id="task-intro" rows="2">${escapeHTML(state.course.intro)}</textarea>
    </label>
    <div class="task-actions">
      <button class="task-primary" type="button" data-action="apply-basic">写入页面并继续</button>
      <button class="task-secondary" type="button" data-action="focus-name">在页面中定位</button>
    </div>
  `;
}

function teachingStepMarkup() {
  return `
    <p class="task-panel-title">确认怎么约课</p>
    <p class="task-panel-copy">老师与可用卡决定学员能不能约到这门课。选好后我会把值带入页面选择器。</p>
    <div class="task-field">
      <span>授课老师</span>
      <div class="chip-row">
        ${selectedChip(state.course.teacher, "周敏", "teacher", "周敏")}
        ${selectedChip(state.course.teacher, "林琳", "teacher", "林琳")}
      </div>
    </div>
    <div class="task-field">
      <span>课程可用卡片</span>
      <div class="chip-row">
        ${selectedChip(state.course.cards, "月卡", "cards", "月卡")}
        ${selectedChip(state.course.cards, "私教 10 次卡", "cards", "私教 10 次卡")}
        ${selectedChip(state.course.cards, "单次体验卡", "cards", "单次体验卡")}
      </div>
    </div>
    <label class="task-field">
      <span>约课须知</span>
      <textarea id="task-note" rows="3">${escapeHTML(state.course.note)}</textarea>
    </label>
    <div class="task-actions">
      <button class="task-primary" type="button" data-action="apply-teaching">写入页面并继续</button>
      <button class="task-secondary" type="button" data-action="focus-teaching">查看页面字段</button>
    </div>
  `;
}

function coverStepMarkup() {
  return `
    <p class="task-panel-title">封面这一步交给你</p>
    <p class="task-panel-copy">上传需要读取你本地的文件，助手不会代选。打开页面中的封面区域后，你选图，我继续核对。</p>
    <div class="handoff-box">
      <strong>人工接力：选择课程封面</strong><br />
      课程名、老师、卡片和规则已经写入页面。剩下这张封面，需要你在原表单里完成。
    </div>
    <div class="task-actions">
      <button class="task-primary" type="button" data-action="locate-cover">在页面中定位封面</button>
      <button class="task-secondary" type="button" data-action="page-upload-hint">看不到上传区域</button>
    </div>
  `;
}

function summaryStepMarkup() {
  return `
    <p class="task-panel-title">保存前，再核对一次</p>
    <p class="task-panel-copy">下面是页面中当前的值。点击保存后，我会等页面完成写入，再回读课程列表确认结果。</p>
    <div class="summary-box">
      <strong>${escapeHTML(state.course.name)}</strong>
      <div class="summary-list">
        <div class="summary-row"><span>难度</span><b>${state.course.difficulty} 星</b></div>
        <div class="summary-row"><span>授课老师</span><b>${escapeHTML(state.course.teacher)}</b></div>
        <div class="summary-row"><span>可用卡片</span><b>${escapeHTML(state.course.cards)}</b></div>
        <div class="summary-row"><span>课程封面</span><b>${state.course.cover ? "已选择" : "未选择"}</b></div>
        <div class="summary-row"><span>扣卡与金额</span><b>${escapeHTML(state.course.deduct)} 次 · ¥${escapeHTML(state.course.price)}</b></div>
      </div>
      <div class="confirm-line"><span>✓</span>保存时以页面中的值为准；如你在页面里改过，我会先重新读取。</div>
    </div>
    <div class="task-actions">
      <button class="task-primary" type="button" data-action="save-course">保存并核对结果</button>
      <button class="task-secondary" type="button" data-action="focus-save">定位保存按钮</button>
    </div>
  `;
}

function doneMarkup() {
  return `
    <div class="result-box">
      <span class="result-check">✓</span>
      <div>
        <strong>${escapeHTML(state.course.name)} 已创建</strong>
        <span>已回读课程列表：新课程出现在第 1 位，名称、老师与可用卡和确认值一致。</span>
      </div>
    </div>
    <div class="task-actions">
      <button class="task-secondary" type="button" data-action="view-course">查看新增课程</button>
      <button class="task-secondary" type="button" data-action="restart">再做一次</button>
    </div>
  `;
}

function renderTaskCard() {
  const completed = state.done ? 4 : state.step - 1;
  const progress = completed * 25;
  const stepBody = state.done
    ? doneMarkup()
    : state.step === 1
      ? basicStepMarkup()
      : state.step === 2
        ? teachingStepMarkup()
        : state.step === 3
          ? coverStepMarkup()
          : summaryStepMarkup();

  elements.taskCard.innerHTML = `
    <div class="task-card__head">
      <div>
        <div class="task-card__title-row">
          <span class="task-card__icon">✦</span>
          <h3>创建课程</h3>
        </div>
        <p class="task-card__sub">${state.done ? "保存后已核对课程列表" : `课程管理 · 第 ${state.step} 步，共 4 步`}</p>
      </div>
      <span class="task-state${state.done ? " is-done" : ""}">${state.done ? "已完成" : "进行中"}</span>
    </div>
    <div class="progress-track" aria-hidden="true"><span style="width: ${progress}%"></span></div>
    <div class="task-card__body">
      <ol class="task-steps">${taskStepsMarkup()}</ol>
      ${stepBody}
    </div>
  `;

  bindTaskCardInputs();
  scrollChatToBottom();
}

function bindTaskCardInputs() {
  const taskName = elements.taskCard.querySelector("#task-name");
  const taskIntro = elements.taskCard.querySelector("#task-intro");
  const taskNote = elements.taskCard.querySelector("#task-note");

  taskName?.addEventListener("input", () => {
    state.course.name = taskName.value;
    syncTaskField("task-name", taskName.value);
  });
  taskIntro?.addEventListener("input", () => {
    state.course.intro = taskIntro.value;
    syncTaskField("task-intro", taskIntro.value);
  });
  taskNote?.addEventListener("input", () => {
    state.course.note = taskNote.value;
    syncTaskField("task-note", taskNote.value);
  });
}

function appendMessage(content, role = "assistant") {
  const message = document.createElement("div");
  message.className = `message ${role}`;
  message.innerHTML = `
    <span class="message-avatar">${role === "assistant" ? "π" : "我"}</span>
    <div class="message-bubble">${content}</div>
  `;
  elements.messages.append(message);
  scrollChatToBottom();
  return message;
}

function scrollChatToBottom() {
  requestAnimationFrame(() => {
    elements.chatBody.scrollTop = elements.chatBody.scrollHeight;
  });
}

function fieldElement(name) {
  return document.querySelector(`.field[data-field="${name}"]`);
}

function markFilled(name, filled) {
  fieldElement(name)?.classList.toggle("is-filled", Boolean(filled));
}

function refreshFilledFields() {
  markFilled("name", elements.fieldName.value.trim());
  markFilled("difficulty", Boolean(state.course.difficulty));
  markFilled("teacher", elements.fieldTeacher.value.trim());
  markFilled("cards", elements.fieldCards.value.trim());
  markFilled("intro", elements.fieldIntro.value.trim());
  markFilled("note", elements.fieldNote.value.trim());
  markFilled("cover", state.course.cover);
  markFilled("deduct", elements.fieldDeduct.value.trim());
  markFilled("price", elements.fieldPrice.value.trim());
}

function setInputValue(input, value) {
  if (input.value !== String(value)) input.value = value;
}

function syncDifficulty(value) {
  elements.difficulty.querySelectorAll("[data-star]").forEach((button) => {
    button.classList.toggle("is-active", Number(button.dataset.star) <= value);
  });
  elements.taskCard.querySelectorAll("[data-score]").forEach((button) => {
    button.classList.toggle("is-active", Number(button.dataset.score) <= value);
  });
}

function syncTaskField(id, value) {
  const input = elements.taskCard.querySelector(`#${id}`);
  if (input && document.activeElement !== input && input.value !== value) input.value = value;
}

function syncPageFromState() {
  setInputValue(elements.fieldName, state.course.name);
  setInputValue(elements.fieldTeacher, state.course.teacher);
  setInputValue(elements.fieldCards, state.course.cards);
  setInputValue(elements.fieldIntro, state.course.intro);
  setInputValue(elements.fieldNote, state.course.note);
  setInputValue(elements.fieldDeduct, state.course.deduct);
  setInputValue(elements.fieldPrice, state.course.price);
  syncDifficulty(state.course.difficulty);
  elements.uploadTile.classList.toggle("is-uploaded", state.course.cover);
  updateFieldCount(elements.fieldIntro);
  updateFieldCount(elements.fieldNote);
  refreshFilledFields();
}

function syncBasicFields() {
  setInputValue(elements.fieldName, state.course.name);
  setInputValue(elements.fieldIntro, state.course.intro);
  syncDifficulty(state.course.difficulty);
  updateFieldCount(elements.fieldIntro);
  refreshFilledFields();
}

function capturePageValues() {
  state.course.name = elements.fieldName.value;
  state.course.intro = elements.fieldIntro.value;
  state.course.note = elements.fieldNote.value;
  state.course.deduct = elements.fieldDeduct.value;
  state.course.price = elements.fieldPrice.value;
}

function updateFieldCount(textarea) {
  const count = textarea.closest(".field")?.querySelector(".field-count");
  if (count) count.textContent = `${textarea.value.length} / 200`;
}

function flashFields(names, mode = "is-guided", duration = 1500) {
  clearTimeout(highlightTimer);
  const fields = names.map(fieldElement).filter(Boolean);
  fields.forEach((field) => field.classList.add(mode));
  fields[0]?.scrollIntoView({ behavior: "smooth", block: "center" });
  highlightTimer = window.setTimeout(() => {
    fields.forEach((field) => field.classList.remove(mode));
  }, duration);
}

function focusField(name, mode = "is-pointed") {
  clearTimeout(highlightTimer);
  const field = fieldElement(name);
  if (!field) return;
  field.scrollIntoView({ behavior: "smooth", block: "center" });
  field.classList.add(mode);
  highlightTimer = window.setTimeout(() => field.classList.remove(mode), 1800);
}

function focusSaveButton(duration = 1800) {
  clearTimeout(highlightTimer);
  elements.saveCourse.classList.add("is-guided");
  elements.saveCourse.scrollIntoView({ behavior: "smooth", block: "center" });
  highlightTimer = window.setTimeout(() => elements.saveCourse.classList.remove("is-guided"), duration);
}

function applyBasicStep() {
  const nameInput = elements.taskCard.querySelector("#task-name");
  const introInput = elements.taskCard.querySelector("#task-intro");
  state.course.name = nameInput?.value.trim() ?? "";
  state.course.intro = introInput?.value.trim() ?? "";

  if (!state.course.name) {
    appendMessage("课程名称还需要补一下。可以在这里填，也可以直接填到页面里。");
    nameInput?.focus();
    return;
  }

  syncBasicFields();
  flashFields(["name", "difficulty", "intro"]);
  appendMessage("课程名称、难度和介绍已经写入页面。接下来确认老师和可用卡片。");
  state.step = 2;
  renderTaskCard();
}

function applyTeachingStep() {
  syncPageFromState();
  flashFields(["teacher", "cards", "note"]);
  appendMessage("老师、可用卡和约课须知也写好了。课程封面上传需要你亲自完成。");
  state.step = state.course.cover ? 4 : 3;
  renderTaskCard();
}

function handleCoverSelected() {
  const firstTime = !state.course.cover;
  state.course.cover = true;
  elements.uploadTile.classList.add("is-uploaded");
  refreshFilledFields();
  if (!firstTime) return;

  if (state.done) return;
  if (state.step < 3) {
    appendMessage("已经记下这张封面。到核对课程信息时，我会一起带你确认。");
    return;
  }

  appendMessage("封面已经选好。我会再读一遍页面里的值，然后让你确认保存。");
  state.step = 4;
  renderTaskCard();
}

function saveCourse() {
  if (state.saving || state.done) return;

  capturePageValues();
  if (!state.course.name.trim() || !state.course.teacher || !state.course.cards) {
    appendMessage("还有必填项没有完成。请先补齐课程名称、老师和可用卡片。");
    return;
  }

  state.saving = true;
  elements.saveCourse.disabled = true;
  elements.saveCourse.textContent = "保存中…";
  focusSaveButton(1100);
  const pending = appendMessage("正在保存课程，并回读课程列表…");
  pending.querySelector(".message-bubble").classList.add("is-pending");

  window.setTimeout(() => {
    pending.querySelector(".message-bubble").innerHTML = "已保存。课程列表里已经出现这门课，字段也与刚才的确认值一致。";
    pending.querySelector(".message-bubble").classList.remove("is-pending");
    elements.modalLayer.hidden = true;
    addCourseCard();
    state.saving = false;
    state.done = true;
    state.step = 4;
    elements.saveCourse.disabled = false;
    elements.saveCourse.textContent = "保存";
    elements.saveCourse.classList.remove("is-guided");
    renderTaskCard();
  }, 720);
}

function addCourseCard() {
  elements.courseList.querySelector(".course-card.is-new")?.remove();
  const article = document.createElement("article");
  article.className = "course-card is-new";
  article.dataset.courseName = state.course.name;
  article.innerHTML = `
    <div class="course-cover cover-yoga"><span>NEW · YOGA</span></div>
    <div class="course-card__body">
      <div class="course-card__top"><h2>${escapeHTML(state.course.name)}</h2><span class="status-pill">已上架</span></div>
      <p>${escapeHTML(state.course.teacher)} · ${escapeHTML(state.course.cards)}</p>
      <div class="course-meta"><span>★ ${(4.6 + state.course.difficulty * 0.08).toFixed(1)}</span><span>扣 ${escapeHTML(state.course.deduct)} 次</span><span>¥${escapeHTML(state.course.price)} / 节</span></div>
    </div>
  `;
  elements.courseList.prepend(article);
}

function markCurrentTask() {
  clearTimeout(highlightTimer);
  elements.taskCard.classList.add("is-attention");
  elements.taskCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
  window.setTimeout(() => elements.taskCard.classList.remove("is-attention"), 1000);
}

function toggleTaskMenu(force) {
  const next = typeof force === "boolean" ? force : elements.taskMenu.hidden;
  elements.taskMenu.hidden = !next;
  elements.taskMenuButton.setAttribute("aria-expanded", String(next));
}

function resetDemo() {
  state = createState();
  clearTimeout(highlightTimer);
  elements.messages.innerHTML = "";
  elements.modalLayer.hidden = false;
  elements.saveCourse.disabled = false;
  elements.saveCourse.textContent = "保存";
  elements.saveCourse.classList.remove("is-guided");
  elements.uploadTile.classList.remove("is-uploaded");
  elements.courseList.querySelector(".course-card.is-new")?.remove();
  toggleTaskMenu(false);
  resetPageForm();
  appendMessage("我看到你已经打开了“创建新课程”。这次不另做一套表单：我在聊天里整理信息，把值写进页面里的原表单，需要你亲自选的封面会停下来等你。");
  renderTaskCard();
  scrollChatToBottom();
}

function viewNewCourse() {
  const card = elements.courseList.querySelector(".course-card.is-new");
  if (!card) return;
  card.scrollIntoView({ behavior: "smooth", block: "center" });
  card.classList.add("is-highlighted");
  window.setTimeout(() => card.classList.remove("is-highlighted"), 1800);
}

elements.taskCard.addEventListener("click", (event) => {
  const score = event.target.closest("[data-score]");
  if (score) {
    state.course.difficulty = Number(score.dataset.score);
    syncDifficulty(state.course.difficulty);
    return;
  }

  const choice = event.target.closest("[data-choice]");
  if (choice) {
    const group = choice.dataset.choice;
    const value = choice.dataset.value;
    if (group === "teacher") state.course.teacher = value;
    if (group === "cards") state.course.cards = value;
    elements.taskCard.querySelectorAll(`[data-choice="${group}"]`).forEach((button) => {
      button.classList.toggle("is-selected", button === choice);
    });
    return;
  }

  const action = event.target.closest("[data-action]")?.dataset.action;
  if (!action) return;

  if (action === "apply-basic") applyBasicStep();
  if (action === "focus-name") focusField("name");
  if (action === "apply-teaching") applyTeachingStep();
  if (action === "focus-teaching") flashFields(["teacher", "cards", "note"], "is-pointed", 1800);
  if (action === "locate-cover") {
    focusField("cover");
    appendMessage("页面已经定位到课程封面。选好图片后，点一下上传区域即可继续。");
  }
  if (action === "page-upload-hint") {
    focusField("cover");
    appendMessage("封面区域在表单右下方。页面滚过去后，点击“上传图片”就能选择本地文件。");
  }
  if (action === "save-course") saveCourse();
  if (action === "focus-save") focusSaveButton();
  if (action === "view-course") viewNewCourse();
  if (action === "restart") resetDemo();
});

["input", "change"].forEach((eventName) => {
  elements.fieldName.addEventListener(eventName, () => {
    state.course.name = elements.fieldName.value;
    syncTaskField("task-name", state.course.name);
    markFilled("name", state.course.name.trim());
  });
  elements.fieldIntro.addEventListener(eventName, () => {
    state.course.intro = elements.fieldIntro.value;
    syncTaskField("task-intro", state.course.intro);
    updateFieldCount(elements.fieldIntro);
    markFilled("intro", state.course.intro.trim());
  });
  elements.fieldNote.addEventListener(eventName, () => {
    state.course.note = elements.fieldNote.value;
    syncTaskField("task-note", state.course.note);
    updateFieldCount(elements.fieldNote);
    markFilled("note", state.course.note.trim());
  });
  elements.fieldDeduct.addEventListener(eventName, () => {
    state.course.deduct = elements.fieldDeduct.value;
    markFilled("deduct", state.course.deduct.trim());
  });
  elements.fieldPrice.addEventListener(eventName, () => {
    state.course.price = elements.fieldPrice.value;
    markFilled("price", state.course.price.trim());
  });
});

elements.difficulty.addEventListener("click", (event) => {
  const button = event.target.closest("[data-star]");
  if (!button) return;
  state.course.difficulty = Number(button.dataset.star);
  syncDifficulty(state.course.difficulty);
  markFilled("difficulty", true);
});

elements.uploadTile.addEventListener("click", handleCoverSelected);
elements.saveCourse.addEventListener("click", saveCourse);

elements.openCourse.addEventListener("click", () => {
  if (state.done) {
    resetDemo();
    return;
  }
  elements.modalLayer.hidden = false;
  syncPageFromState();
  appendMessage("课程表单已经重新打开。当前任务进度还在，可以接着完成。");
});

elements.closeModal.addEventListener("click", () => {
  elements.modalLayer.hidden = true;
  appendMessage("表单先收起来了。任务进度还在，重新打开“新建课程”就能继续。");
});

elements.cancelModal.addEventListener("click", () => {
  elements.modalLayer.hidden = true;
  appendMessage("这次没有保存。任务还留在这里，需要时可以重新打开表单。");
});

elements.resetDemo.addEventListener("click", resetDemo);

elements.taskMenuButton.addEventListener("click", (event) => {
  event.stopPropagation();
  toggleTaskMenu();
});

elements.taskMenu.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  toggleTaskMenu(false);
  if (button.dataset.task === "course") {
    markCurrentTask();
    return;
  }
  appendMessage("这个静态稿先专注于“创建课程”。换成真实应用时，新增老师、排课都会复用同一套任务卡、页面定位和确认机制。");
});

document.addEventListener("click", (event) => {
  if (!elements.taskMenu.hidden && !event.target.closest(".assistant-head") && !event.target.closest(".task-menu")) {
    toggleTaskMenu(false);
  }
});

elements.composer.addEventListener("submit", (event) => {
  event.preventDefault();
  const value = elements.composerInput.value.trim();
  if (!value) return;
  appendMessage(escapeHTML(value), "user");
  elements.composerInput.value = "";

  window.setTimeout(() => {
    if (value.includes("封面") || value.includes("上传")) {
      focusField("cover");
      appendMessage("封面需要在页面里选择。我已经把表单定位到上传区域，你选好后我继续。");
      return;
    }
    appendMessage(`收到。我先继续当前任务：${STEP_TITLES[Math.min(state.step, 4) - 1]}。你可以直接改页面里的值，保存前我会重新读取。`);
  }, 420);
});

resetDemo();
window.setTimeout(() => focusField("name"), 650);
