import { mount } from "@vue/test-utils";
import { createExecutor, createPolicy } from "@plingjs/core";
import { afterEach, describe, expect, it } from "vitest";
import { createPling } from "@plingjs/vue";
import IntegratedAgent from "../src/components/IntegratedAgent.vue";
import { createMockApi, createSeedWorkspace, type StoragePort } from "../src/domain/mock-api";

const mounted: Array<{ unmount: () => void; destroy: () => void }> = [];
const instant = async () => {};

function setup(page = "课程管理", now?: () => Date) {
  const values = new Map<string, string>();
  const storage: StoragePort = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value); },
    removeItem: (key) => { values.delete(key); },
  };
  const api = createMockApi({ storage, delay: instant, ...(now ? { now } : {}) });
  const pling = createPling({ presence: false, ui: { locale: "zh-CN" }, onWarn: () => {} });
  const wrapper = mount(IntegratedAgent, {
    attachTo: document.body,
    props: { api, data: createSeedWorkspace(now?.()), page },
    global: { plugins: [pling.plugin] },
  });
  mounted.push({ unmount: () => wrapper.unmount(), destroy: () => pling.destroy() });
  return { api, pling, wrapper };
}

afterEach(() => {
  while (mounted.length) {
    const entry = mounted.pop();
    entry?.unmount();
    entry?.destroy();
  }
});

describe("Bingcao Pling integration", () => {
  it("registers task goals, bounded state, and business actions", () => {
    const { pling } = setup();
    const ids = pling.registry.snapshot().actions.map((action) => action.id);
    expect(ids).toEqual(expect.arrayContaining([
      "merchant.find_students", "merchant.get_student_cards", "merchant.create_course", "merchant.add_teacher",
      "merchant.open_section", "merchant.update_course_defaults",
      "merchant.check_teacher_slot",
      "merchant.open_private_availability",
      "merchant.book_private_lesson", "merchant.create_card_template", "merchant.issue_membership_card",
    ]));
    expect(pling.registry.get("merchant.schedule_group_lesson")).toBeTruthy();
    expect(pling.registry.snapshot().unavailable.map((action) => action.id)).toContain("merchant.schedule_group_lesson");
    expect(pling.registry.get("merchant.activate_membership_card")).toBeTruthy();
    expect(pling.task.list().map((task) => task.id)).toEqual(expect.arrayContaining([
      "merchant.create-course", "merchant.schedule-group-class", "merchant.book-private-lesson",
      "merchant.issue-membership-card", "merchant.lookup-student-cards",
    ]));
    const cardTask = pling.task.get("merchant.issue-membership-card")?.definition;
    expect(cardTask?.constraints?.join(" ")).toContain("模板创建成功后刷新当前数据");
    expect(cardTask?.successCriteria).toHaveLength(2);
    const state = pling.registry.snapshot().state;
    expect(JSON.stringify(state)).not.toContain("13910001234");
    expect(JSON.stringify(state)).not.toContain("s-lin");

    const scheduling = setup("团课排课");
    const schedulingIds = scheduling.pling.registry.snapshot().actions.map((action) => action.id);
    expect(schedulingIds).toEqual(expect.arrayContaining([
      "merchant.preview_group_lesson_series",
      "merchant.create_group_lesson_series",
    ]));
  });

  it("requires confirmation for every write and uses current human-readable choices", () => {
    const { pling } = setup();
    const actions = pling.registry.snapshot().actions;
    const writes = actions.filter((action) => action.kind === "write");
    expect(writes.length).toBeGreaterThanOrEqual(7);
    expect(writes.every((action) => action.approval === "ask")).toBe(true);
    const courseSchema = pling.registry.get("merchant.create_course")?.resolveParams?.();
    expect((courseSchema?.properties?.teacherId as { enum?: string[] })?.enum).toContain("t-chen");
    const studentSchema = pling.registry.get("merchant.issue_membership_card")?.resolveParams?.();
    expect((studentSchema?.properties?.studentId as { enum?: string[] })?.enum).toContain("s-lin");
    expect(pling.registry.get("merchant.activate_membership_card")?.descriptor.modelVisible).not.toBe(false);
    expect(pling.registry.snapshot().unavailable.map((action) => action.id)).toContain("merchant.activate_membership_card");
  });

  it("keeps page navigation within the active business task", async () => {
    const { pling } = setup();
    pling.task.activate("merchant.schedule-group-class");
    const executor = createExecutor({ registry: pling.registry, policy: createPolicy(async () => true) });

    const unrelated = await executor.execute("merchant.open_section", JSON.stringify({ section: "overview" }));
    expect(unrelated).toMatchObject({ error: { code: "EXECUTION_FAILED" } });
    expect(JSON.stringify(unrelated)).toContain("当前正在处理“安排团课”");

    const relevant = await executor.execute("merchant.open_section", JSON.stringify({ section: "group-lessons" }));
    expect(relevant).toMatchObject({ result: { ok: true, data: { opened: "团课排课" } } });
  });

  it("requires the affected schedule page to be visible before a write can run", async () => {
    const { api, pling, wrapper } = setup("课程管理", () => new Date("2026-11-11T04:00:00.000Z"));
    const executor = createExecutor({ registry: pling.registry, policy: createPolicy(async () => true) });
    const args = JSON.stringify({ courseId: "c-yoga-basic", teacherId: "t-chen", date: "2026-11-12", start: "15:00", room: "瑜伽房 A", capacity: 8 });

    const hiddenPage = await executor.execute("merchant.schedule_group_lesson", args);
    expect(hiddenPage).toMatchObject({ error: { code: "ACTION_UNAVAILABLE" } });
    expect(JSON.stringify(hiddenPage)).toContain("请先打开团课排课页面");

    await wrapper.setProps({ page: "团课排课" });
    const visiblePage = await executor.execute("merchant.schedule_group_lesson", args);
    expect(visiblePage).toMatchObject({ result: { ok: true } });
    expect((await api.read()).lessons.some((item) => item.date === "2026-11-12" && item.start === "15:00")).toBe(true);
  });

  it("executes the confirmed natural-business action through the same mock service", async () => {
    const { api, pling, wrapper } = setup();
    const executor = createExecutor({ registry: pling.registry, policy: createPolicy(async () => true) });
    const result = await executor.execute("merchant.create_course", JSON.stringify({
      name: "孕妇瑜伽体验课", category: "孕产", teacherId: "t-zhao", cardTemplateId: "card-pregnancy",
      difficulty: 2, duration: 60, price: 198, intro: "适合孕中期的温和练习。", capacity: 8, minimumEnrollment: 2,
    }));

    expect(result).toMatchObject({ result: { ok: true } });
    const createdCourse = (await api.read()).courses[0]!;
    expect(createdCourse).toMatchObject({ name: "孕妇瑜伽体验课", teacherId: "t-zhao", capacity: 8, minimumEnrollment: 2, deductionCount: 1, notifications: [120] });
    expect(wrapper.emitted("openCourse")?.[0]).toEqual([createdCourse.id]);

    const lessonBefore = (await api.read()).lessons.find((item) => item.id === "l-401");
    const updated = await executor.execute("merchant.update_course_defaults", JSON.stringify({ courseId: "c-yoga-basic", duration: 75, room: "瑜伽房 C" }));
    expect(updated).toMatchObject({ result: { ok: true } });
    expect((await api.read()).courses.find((item) => item.id === "c-yoga-basic")).toMatchObject({ duration: 75, room: "瑜伽房 C" });
    expect((await api.read()).lessons.find((item) => item.id === "l-401")).toEqual(lessonBefore);
  });

  it("keeps duplicate-name lookup read-only and asks for identity clarification", async () => {
    const { pling } = setup();
    const executor = createExecutor({ registry: pling.registry, policy: createPolicy(async () => true) });
    const result = await executor.execute("merchant.get_student_cards", JSON.stringify({ query: "林悦" }));
    expect(result).toMatchObject({ result: { ok: true, data: { found: false, needsClarification: true, candidates: [{ name: "林悦", phone: "139****1234" }, { name: "林悦", phone: "139****4321" }] } } });
  });

  it("previews repeating dates in the business timezone, then creates the full series", async () => {
    const fixedNow = () => new Date("2031-01-01T04:00:00.000Z");
    const { api, pling, wrapper } = setup("团课排课", fixedNow);
    const executor = createExecutor({ registry: pling.registry, policy: createPolicy(async () => true) });
    const args = JSON.stringify({
      courseId: "c-yoga-basic",
      teacherId: "t-wang",
      weekday: 2,
      weeks: 3,
      start: "13:00",
      duration: 60,
      room: "小教室 C",
      capacity: 10,
    });

    const before = (await api.read()).lessons.length;
    const preview = await executor.execute("merchant.preview_group_lesson_series", args);
    expect(preview).toMatchObject({
      result: { ok: true, data: { timezone: "Asia/Shanghai", dates: ["2031-01-07", "2031-01-14", "2031-01-21"], available: true } },
    });
    expect((await api.read()).lessons).toHaveLength(before);

    const created = await executor.execute("merchant.create_group_lesson_series", args);
    expect(created).toMatchObject({
      result: { ok: true, data: { created: true, count: 3, timezone: "Asia/Shanghai", dates: ["2031-01-07", "2031-01-14", "2031-01-21"] } },
    });
    await wrapper.setProps({ data: await api.read() });
    expect((await api.read()).lessons.filter((lesson) => lesson.start === "13:00" && lesson.date.startsWith("2031-01"))).toHaveLength(3);
  });

  it("opens private time and completes a matching student booking without deducting visits", async () => {
    const { api, pling, wrapper } = setup("私教排课", () => new Date("2026-11-11T04:00:00.000Z"));
    const executor = createExecutor({ registry: pling.registry, policy: createPolicy(async () => true) });
    const opened = await executor.execute("merchant.open_private_availability", JSON.stringify({ teacherId: "t-lin", date: "2026-11-12", start: "13:00", end: "14:00" }));
    expect(opened).toMatchObject({ result: { ok: true } });
    await wrapper.setProps({ data: await api.read() });
    const slot = (await api.read()).privateAvailability.find((item) => item.date === "2026-11-12" && item.start === "13:00")!;
    const beforeResult = await api.getStudentCards("s-lin");
    const before = beforeResult.kind === "one" ? beforeResult.student.activeCards : 0;
    const booked = await executor.execute("merchant.book_private_lesson", JSON.stringify({ availabilityId: slot.id, courseId: "c-private-assessment", studentQuery: "s-lin" }));

    expect(booked).toMatchObject({ result: { ok: true } });
    expect((await api.read()).privateAvailability.find((item) => item.id === slot.id)?.status).toBe("booked");
    const afterResult = await api.getStudentCards("s-lin");
    expect(afterResult.kind === "one" ? afterResult.student.activeCards : 0).toBe(before);
  });

  it("creates, issues, and activates a deferred stored-value card through Pling actions", async () => {
    const { api, pling, wrapper } = setup();
    const executor = createExecutor({ registry: pling.registry, policy: createPolicy(async () => true) });
    const created = await executor.execute("merchant.create_card_template", JSON.stringify({ name: "储值体验卡", kind: "stored-value", price: 500, storedValue: 800, validityDays: 180, applicable: "瑜伽 / 普拉提", maxPerStudent: 2, opensImmediately: false }));
    expect(created).toMatchObject({ result: { ok: true } });
    const template = (await api.read()).cardTemplates.find((item) => item.name === "储值体验卡")!;
    const issueSchema = pling.registry.get("merchant.issue_membership_card")?.resolveParams?.();
    expect((issueSchema?.properties?.templateId as { enum?: string[] })?.enum).toContain(template.id);

    const issued = await executor.execute("merchant.issue_membership_card", JSON.stringify({ studentId: "s-zhou", templateId: template.id }));
    expect(issued).toMatchObject({ result: { ok: true } });
    const issuedCard = (await api.read()).students.find((item) => item.id === "s-zhou")!.cards[0]!;
    expect(issuedCard).toMatchObject({ status: "pending", balance: 800, expiresOn: "" });
    await wrapper.setProps({ data: await api.read() });

    const activated = await executor.execute("merchant.activate_membership_card", JSON.stringify({ card: `s-zhou|${issuedCard.id}` }));
    expect(activated).toMatchObject({ result: { ok: true } });
    expect(wrapper.emitted("showStudentCards")?.[0]).toEqual(["s-zhou"]);
    expect((await api.read()).students.find((item) => item.id === "s-zhou")!.cards[0]).toMatchObject({ status: "active", balance: 800 });
  });
});
