import { mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, type Pinia } from "pinia";
import { describe, expect, it } from "vitest";
import { nextTick, type Plugin } from "vue";
import { createPageelf } from "@pageelf/vue";
import LegacyWorkspace from "../legacy/components/OrderWorkspace.vue";
import MigratedWorkspace from "../src/components/OrderWorkspace.vue";
import { useActivityStore } from "../src/stores/activityStore";
import { useOrderStore } from "../src/stores/orderStore";

// 迁移演练的第一条底线：**业务行为一个字都不能变**。
//
// 做法：拿同一套「人在页面上的操作」分别驱动迁移前（legacy）和迁移后（src）的页面，
// 比对最终可观测结果。两个版本跑出不同的东西 = 迁移失败。
interface Variant {
  pinia: Pinia;
  wrapper: VueWrapper;
  warnings: string[];
}

async function mountVariant(kind: "legacy" | "migrated"): Promise<Variant> {
  const pinia = createPinia();
  const warnings: string[] = [];
  const Component = kind === "legacy" ? LegacyWorkspace : MigratedWorkspace;
  const plugins: Plugin[] = [pinia];

  if (kind === "migrated") {
    const pageelf = createPageelf(undefined, { onWarn: (message) => warnings.push(message) });
    plugins.push(pageelf.plugin);
  }

  const wrapper = mount(Component, { attachTo: document.body, global: { plugins } });
  await nextTick();
  return { pinia, wrapper, warnings };
}

const rowIds = (wrapper: VueWrapper): string[] =>
  wrapper.findAll("tbody tr").map((row) => row.attributes("data-order")!);

const statusOf = (wrapper: VueWrapper, id: string): string =>
  wrapper.findAll("tbody tr").find((row) => row.attributes("data-order") === id)!.findAll("td")[3]!.text();

const searchBox = (wrapper: VueWrapper) => wrapper.find("input.pe-input__field");

function buttonByText(wrapper: VueWrapper, text: string) {
  const found = wrapper.findAll("button").find((button) => button.text().includes(text));
  if (!found) throw new Error(`找不到文案包含「${text}」的按钮`);
  return found;
}

async function pickStatus(wrapper: VueWrapper, label: string): Promise<void> {
  await wrapper.find(".pe-select__trigger").trigger("click");
  const option = wrapper.findAll(".pe-select__option").find((item) => item.text().includes(label));
  if (!option) throw new Error(`下拉里没有「${label}」`);
  await option.trigger("click");
}

/** 一套「人怎么用这个页面」的脚本，两个版本跑同一套 */
async function drive({ pinia, wrapper }: Variant) {
  const order = useOrderStore(pinia);
  const activity = useActivityStore(pinia);

  const initial = { first: rowIds(wrapper)[0], count: rowIds(wrapper).length };

  await buttonByText(wrapper, "金额").trigger("click");
  await nextTick();
  const sorted = { first: rowIds(wrapper)[0], count: rowIds(wrapper).length };

  await searchBox(wrapper).setValue("SO-1005");
  await searchBox(wrapper).trigger("keydown.enter");
  await nextTick();
  const searched = { first: rowIds(wrapper)[0], count: rowIds(wrapper).length };

  await searchBox(wrapper).setValue("");
  await buttonByText(wrapper, "搜索").trigger("click");
  await pickStatus(wrapper, "待审批");
  await nextTick();
  const filtered = { count: rowIds(wrapper).length, status: String(order.status) };

  await pickStatus(wrapper, "全部状态");
  await nextTick();
  const target = "SO-1042";
  const row = wrapper.findAll("tbody tr").find((item) => item.attributes("data-order") === target)!;
  await row.findAll("button")[0]!.trigger("click");
  await nextTick();
  const approved = { status: statusOf(wrapper, target), activity: activity.entries.map((entry) => entry.id) };

  await row.findAll("button")[1]!.trigger("click");
  await nextTick();
  const removed = { count: rowIds(wrapper).length, has1042: rowIds(wrapper).includes(target) };

  return { initial, sorted, searched, filtered, approved, removed };
}

/** 去掉编译期注入的 scope id（两个副本的 hash 不同，但它不属于业务结构） */
const normalize = (html: string): string => html.replace(/ data-v-[0-9a-f]+=""/g, "");

describe("迁移前后行为一致（legacy ↔ src）", () => {
  it("同一套操作，两个版本产出完全相同的结果", async () => {
    const legacy = await mountVariant("legacy");
    const migrated = await mountVariant("migrated");

    const before = await drive(legacy);
    const after = await drive(migrated);

    expect(after).toEqual(before);
    // 顺带钉住数字，防止「两边一起错」
    expect(before.initial).toEqual({ first: "SO-1042", count: 42 });
    expect(before.sorted.first).toBe("SO-1001");
    expect(before.searched).toEqual({ first: "SO-1005", count: 1 });
    expect(before.filtered).toEqual({ count: 14, status: "pending" });
    expect(before.approved.status).toBe("已通过");
    expect(before.removed).toEqual({ count: 41, has1042: false });
  });

  it("迁移后注册期没有告警（声明全部落到了能执行的目标上）", async () => {
    const migrated = await mountVariant("migrated");
    expect(migrated.warnings).toEqual([]);
  });

  it("组件库仍是无名的 —— 迁移没有为了接入而改组件库", async () => {
    const legacy = await mountVariant("legacy");
    const migrated = await mountVariant("migrated");
    expect(normalize(migrated.wrapper.find(".pe-select").html())).toBe(
      normalize(legacy.wrapper.find(".pe-select").html()),
    );
    expect(normalize(migrated.wrapper.find(".pe-input").html())).toBe(
      normalize(legacy.wrapper.find(".pe-input").html()),
    );
  });
});
