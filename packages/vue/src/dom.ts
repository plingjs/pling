import type { Primitive } from "@pageelf/core";

/**
 * 给模型看的元素简介（`<button.btn>（删除）`）。
 * 原因要能指认「是谁挡住了我 / 谁把我禁用了」，不然模型没法据此行动。
 */
export function describeElement(el: Element): string {
  const tag = el.tagName.toLowerCase();
  const id = el.id ? `#${el.id}` : "";
  const raw = typeof el.className === "string" ? el.className.trim() : "";
  const cls = raw ? `.${raw.split(/\s+/).slice(0, 2).join(".")}` : "";
  const label = (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 16);
  return `<${tag}${id}${cls}>${label ? `（${label}）` : ""}`;
}

/**
 * 元素此刻是否可操作：已挂载 / 未 disabled / 可见。
 *
 * **带原因**是刻意的：模型的世界观只有动作清单，一个按钮从清单里消失，
 * 它就认为「这个页面没这个功能」。给出「disabled / 不可见」这个原因，
 * 它才知道该先去做别的（先勾选、先展开、先关掉弹窗）。
 */
export function checkActionable(el: Element): { available: boolean; reason?: string } {
  if (!el.isConnected) return { available: false, reason: "元素已从页面移除" };
  if ((el as HTMLButtonElement).disabled) return { available: false, reason: "元素被禁用（disabled）" };

  // 层叠的「语义信号」：真实 UI 库打开模态时正是给背景加 inert / aria-hidden
  // （Element Plus、Ant Design 都这么做）。这一层不依赖布局，所以 jsdom 里也成立。
  const inert = el.closest("[inert]");
  if (inert) return { available: false, reason: `元素在 inert 子树里，被 ${describeElement(inert)} 禁用` };
  const ariaHidden = el.closest('[aria-hidden="true"]');
  if (ariaHidden) return { available: false, reason: `元素在 aria-hidden 子树里，被 ${describeElement(ariaHidden)} 隐藏` };
  const hiddenAttr = el.closest("[hidden]");
  if (hiddenAttr) return { available: false, reason: `元素被 hidden 属性隐藏（${describeElement(hiddenAttr)}）` };

  const style = el.ownerDocument.defaultView?.getComputedStyle(el);
  if (style?.display === "none") return { available: false, reason: "元素不可见（display: none）" };
  if (style?.visibility === "hidden") return { available: false, reason: "元素不可见（visibility: hidden）" };
  return { available: true };
}

/** 只要布尔时用这个（老写法保留） */
export function isActionable(el: Element): boolean {
  return checkActionable(el).available;
}

/** 框架无关的 DOM 原语执行（Vue/React/原生共用这一层逻辑） */
export function performPrimitive(el: Element, primitive: Primitive, args: Record<string, unknown>): void {
  const win = el.ownerDocument.defaultView;

  switch (primitive) {
    case "click":
      (el as HTMLElement).click();
      return;

    case "type": {
      const input = el as HTMLInputElement | HTMLTextAreaElement;
      input.focus();
      input.value = String(args.text ?? "");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      return;
    }

    case "select": {
      const select = el as HTMLSelectElement;
      select.value = String(args.value ?? "");
      select.dispatchEvent(new Event("change", { bubbles: true }));
      return;
    }

    case "scroll": {
      const to = String(args.to ?? "element");
      if (to === "top") win?.scrollTo({ top: 0, behavior: "smooth" });
      else if (to === "bottom") win?.scrollTo({ top: el.ownerDocument.body.scrollHeight, behavior: "smooth" });
      else (el as HTMLElement).scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    case "navigate":
      (el as HTMLElement).click();
      return;

    case "press": {
      const key = String(args.key ?? "Enter");
      const init = { key, bubbles: true, cancelable: true };
      el.dispatchEvent(new KeyboardEvent("keydown", init));
      el.dispatchEvent(new KeyboardEvent("keyup", init));
      return;
    }
  }
}
