export interface Todo {
  id: string;
  text: string;
  done: boolean;
}

const INITIAL: readonly Todo[] = [
  // 两条同名待办：行内动作必须靠记录 id 区分，不能靠文案。
  { id: "t1", text: "买牛奶", done: false },
  { id: "t2", text: "买牛奶", done: true },
  { id: "t3", text: "写周报", done: false },
];

/** 三端共用同一份业务状态；适配器只负责把这份状态画成各自的 UI。 */
export class TodoModel {
  private rows: readonly Todo[];
  private nextId = INITIAL.length;
  private readonly listeners = new Set<() => void>();

  constructor(seed: readonly Todo[] = INITIAL) {
    this.rows = seed.map((todo) => ({ ...todo }));
    for (const todo of seed) {
      const id = Number(todo.id.replace(/^t/, ""));
      if (Number.isFinite(id)) this.nextId = Math.max(this.nextId, id);
    }
  }

  readonly snapshot = (): readonly Todo[] => this.rows;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  add(text: string): void {
    const value = text.trim();
    if (!value) return;
    this.rows = [...this.rows, { id: `t${++this.nextId}`, text: value, done: false }];
    this.emit();
  }

  toggle(id: string): void {
    this.rows = this.rows.map((todo) => (todo.id === id ? { ...todo, done: !todo.done } : todo));
    this.emit();
  }

  remove(id: string): void {
    this.rows = this.rows.filter((todo) => todo.id !== id);
    this.emit();
  }

  clearDone(): void {
    this.rows = this.rows.filter((todo) => !todo.done);
    this.emit();
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }
}
