import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { createPling } from "@plingjs/vue";
import IntegratedAgent from "../src/components/IntegratedAgent.vue";
import { createMockApi, createSeedWorkspace, type StoragePort } from "../src/domain/mock-api";

const mounted: Array<{ unmount: () => void; destroy: () => void }> = [];

function setup() {
  const storageValues = new Map<string, string>();
  const storage: StoragePort = {
    getItem: (key) => storageValues.get(key) ?? null,
    setItem: (key, value) => { storageValues.set(key, value); },
    removeItem: (key) => { storageValues.delete(key); },
  };
  const api = createMockApi({ storage, delay: async () => {} });
  const pling = createPling({ presence: false, ui: { locale: "zh-CN" }, onWarn: () => {} });
  const wrapper = mount(IntegratedAgent, {
    attachTo: document.body,
    props: { api, data: createSeedWorkspace(), page: "课程管理" },
    global: { plugins: [pling.plugin] },
  });
  mounted.push({ unmount: () => wrapper.unmount(), destroy: () => pling.destroy() });
  return { pling, wrapper };
}

afterEach(() => {
  while (mounted.length) {
    const entry = mounted.pop();
    entry?.unmount();
    entry?.destroy();
  }
});

describe("Bingcao Pling integration", () => {
  it("registers bounded task goals and the seven declared business actions", () => {
    const { pling } = setup();
    const actions = pling.registry.snapshot().actions;
    const ids = actions.map((action) => action.id);

    expect(ids).toEqual(expect.arrayContaining([
      "merchant.find_students",
      "merchant.get_student_cards",
      "merchant.create_course",
      "merchant.add_teacher",
      "merchant.check_teacher_slot",
      "merchant.schedule_group_lesson",
      "merchant.schedule_private_lesson",
    ]));
    expect(pling.task.list().map((task) => task.id)).toEqual(expect.arrayContaining([
      "merchant.create-course",
      "merchant.schedule-class",
      "merchant.schedule-private-lesson",
      "merchant.lookup-student-card",
    ]));
  });

  it("requires confirmation for all business writes and offers current teacher/card choices", () => {
    const { pling } = setup();
    const actions = Object.fromEntries(pling.registry.snapshot().actions.map((action) => [action.id, action]));
    const createCourse = actions["merchant.create_course"]!;
    const schedule = actions["merchant.schedule_group_lesson"]!;
    const privateSchedule = actions["merchant.schedule_private_lesson"]!;

    expect(createCourse.kind).toBe("write");
    expect(createCourse.approval).toBe("ask");
    expect(schedule.kind).toBe("write");
    expect(schedule.approval).toBe("ask");
    expect(privateSchedule.kind).toBe("write");
    expect(privateSchedule.approval).toBe("ask");
    expect(pling.registry.get("merchant.create_course")?.descriptor.confirm).toBe(true);
    expect(pling.registry.get("merchant.add_teacher")?.descriptor.confirm).toBe(true);
    const courseSchema = pling.registry.get("merchant.create_course")?.resolveParams?.();
    expect((courseSchema?.properties?.teacherId as { enum?: string[] })?.enum).toContain("t-chen");
    const groupSchema = pling.registry.get("merchant.schedule_group_lesson")?.resolveParams?.();
    expect((groupSchema?.properties?.courseId as { enum?: string[] })?.enum).not.toContain("c-private-assessment");
    const privateSchema = pling.registry.get("merchant.schedule_private_lesson")?.resolveParams?.();
    expect((privateSchema?.properties?.courseId as { enum?: string[] })?.enum).toEqual(["c-private-assessment"]);
  });
});
