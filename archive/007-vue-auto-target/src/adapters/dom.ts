import type { Primitive } from "../core/types";

/** 元素此刻是否可操作：已挂载 / 未 disabled / 可见 */
export function isActionable(el: Element): boolean {
  if (!el.isConnected) return false;
  if ((el as HTMLButtonElement).disabled) return false;
  const style = el.ownerDocument.defaultView?.getComputedStyle(el);
  if (style && (style.display === "none" || style.visibility === "hidden")) return false;
  return true;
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
