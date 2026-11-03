import { describe, expect, it } from "vitest";
import { destroyAll, mountAll, projectSnapshot, type AdapterHarness } from "./harness";

async function withAdapters(read: (items: AdapterHarness[]) => Promise<void>): Promise<void> {
  const items = await mountAll();
  try {
    await read(items);
  } finally {
    await destroyAll(items);
  }
}

function expectAllEqual(items: readonly AdapterHarness[], projection: ReturnType<typeof projectSnapshot>): void {
  for (const item of items) {
    expect(projectSnapshot(item.snapshot()), `${item.name} 的快照与 React 不一致`).toEqual(projection);
  }
}

describe("Vue / React / Vanilla 跨适配器契约", () => {
  it("同一份声明投影出同一组动作、记录与不可用原因", async () => {
    await withAdapters(async (items) => {
      const projection = projectSnapshot(items[0]!.snapshot());

      expect(projection.actions.map((action) => action.id)).toEqual([
        "add_todo",
        "clear_completed",
        "complete@t1",
        "complete@t2",
        "complete@t3",
        "draft",
        "remove@t1",
        "remove@t2",
        "remove@t3",
      ]);
      expect(projection.records.map((record) => record.id)).toEqual(["t1", "t2", "t3"]);
      expect(projection.records[0]!.fields).toEqual({ text: "买牛奶", done: false });
      expect(projection.records[1]!.fields).toEqual({ text: "买牛奶", done: true });
      expect(projection.recordIds).toEqual(["t1", "t2", "t3"]);
      expect(projection.unavailable).toMatchObject([{ id: "sync" }]);

      const remove = projection.actions.find((action) => action.id === "remove@t1");
      expect(remove).toMatchObject({
        primitive: "click",
        description: 'Click "删除"',
        kind: "danger",
        approval: "ask-always",
        source: "derived",
      });

      expectAllEqual(items, projection);
    });
  });

  it("动态新增 / 删除 / 勾选后，记录、派生 id 与业务结果三端一致", async () => {
    await withAdapters(async (items) => {
      for (const item of items) {
        const added = await item.execute("add_todo", { text: "遛狗" });
        expect(added.result, item.name).toMatchObject({ result: { ok: true } });
        const afterAdd = projectSnapshot(item.snapshot());
        expect(afterAdd.records.map((record) => record.id), item.name).toContain("t4");
        expect(afterAdd.actions.map((action) => action.id), item.name).toEqual(expect.arrayContaining([
          "complete@t4",
          "remove@t4",
        ]));

        // t1 / t2 文案相同，但 id 不同：删除 t2 不能误伤 t1。
        const removed = await item.execute("remove@t2");
        expect(removed.result, item.name).toMatchObject({ result: { ok: true } });
        const afterRemove = projectSnapshot(item.snapshot());
        expect(afterRemove.records.map((record) => record.id), item.name).toEqual(["t1", "t3", "t4"]);
        expect(afterRemove.actions.map((action) => action.id), item.name).not.toEqual(expect.arrayContaining([
          "complete@t2",
          "remove@t2",
        ]));

        const completed = await item.execute("complete@t3");
        expect(completed.result, item.name).toMatchObject({ result: { ok: true } });
        expect(item.model.snapshot().find((todo) => todo.id === "t3")?.done, item.name).toBe(true);
      }

      const projection = projectSnapshot(items[0]!.snapshot());
      expect(projection.records.map((record) => record.id)).toEqual(["t1", "t3", "t4"]);
      expect(projection.records.find((record) => record.id === "t3")?.fields).toEqual({
        text: "写周报",
        done: true,
      });
      expectAllEqual(items, projection);
    });
  });

  it("未知动作、不可用、参数错误与确认闸门返回同一套错误契约", async () => {
    await withAdapters(async (items) => {
      const observed = [] as Array<{
        name: string;
        unknown: string;
        unavailable: string;
        invalid: string;
        denied: string;
        request: unknown;
        allowed: string;
      }>;

      for (const item of items) {
        const unknown = await item.execute("not_registered");
        const unavailable = await item.execute("sync");
        const invalid = await item.execute("add_todo", {});
        const denied = await item.execute("remove@t1", {}, false);

        expect(unknown.result, item.name).toMatchObject({ error: { code: "ACTION_NOT_FOUND" } });
        expect(unavailable.result, item.name).toMatchObject({ error: { code: "ACTION_UNAVAILABLE" } });
        expect(invalid.result, item.name).toMatchObject({ error: { code: "INVALID_PARAMS" } });
        expect(denied.result, item.name).toMatchObject({ error: { code: "PERMISSION_DENIED" } });
        expect(denied.requests, item.name).toHaveLength(1);
        expect(denied.requests[0], item.name).toMatchObject({
          id: "remove@t1",
          kind: "danger",
          approval: "ask-always",
          description: 'Click "删除"',
        });
        expect(item.model.snapshot().some((todo) => todo.id === "t1"), item.name).toBe(true);

        const allowed = await item.execute("remove@t1", {}, true);
        expect(allowed.result, item.name).toMatchObject({ result: { ok: true } });
        expect(item.model.snapshot().some((todo) => todo.id === "t1"), item.name).toBe(false);

        observed.push({
          name: item.name,
          unknown: "error" in unknown.result ? unknown.result.error.code : "ok",
          unavailable: "error" in unavailable.result ? unavailable.result.error.code : "ok",
          invalid: "error" in invalid.result ? invalid.result.error.code : "ok",
          denied: "error" in denied.result ? denied.result.error.code : "ok",
          request: {
            id: denied.requests[0]!.id,
            kind: denied.requests[0]!.kind,
            approval: denied.requests[0]!.approval,
            description: denied.requests[0]!.description,
          },
          allowed: "error" in allowed.result ? allowed.result.error.code : "ok",
        });
      }

      const baseline = observed[0]!;
      const contractOf = (row: (typeof observed)[number]) => ({
        unknown: row.unknown,
        unavailable: row.unavailable,
        invalid: row.invalid,
        denied: row.denied,
        request: row.request,
        allowed: row.allowed,
      });
      for (const row of observed.slice(1)) {
        expect(contractOf(row), row.name).toEqual(contractOf(baseline));
      }
    });
  });

  it("卸载 / destroy 后动作、记录与 DOM 标记都清干净", async () => {
    const items = await mountAll();
    try {
      for (const item of items) {
        await item.destroy();
        const snapshot = item.snapshot();
        expect(snapshot.actions, item.name).toHaveLength(0);
        expect(snapshot.recordsTotal, item.name).toBe(0);
        expect(item.host.querySelector("[data-pling-record]"), item.name).toBeNull();
        expect(item.host.querySelector("[data-pling-derived]"), item.name).toBeNull();
      }
    } finally {
      await destroyAll(items);
    }
  });
});
