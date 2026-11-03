import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));

const navGroups = [
  {
    title: "开始",
    items: [
      ["教程导览", "#"],
      ["安装与模型配置", "#"],
    ],
  },
  {
    title: "React 学习线",
    items: [
      ["React 学习路径", "#"],
      ["安装、Provider 与首次挂载", "#"],
      ["快速上手：接入 Pling", "#"],
      ["查看一次 Agent 运行", "#"],
      ["带输入的动作与结果验证", "#"],
      ["真实控件与自定义组件", "#"],
      ["记录、行内动作与变更证据", "#records", true],
    ],
  },
  {
    title: "继续深入",
    items: [
      ["函数级工具", "#"],
      ["区域、可见性与遮挡", "#"],
      ["长列表与视口外动作", "#"],
      ["状态暴露", "#"],
      ["页面身份与路由", "#"],
      ["确认与人工接力", "#"],
      ["运行时限额与观测", "#"],
    ],
  },
];

const tocItems = [
  ["问题的形态", "#problem"],
  ["声明一行代表什么", "#records"],
  ["把重复动作折叠", "#fold"],
  ["记录实际变化", "#evidence"],
  ["三个保证的边界", "#boundaries"],
  ["下一章", "#next"],
];

const sidebar = () => `
  <div class="sidebar__intro">
    <span class="sidebar__eyebrow">React 教程</span>
    <strong>从页面到能力面</strong>
    <p>一条可以直接跟着完成的 React 学习路径。</p>
  </div>
  <nav class="sidebar__nav" aria-label="教程目录">
    ${navGroups.map((group) => `
      <section class="nav-group">
        <h2>${group.title}</h2>
        <div class="nav-group__items">
          ${group.items.map(([label, href, active]) => `
            <a href="${href}"${active ? ' class="is-active" aria-current="page"' : ""}>
              <span>${label}</span>
              ${active ? '<span class="nav-current">当前</span>' : ""}
            </a>
          `).join("")}
        </div>
      </section>
    `).join("")}
  </nav>
  <div class="sidebar__footer">
    <span>学习进度</span>
    <div class="progress"><span style="width: 29%"></span></div>
    <small>7 / 24 章</small>
  </div>`;

const toc = () => `
  <p class="toc__label">本页目录</p>
  <nav class="toc__nav" aria-label="本页目录">
    ${tocItems.map(([label, href], index) => `
      <a href="${href}"${index === 1 ? ' class="is-active"' : ""}>${label}</a>
    `).join("")}
  </nav>
  <div class="toc__footer">
    <span class="status-dot"></span>
    <span>示例已通过测试</span>
  </div>`;

const code = (file, lines, highlights = []) => `
  <figure class="code-card">
    <figcaption class="code-card__bar">
      <span class="code-card__file"><i></i><i></i><i></i><b>${file}</b></span>
      <span class="code-card__copy">复制</span>
    </figcaption>
    <pre aria-label="${file}">${lines.map((line, index) => `<span class="code-line${highlights.includes(index + 1) ? " is-highlighted" : ""}"><span class="line-number">${index + 1}</span><span class="line-code">${escapeHtml(line) || " "}</span></span>`).join("")}</pre>
  </figure>`;

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

const brief = `
  <div class="chapter-brief" aria-label="本章要点">
    <div><strong>记录</strong><p>让模型知道一行是什么，而不只是元素在哪里。</p></div>
    <div><strong>折叠</strong><p>一类行内操作只暴露一次，由 record 选择目标。</p></div>
    <div><strong>证据</strong><p>比较执行前后的页面，说明哪里真的变了。</p></div>
  </div>`;

const article = `
  <nav class="breadcrumb" aria-label="面包屑">
    <a href="#">文档</a><span>/</span><a href="#">React</a><span>/</span><b>记录与证据</b>
  </nav>
  <header class="article-head">
    <p class="article-eyebrow">React 学习线</p>
    <h1>记录、行内动作与变更证据</h1>
    <p class="article-lede">当列表里有许多共用同一组按钮的行时，Agent 不仅要会点击，还要知道自己在改哪条业务记录，并能说明执行结果究竟改变了什么。</p>
    <div class="article-meta">
      <span>约 8 分钟</span>
      <span>React 19</span>
      <span>含可运行示例</span>
    </div>
  </header>

  ${brief}

  <section class="article-section" id="problem">
    <div class="section-heading">
      <h2>列表会放大元素级声明</h2>
    </div>
    <p>三条任务、每行两个按钮，就会产生六个元素级动作；一百行就是两百个。动作清单随数据增长，而用户真正能提出的操作仍然只有两类。</p>
    <p>元素 id 也不足以解释业务含义。<code>toggle@t2</code> 可以告诉框架把事件派发到哪里，却不能告诉模型 <code>t2</code> 是「预约设计评审」，也不能保证下一轮、下一行序里它仍指向同一条任务。</p>
    <div class="note">
      <span class="note__icon">i</span>
      <div><strong>记录不是 DOM 抓取。</strong><p>页面明确声明哪些字段可以离开浏览器。行里的视觉文字、格式化内容和隐藏属性不会因为出现在同一个 <code>&lt;li&gt;</code> 中，就自动进入模型上下文。</p></div>
    </div>
    <p>这一章把三个问题拆开：记录描述对象，动作折叠控制上下文规模，变更证据说明执行结果。</p>
  </section>

  <section class="article-section" id="records">
    <div class="section-heading">
      <h2>声明一行代表什么</h2>
    </div>
    <p>每一行仍然来自普通的 React 数据。记录声明只选出对 Agent 有意义的字段，并把真实的业务 id 作为身份。</p>
    ${code("App.tsx", [
      "function TaskRow({ task, copy, onToggle, onRemove }) {",
      "  const rowRef = usePlingRecord<HTMLLIElement>({",
      "    data: task,",
      "    fields: {",
      "      text: task.text,",
      '      status: task.done ? "completed" : "open",',
      "      priority: copy.priorities[task.priority],",
      "    },",
      "  });",
      "",
      "  const removeRef = usePlingTool<HTMLButtonElement>({",
      "    id: `remove@${task.id}`,",
      "    desc: copy.removeDesc(task.text),",
      '    kind: "danger",',
      "  });",
      "",
      "  return (",
      "    <li ref={rowRef} data-task-id={task.id}>...</li>",
      "  );",
      "}",
    ], [2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14])}
    <p><code>status</code> 保持稳定的 <code>open</code> / <code>completed</code>，因为动作判断和差异比较都依赖它；展示标签可以随语言变化，机器值不应该跟着漂移。</p>
  </section>

  <section class="article-section" id="fold">
    <div class="section-heading">
      <h2>把重复动作折叠成一个工具</h2>
    </div>
    <p>注册表仍然保留每个精确动作 id，但发给模型的协议可以更小。至少两个动作共享模板，并且后缀都能对应到记录时，它们会折叠为一个带 <code>record</code> 参数的工具。</p>
    <div class="tool-strip">
      <span class="tool-name">toggle</span><span class="tool-param">record: t1 | t2 | t3</span>
      <span class="tool-arrow">→</span><span class="tool-target">toggle@t2</span>
    </div>
    <p>模型选择业务记录，框架执行精确的元素级动作。审计日志可以保留 <code>remove@t3</code>，界面则能说明「删除“跟进客户”」。</p>
  </section>

  <section class="article-section" id="evidence">
    <div class="section-heading">
      <h2>记录实际可见的变化</h2>
    </div>
    <p>执行器会在动作前后各取一份快照，并比较暴露出来的记录、动作、状态和页面信息。</p>
    ${code("execution-result.json", [
      "{",
      '  "changed": {',
      '    "observed": true,',
      '    "records": {',
      '      "added": [],',
      '      "removed": [],',
      '      "updated": [{ "id": "t2", "fields": ["status"] }],',
      '      "reordered": false',
      "    }",
      "  }",
      "}",
    ], [3, 7])}
    <p><code>updated</code> 只报告字段名，不复制新旧值；集合达到上限时用 <code>omitted</code> 说明剩下了多少条。证据足以确认目标行变了，又不会把每次工具结果变成页面内容的第二份拷贝。</p>
  </section>

  <section class="article-section" id="boundaries">
    <div class="section-heading">
      <h2>权限、成功判据与变更证据</h2>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>机制</th><th>回答的问题</th><th>不能证明什么</th></tr></thead>
        <tbody>
          <tr><td><code>权限 / 审批</code></td><td>调用方是否可以先尝试？</td><td>页面已经改变。</td></tr>
          <tr><td><code>expect</code></td><td>声明的业务条件是否成立？</td><td>周围其他东西分别变成了什么样。</td></tr>
          <tr><td><code>changed</code></td><td>两份快照之间有什么差异？</td><td>变化是否完整、正确，或对所有读取方可见。</td></tr>
        </tbody>
      </table>
    </div>
    <p><code>changed.observed: false</code> 是告警，不是动作失败。变更证据也不是事务：隐藏数据、服务端状态，以及稳定窗口之后才完成的工作，都不在比较范围内。</p>
  </section>

  <footer class="chapter-footer" id="next">
    <div class="chapter-footer__copy">
      <span>下一章</span>
      <h2>函数级工具</h2>
      <p>当真正需要暴露的是业务函数，而不是一个可点击的控件。</p>
    </div>
    <a class="chapter-footer__link" href="#">继续阅读 <span>→</span></a>
  </footer>`;

const page = ({ variant, label, description, extraHead = "" }) => `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${label} · Pling 教程样式</title>
  <meta name="description" content="${description}">
  <link rel="stylesheet" href="./assets/tutorial.css">
  ${extraHead}
</head>
<body class="variant-${variant}">
  <a class="skip-link" href="#main">跳到正文</a>
  <header class="topbar">
    <div class="topbar__inner">
      <a class="brand" href="./index.html" aria-label="返回样式总览">
        <span class="brand-mark">π</span>
        <span class="brand-name">Pling <em>Docs</em></span>
      </a>
      <nav class="topnav" aria-label="主导航">
        <a class="is-active" href="#">文档</a>
        <a href="#">示例</a>
        <a href="#">指南</a>
        <a href="#">参考</a>
      </nav>
      <div class="top-actions">
        <button class="search-button" type="button"><span class="search-glyph">⌕</span><span>搜索文档</span><kbd>⌘ K</kbd></button>
        <a class="top-link" href="#">GitHub</a>
        <button class="mobile-menu" type="button" data-menu aria-label="打开目录">目录</button>
      </div>
    </div>
  </header>

  <div class="shell">
    <aside class="sidebar" data-sidebar>
      ${sidebar()}
    </aside>

    <main class="main" id="main">
      <div class="reading">
        <article class="article">
          ${article}
        </article>
        <aside class="toc">
          ${toc()}
        </aside>
      </div>
    </main>
  </div>

  <script>
    const menuButton = document.querySelector('[data-menu]');
    const closeMenu = () => {
      document.body.classList.remove('nav-open');
      menuButton?.setAttribute('aria-expanded', 'false');
    };

    menuButton?.addEventListener('click', () => {
      const open = document.body.classList.toggle('nav-open');
      menuButton.setAttribute('aria-expanded', String(open));
    });
    document.querySelector('.main')?.addEventListener('click', closeMenu);
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeMenu();
    });
  </script>
</body>
</html>`;

const variants = [
  {
    variant: "clarity",
    label: "A · 清晰",
    description: "纯白、宽正文、细分隔线的现代框架文档风格。",
  },
  {
    variant: "studio",
    label: "B · 工作台",
    description: "更接近产品界面的教程风格，强调章节状态与可操作感。",
  },
  {
    variant: "manual",
    label: "C · 手册",
    description: "更宽松的编辑手册版式，用章节编号与留白建立节奏。",
  },
];

for (const variant of variants) {
  writeFileSync(join(root, `${variant.variant}.html`), page(variant), "utf8");
}

const gallery = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Pling 教程视觉方向</title>
  <link rel="stylesheet" href="./assets/tutorial.css">
</head>
<body class="gallery-page">
  <main class="gallery">
    <header class="gallery__head">
      <a class="brand" href="./index.html"><span class="brand-mark">π</span><span class="brand-name">Pling <em>Docs</em></span></a>
      <p class="gallery__eyebrow">Tutorial design directions</p>
      <h1>教程文档的三版视觉方案</h1>
      <p class="gallery__lede">同一篇 React 章节、同一套内容结构。差别在阅读宽度、导航密度、章节节奏，以及产品感与编辑感的比例。</p>
    </header>
    <section class="gallery__grid">
      <a class="preview-card preview-card--clarity" href="./clarity.html">
        <div class="preview-card__art" aria-hidden="true"><i class="p-side"></i><i class="p-main"><b></b><span></span><span></span><em></em></i><i class="p-toc"></i></div>
        <div class="preview-card__body"><span class="preview-card__tag">推荐</span><h2>A · 清晰</h2><p>纯白阅读页、宽正文、细分隔线。最稳妥，也最接近成熟框架文档的长期形态。</p><span class="preview-card__open">打开这一版 <b>→</b></span></div>
      </a>
      <a class="preview-card preview-card--studio" href="./studio.html">
        <div class="preview-card__art" aria-hidden="true"><i class="p-side"></i><i class="p-main"><b></b><span></span><span></span><em></em></i><i class="p-toc"></i></div>
        <div class="preview-card__body"><span class="preview-card__tag">产品感</span><h2>B · 工作台</h2><p>更强调“正在学习什么、接下来做什么”。章节摘要更像产品里的任务面板。</p><span class="preview-card__open">打开这一版 <b>→</b></span></div>
      </a>
      <a class="preview-card preview-card--manual" href="./manual.html">
        <div class="preview-card__art" aria-hidden="true"><i class="p-side"></i><i class="p-main"><b></b><span></span><span></span><em></em></i><i class="p-toc"></i></div>
        <div class="preview-card__body"><span class="preview-card__tag">编辑感</span><h2>C · 手册</h2><p>更宽的正文、更强的章节编号与留白。适合长文阅读和逐章学习。</p><span class="preview-card__open">打开这一版 <b>→</b></span></div>
      </a>
    </section>
  </main>
</body>
</html>`;

writeFileSync(join(root, "index.html"), gallery, "utf8");
mkdirSync(join(root, "assets"), { recursive: true });
console.log("Generated tutorial style previews.");
