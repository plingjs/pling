import { inject, provide, ref, type InjectionKey } from "vue";
import { useTodos } from "./todos";

/**
 * 拖拽排序：**交互**在业务侧，**顺序**在 `todos.moveToIndex`。
 *
 * 为什么用 HTML5 拖放（`draggable` + `dragstart` / `dragover` / `drop`）而不是 pointer 事件：
 * 浏览器自己负责命中测试 —— `dragover` 的目标元素就是「现在拖到了哪一行」，
 * 我们不用算几何（也没有 `elementFromPoint` 这种在测试环境里拿不到东西的依赖）。
 *
 * 拖到哪就搬到哪（**活体重排**）：悬停到某一行时立刻把它挪到那一行的位置，
 * 松手只是结束手势 —— 所以「拖到哪就是哪」是所见即所得，不需要「幽灵占位图」。
 *
 * 已知限制：HTML5 拖放在触屏浏览器上不触发（要触屏就得换 pointer events）；键盘也不行。
 */
export interface DragSort {
  /** 正在被拖的那条 */
  readonly dragId: { value: string | null };
  /** 此刻悬停在哪一条上（用来画落点） */
  readonly overId: { value: string | null };
  start(event: DragEvent, id: string): void;
  over(event: DragEvent, id: string): void;
  drop(event: DragEvent): void;
  end(): void;
}

export function createDragSort(moveToIndex: (id: string, index: number) => boolean, indexOf: (id: string) => number): DragSort {
  const dragId = ref<string | null>(null);
  const overId = ref<string | null>(null);

  const clear = (): void => {
    dragId.value = null;
    overId.value = null;
  };

  return {
    dragId,
    overId,

    start(event, id) {
      dragId.value = id;
      overId.value = null;
      // Firefox / Safari 必须往 dataTransfer 里放点东西才会开始拖（放的是同一个 id）
      event.dataTransfer?.setData("text/plain", id);
      if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
      // 默认的拖拽影像是那个小小的手柄；换成整行好看得多（jsdom 里没有 dataTransfer，跳过）
      const row = (event.target as HTMLElement | null)?.closest?.(".item");
      if (row && typeof event.dataTransfer?.setDragImage === "function") {
        event.dataTransfer.setDragImage(row, 16, 16);
      }
    },

    over(event, id) {
      if (!dragId.value || id === dragId.value) return;
      if (overId.value === id) return;
      overId.value = id;
      // 活体重排：位置立刻变，松手时不用再做什么
      moveToIndex(dragId.value, indexOf(id));
    },

    drop(event) {
      event.stopPropagation();
      clear();
    },

    end() {
      clear();
    },
  };
}

export const DRAG_SORT_KEY: InjectionKey<DragSort> = Symbol("drag-sort");

/** 由列表组件在 setup 里调用（一份列表一份拖拽状态） */
export function provideDragSort(): DragSort {
  const todos = useTodos();
  const drag = createDragSort(
    (id, index) => todos.moveToIndex(id, index),
    (id) => todos.items.value.findIndex((todo) => todo.id === id),
  );
  provide(DRAG_SORT_KEY, drag);
  return drag;
}

export function useDragSort(): DragSort {
  const found = inject(DRAG_SORT_KEY, null);
  if (!found) throw new Error("useDragSort(): 请先在上层调用 provideDragSort()");
  return found;
}
