/**
 * pageelf · 作用域与可见性（自动裁剪 + 探索）
 *
 * 解决 005 暴露的两个问题：
 *   1. 裁剪靠开发者手动维护（`setActiveScopes`）—— 这里改成「容器声明 + 视口自动判定」；
 *   2. 裁剪之后模型不知道「还有更多」—— 元信息给出 total/visible/hasMore + 探索动作。
 *
 * 两个观察面：
 *   · 页面级：作用域容器是否进入浏览器视口 → 决定该作用域是否「活跃」；
 *   · 容器级：容器内的元素是否进入容器可视区 → 决定单个动作是否暴露。
 *
 * 没有 IntersectionObserver 的环境（jsdom / 老浏览器）退化为「默认可见」，
 * 由 `setVisible()` / `setScopeInView()` 手动驱动（测试也走这条路）。
 */

/** 只用到 IntersectionObserver 的最小能力，方便注入假实现 */
export interface IntersectionObserverEntryLike {
  target: Element;
  isIntersecting: boolean;
}

export interface IntersectionObserverLike {
  observe(target: Element): void;
  unobserve(target: Element): void;
  disconnect(): void;
}

export interface IntersectionObserverCtor {
  new (
    callback: (entries: IntersectionObserverEntryLike[]) => void,
    options?: { root?: Element | null; rootMargin?: string; threshold?: number | number[] },
  ): IntersectionObserverLike;
}

export interface ScopeDeclaration {
  /** 作用域 id（同时写进 DOM 的 `data-pageelf-scope`，供子元素继承） */
  id: string;
  /** 面向模型的区域名，如「订单列表」 */
  label?: string;
}

export interface ScopeControllerOptions {
  /** 注入观察器实现（默认取 globalThis.IntersectionObserver；显式传 null 强制关闭） */
  observer?: IntersectionObserverCtor | null;
}

export interface ScopeController {
  /** 声明一个作用域容器（`v-scope` 所在元素），返回解除函数 */
  declare(el: Element, declaration: ScopeDeclaration): () => void;
  /** 把一个「属于某作用域」的元素登记进可见性观察，返回解除函数 */
  track(el: Element, scope: string): () => void;
  /** 某作用域是否已声明过容器 */
  isDeclared(scope: string): boolean;
  /** 该元素此刻是否在容器可视区内（未被观察过的元素默认可见） */
  isVisible(el: Element): boolean;
  /** 该作用域容器此刻是否在页面视口内 */
  isScopeInView(scope: string): boolean;
  /** 该作用域内是否还有没进入可视区的元素 */
  hasMore(scope: string): boolean;
  /** 手动设置可见性（无观察器环境 / 测试 / 兜底） */
  setVisible(el: Element, visible: boolean): void;
  /** 手动设置容器是否在视口内 */
  setScopeInView(scope: string, inView: boolean): void;
  /** 当前活跃（容器在视口内）的作用域集合 */
  activeScopes(): Set<string>;
  onChange(listener: () => void): () => void;
  destroy(): void;
}

export function createScopeController(options: ScopeControllerOptions = {}): ScopeController {
  const Ctor: IntersectionObserverCtor | null =
    options.observer !== undefined
      ? options.observer
      : ((globalThis as { IntersectionObserver?: IntersectionObserverCtor }).IntersectionObserver ?? null);

  const listeners = new Set<() => void>();
  /** scope id → 容器元素 */
  const containers = new Map<string, Element>();
  /** 被跟踪元素 → scope */
  const elementScope = new Map<Element, string>();
  /** 已在观察器里报过到的元素（没报过 = 默认可见，避免首帧闪空） */
  const reported = new Set<Element>();
  const visibleElements = new Set<Element>();
  /** 已经在观察器里报过到的容器 */
  const reportedScopes = new Set<string>();
  const inViewScopes = new Set<string>();
  /** 容器观察器已建好前，先暂存该作用域的元素 */
  const pending = new Map<string, Set<Element>>();
  const elementObservers = new Map<string, IntersectionObserverLike>();
  const pageObservers = new Map<string, IntersectionObserverLike>();

  const notify = (): void => {
    for (const listener of listeners) listener();
  };

  function visibleNow(el: Element): boolean {
    if (!elementScope.has(el)) return true;
    if (!reported.has(el)) return true;
    return visibleElements.has(el);
  }

  function scopeInViewNow(scope: string): boolean {
    if (!containers.has(scope)) return true;
    if (!reportedScopes.has(scope)) return true;
    return inViewScopes.has(scope);
  }

  function markVisible(el: Element, visible: boolean): boolean {
    const was = reported.has(el) ? visibleElements.has(el) : true;
    reported.add(el);
    if (visible) visibleElements.add(el);
    else visibleElements.delete(el);
    return was !== visible;
  }

  function markScopeInView(scope: string, inView: boolean): boolean {
    const was = reportedScopes.has(scope) ? inViewScopes.has(scope) : true;
    reportedScopes.add(scope);
    if (inView) inViewScopes.add(scope);
    else inViewScopes.delete(scope);
    return was !== inView;
  }

  function ensureObservers(scope: string, container: Element): void {
    if (!Ctor) return;

    if (!elementObservers.has(scope)) {
      const observer = new Ctor(
        (entries) => {
          let changed = false;
          for (const entry of entries) {
            if (markVisible(entry.target, entry.isIntersecting)) changed = true;
          }
          if (changed) notify();
        },
        { root: container, threshold: 0 },
      );
      elementObservers.set(scope, observer);
      for (const el of pending.get(scope) ?? []) observer.observe(el);
      pending.delete(scope);
    }

    if (!pageObservers.has(scope)) {
      const observer = new Ctor(
        (entries) => {
          let changed = false;
          for (const entry of entries) {
            if (markScopeInView(scope, entry.isIntersecting)) changed = true;
          }
          if (changed) notify();
        },
        { root: null, threshold: 0 },
      );
      pageObservers.set(scope, observer);
      observer.observe(container);
    }
  }

  return {
    declare(el, { id }) {
      containers.set(id, el);
      el.setAttribute(SCOPE_ATTR, id);
      ensureObservers(id, el);
      // 新声明的作用域默认「在视口内」，必须主动广播一次，否则自动作用域不会被激活
      notify();
      return () => {
        containers.delete(id);
        elementObservers.get(id)?.disconnect();
        pageObservers.get(id)?.disconnect();
        elementObservers.delete(id);
        pageObservers.delete(id);
        for (const tracked of [...elementScope.keys()]) {
          if (elementScope.get(tracked) === id) {
            elementScope.delete(tracked);
            reported.delete(tracked);
            visibleElements.delete(tracked);
          }
        }
        pending.delete(id);
        // 容器本身可能还留着属性，但作用域已注销：清掉计数
        reportedScopes.delete(id);
        inViewScopes.delete(id);
        notify();
      };
    },

    track(el, scope) {
      elementScope.set(el, scope);
      let observer = elementObservers.get(scope);
      if (observer) observer.observe(el);
      else {
        const queue = pending.get(scope) ?? new Set<Element>();
        queue.add(el);
        pending.set(scope, queue);
      }
      notify();
      return () => {
        elementObservers.get(scope)?.unobserve(el);
        pending.get(scope)?.delete(el);
        elementScope.delete(el);
        reported.delete(el);
        visibleElements.delete(el);
        notify();
      };
    },

    isDeclared(scope) {
      return containers.has(scope);
    },

    isVisible: visibleNow,

    isScopeInView: scopeInViewNow,

    hasMore(scope) {
      for (const [el, owner] of elementScope) {
        if (owner === scope && !visibleNow(el)) return true;
      }
      return false;
    },

    setVisible(el, visible) {
      if (markVisible(el, visible)) notify();
    },

    setScopeInView(scope, inView) {
      if (markScopeInView(scope, inView)) notify();
    },

    activeScopes() {
      const active = new Set<string>();
      for (const scope of containers.keys()) {
        if (scopeInViewNow(scope)) active.add(scope);
      }
      return active;
    },

    onChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    destroy() {
      for (const observer of elementObservers.values()) observer.disconnect();
      for (const observer of pageObservers.values()) observer.disconnect();
      elementObservers.clear();
      pageObservers.clear();
      containers.clear();
      elementScope.clear();
      reported.clear();
      visibleElements.clear();
      reportedScopes.clear();
      inViewScopes.clear();
      pending.clear();
      listeners.clear();
    },
  };
}

/** 作用域容器在 DOM 上留的标记，子元素靠它「继承」作用域 */
export const SCOPE_ATTR = "data-pageelf-scope";

/** 从元素本身向上找最近的作用域容器 */
export function nearestScope(el: Element): string | undefined {
  const host = el.closest?.(`[${SCOPE_ATTR}]`);
  return host?.getAttribute(SCOPE_ATTR) ?? undefined;
}
