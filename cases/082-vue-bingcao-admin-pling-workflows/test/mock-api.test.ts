import { describe, expect, it } from "vitest";
import { createMockApi, createSeedWorkspace, type StoragePort } from "../src/domain/mock-api";
import { upcomingWeekdayDates } from "../src/domain/calendar";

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
  it("computes relative weekdays in the business timezone, including the year boundary", () => {
    const now = new Date("2026-11-11T04:00:00.000Z"); // Wednesday, noon in Shanghai
    expect(upcomingWeekdayDates(2, 3, now, "Asia/Shanghai")).toEqual(["2026-11-17", "2026-11-24", "2026-12-01"]);
    expect(upcomingWeekdayDates(2, 2, new Date("2026-11-10T04:00:00.000Z"), "Asia/Shanghai")).toEqual(["2026-11-17", "2026-11-24"]);
  });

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

  it("previews three future weekdays and creates the series as one atomic business operation", async () => {
    const fixedNow = new Date("2031-01-01T04:00:00.000Z"); // Wednesday, noon in Shanghai
    const api = createMockApi({ storage: memoryStorage(), delay: instant, now: () => fixedNow });
    const series = {
      courseId: "c-yoga-basic",
      teacherId: "t-wang",
      weekday: 2,
      weeks: 3,
      start: "13:00",
      duration: 60,
      room: "小教室 C",
      capacity: 10,
    };
    const preview = await api.previewLessonSeries(series);
    expect(preview).toMatchObject({
      dates: ["2031-01-07", "2031-01-14", "2031-01-21"],
      available: true,
      occurrences: [{ available: true }, { available: true }, { available: true }],
    });
    const created = await api.createLessonSeries(series);
    expect(created.map((lesson) => lesson.date)).toEqual(preview.dates);
    expect((await api.read()).lessons.filter((lesson) => created.some((item) => item.id === lesson.id))).toHaveLength(3);
  });

  it("does not partially create a repeated schedule when any date conflicts", async () => {
    const fixedNow = new Date("2031-01-01T04:00:00.000Z");
    const api = createMockApi({ storage: memoryStorage(), delay: instant, now: () => fixedNow });
    const series = {
      courseId: "c-yoga-basic",
      teacherId: "t-chen",
      weekday: 2,
      weeks: 3,
      start: "13:00",
      duration: 60,
      room: "瑜伽房 A",
      capacity: 10,
    };
    await api.createLesson({ ...series, date: "2031-01-14" });
    const before = (await api.read()).lessons.length;
    const preview = await api.previewLessonSeries(series);
    expect(preview.available).toBe(false);
    expect(preview.occurrences.find((item) => item.date === "2031-01-14")?.conflicts).toHaveLength(1);
    await expect(api.createLessonSeries(series)).rejects.toThrow("未创建任何课时");
    expect((await api.read()).lessons).toHaveLength(before);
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

  it("keeps existing group lessons unchanged when future course defaults are edited", async () => {
    const api = createMockApi({ storage: memoryStorage(), delay: instant });
    const before = (await api.read()).lessons.find((lesson) => lesson.id === "l-401")!;
    const course = (await api.read()).courses.find((item) => item.id === "c-yoga-basic")!;
    const updated = await api.updateCourse(course.id, {
      name: course.name,
      category: course.category,
      teacherId: course.teacherId,
      cardTemplateId: course.cardTemplateId,
      difficulty: course.difficulty,
      duration: 75,
      price: course.price,
      intro: course.intro,
      capacity: 15,
    });

    expect(updated.duration).toBe(75);
    expect((await api.read()).lessons.find((lesson) => lesson.id === before.id)).toEqual(before);
  });

  it("opens private availability and requires a unique student with a matching active card", async () => {
    const api = createMockApi({ storage: memoryStorage(), delay: instant, now: () => new Date("2026-11-11T04:00:00.000Z") });
    const slot = await api.createAvailability({ teacherId: "t-lin", date: "2026-11-14", start: "10:00", end: "11:00" });

    await expect(api.bookPrivateLesson({ availabilityId: slot.id, courseId: "c-private-assessment", studentQuery: "林悦" })).rejects.toThrow("姓名重复");
    const booking = await api.bookPrivateLesson({ availabilityId: slot.id, courseId: "c-private-assessment", studentQuery: "s-lin" });
    expect(booking).toMatchObject({ studentId: "s-lin", teacherId: "t-lin", status: "booked" });
    await expect(api.bookPrivateLesson({ availabilityId: slot.id, courseId: "c-private-assessment", studentQuery: "s-lin" })).rejects.toThrow("已不可预约");
    expect((await api.getStudentCards("s-lin")).kind).toBe("one");
  });

  it("creates card templates, issues them to a student, and enforces the per-student limit", async () => {
    const api = createMockApi({ storage: memoryStorage(), delay: instant });
    const template = await api.createCardTemplate({ name: "新生体验卡", kind: "limited-count", price: 99, sessions: 3, validityDays: 30, applicable: "瑜伽团课", maxPerStudent: 1, allowGuestBooking: false, opensImmediately: true, bookingNotice: "提前预约" });
    const issued = await api.issueCard("s-zhou", template.id);

    expect(issued.remaining).toBe(3);
    await expect(api.issueCard("s-zhou", template.id)).rejects.toThrow("限购数量");
  });

  it("keeps deferred cards pending until activation and starts validity on activation", async () => {
    const api = createMockApi({ storage: memoryStorage(), delay: instant });
    const template = await api.createCardTemplate({ name: "待开通体验卡", kind: "limited-count", price: 120, sessions: 2, validityDays: 30, applicable: "瑜伽团课", maxPerStudent: 2, allowGuestBooking: false, opensImmediately: false, bookingNotice: "" });
    const issued = await api.issueCard("s-zhou", template.id);
    expect(issued).toMatchObject({ status: "pending", expiresOn: "" });

    const activated = await api.activateCard("s-zhou", issued.id);
    expect(activated.status).toBe("active");
    expect(activated.expiresOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("stores value-card balance separately from visit count", async () => {
    const api = createMockApi({ storage: memoryStorage(), delay: instant });
    const template = await api.createCardTemplate({ name: "储值体验卡", kind: "stored-value", price: 500, sessions: 0, storedValue: 800, validityDays: 180, applicable: "瑜伽 / 普拉提", maxPerStudent: 2, allowGuestBooking: false, opensImmediately: true, bookingNotice: "" });
    const issued = await api.issueCard("s-zhou", template.id);

    expect(issued).toMatchObject({ status: "active", remaining: 0, balance: 800 });
    await expect(api.createCardTemplate({ name: "零余额卡", kind: "stored-value", price: 100, sessions: 0, storedValue: 0, validityDays: 30, applicable: "瑜伽", maxPerStudent: 1, allowGuestBooking: false, opensImmediately: true, bookingNotice: "" })).rejects.toThrow("储值卡金额");
  });
});
