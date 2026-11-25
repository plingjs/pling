import { describe, expect, it } from "vitest";
import { createMockApi, createSeedWorkspace, type StoragePort } from "../src/domain/mock-api";

function memoryStorage(): StoragePort {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value); },
    removeItem: (key) => { values.delete(key); },
  };
}

const instant = async () => {};

describe("Bingcao mock business API", () => {
  it("persists created courses in localStorage and reads them from a new API instance", async () => {
    const storage = memoryStorage();
    const api = createMockApi({ storage, delay: instant });
    const created = await api.createCourse({
      name: "孕妇瑜伽体验",
      category: "孕产",
      teacherId: "t-chen",
      cardTemplateId: "card-pregnancy",
      difficulty: 2,
      duration: 60,
      price: 198,
      intro: "适合孕中期的温和练习。",
    });

    expect(created.status).toBe("published");
    expect((await createMockApi({ storage, delay: instant }).read()).courses[0]?.name).toBe("孕妇瑜伽体验");
  });

  it("returns masked candidates for duplicate student names instead of selecting an ID", async () => {
    const api = createMockApi({ storage: memoryStorage(), delay: instant });
    const students = await api.findStudents("林悦");
    const cards = await api.getStudentCards("林悦");

    expect(students).toHaveLength(2);
    expect(students.every((student) => student.phone.includes("****"))).toBe(true);
    expect(cards.kind).toBe("many");
  });

  it("resolves a unique student by phone suffix and returns only that student's cards", async () => {
    const api = createMockApi({ storage: memoryStorage(), delay: instant });
    const result = await api.getStudentCards("1234");

    expect(result.kind).toBe("one");
    if (result.kind === "one") {
      expect(result.student.phone).toBe("139****1234");
      expect(result.cards.map((card) => card.name)).toEqual(["瑜伽月卡", "私教体验卡"]);
    }
  });

  it("detects overlapping lessons for the same teacher and leaves other teachers available", async () => {
    const api = createMockApi({ storage: memoryStorage(), delay: instant });
    const today = (await api.read()).lessons[0]!.date;

    expect(await api.checkTeacherSlot("t-chen", today, "10:30", 45)).toMatchObject({ available: false });
    expect(await api.checkTeacherSlot("t-lin", today, "10:30", 45)).toMatchObject({ available: true, conflicts: [] });
  });

  it("rejects overlapping schedule creation and allows an available slot", async () => {
    const api = createMockApi({ storage: memoryStorage(), delay: instant });
    const today = (await api.read()).lessons[0]!.date;
    const conflicting = { courseId: "c-yoga-basic", teacherId: "t-chen", date: today, start: "10:30", duration: 60, room: "瑜伽房 B", capacity: 8 };
    await expect(api.createLesson(conflicting)).rejects.toThrow("老师该时段已有安排");

    const created = await api.createLesson({ ...conflicting, teacherId: "t-wang", start: "11:30" });
    expect(created.booked).toBe(0);
    expect((await api.read()).lessons.some((lesson) => lesson.id === created.id)).toBe(true);
  });

  it("rejects duplicate courses and invalid teacher records at the business boundary", async () => {
    const api = createMockApi({ storage: memoryStorage(), delay: instant });
    await expect(api.createCourse({ name: "瑜伽基础", category: "瑜伽", teacherId: "t-chen", cardTemplateId: "card-month", difficulty: 2, duration: 60, price: 168, intro: "" })).rejects.toThrow("已有同名课程");
    await expect(api.createTeacher({ name: "小林", phone: "123", specialties: ["瑜伽"] })).rejects.toThrow("11 位手机号");
  });

  it("resets persisted changes to the seed workspace", async () => {
    const storage = memoryStorage();
    const api = createMockApi({ storage, delay: instant });
    await api.createTeacher({ name: "新老师", phone: "13800138999", specialties: ["瑜伽"] });
    const reset = await api.reset();

    expect(reset).toEqual(createSeedWorkspace());
    expect((await createMockApi({ storage, delay: instant }).read()).teachers.some((teacher) => teacher.name === "新老师")).toBe(false);
  });
});
