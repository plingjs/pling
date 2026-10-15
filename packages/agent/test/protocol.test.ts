import { describe, expect, it } from "vitest";
import type { ActionView } from "@pageelf/core";
import { buildProtocol, toolNameOf } from "../src/protocol";

const action = (id: string, extra: Partial<ActionView> = {}): ActionView => ({
  id,
  primitive: "click",
  description: `${id} 的说明`,
  kind: "write",
  approval: "ask",
  params: { type: "object", properties: {}, required: [] },
  fidelity: "high",
  ...extra,
});

describe("模型协议层：id ↔ function name", () => {
  it("把非法字符换成下划线，并保证首字符是字母", () => {
    expect(toolNameOf("approve@order:SO-1001")).toBe("approve_order_SO-1001");
    expect(toolNameOf("1st_action")).toBe("t_1st_action");
  });

  it("超长 id 截断到 64 字符以内", () => {
    expect(toolNameOf("a".repeat(200)).length).toBe(64);
  });

  it("派生名唯一：不同 id 撞名时加后缀，且能双向查回", () => {
    const protocol = buildProtocol([action("approve@order:1"), action("approve_order_1")]);
    const names = [...protocol.idToName.values()];
    expect(new Set(names).size).toBe(2);

    for (const [name, id] of protocol.nameToId) {
      expect(protocol.idToName.get(id)).toBe(name);
    }
  });

  it("工具描述带上原语 / 风险，非 high 时还带保真度与区域", () => {
    const protocol = buildProtocol([
      action("remove@row:t3", { kind: "danger", fidelity: "low", scope: "rows" }),
    ]);
    const description = protocol.tools[0]!.function.description;
    expect(description).toContain("原语: click");
    expect(description).toContain("风险: danger");
    expect(description).toContain("保真度: low");
    expect(description).toContain("区域: rows");
  });

  it("重复 id 只出一个工具", () => {
    expect(buildProtocol([action("dup"), action("dup")]).tools).toHaveLength(1);
  });
});
