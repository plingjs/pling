import type {
  CreateCourseInput,
  CreateLessonInput,
  Course,
  Lesson,
  Student,
  StudentCard,
  Teacher,
  WorkspaceData,
} from "./types";

const STORAGE_KEY = "pling:bingcao-admin:workspace:v1";

export interface StoragePort {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface MockApiOptions {
  storage?: StoragePort;
  delay?: (milliseconds: number) => Promise<void>;
  latencyMs?: number;
}

export interface StudentMatch {
  id: string;
  name: string;
  phone: string;
  activeCards: number;
}

export type StudentCardsResult =
  | { kind: "one"; student: StudentMatch; cards: Array<StudentCard & { name: string }> }
  | { kind: "many"; candidates: StudentMatch[] }
  | { kind: "none"; candidates: [] };

export interface SlotCheck {
  available: boolean;
  conflicts: Array<{ id: string; course: string; start: string; end: string; room: string }>;
}

export interface WorkspaceApi {
  read(): Promise<WorkspaceData>;
  findStudents(query: string): Promise<StudentMatch[]>;
  getStudentCards(query: string): Promise<StudentCardsResult>;
  createCourse(input: CreateCourseInput): Promise<Course>;
  createTeacher(input: Pick<Teacher, "name" | "phone" | "specialties">): Promise<Teacher>;
  checkTeacherSlot(teacherId: string, date: string, start: string, duration: number): Promise<SlotCheck>;
  createLesson(input: CreateLessonInput): Promise<Lesson>;
  reset(): Promise<WorkspaceData>;
}

const localDelay = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds));
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function dateOffset(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function createSeedWorkspace(): WorkspaceData {
  const teachers: Teacher[] = [
    { id: "t-chen", name: "陈老师", phone: "13800138021", specialties: ["瑜伽", "孕产瑜伽"], status: "active" },
    { id: "t-lin", name: "林老师", phone: "13800138035", specialties: ["普拉提", "体态修复"], status: "active" },
    { id: "t-wang", name: "王老师", phone: "13800138047", specialties: ["瑜伽", "拉伸"], status: "active" },
    { id: "t-zhao", name: "赵老师", phone: "13800138059", specialties: ["产后恢复"], status: "active" },
    { id: "t-chen-2", name: "陈老师", phone: "13800138062", specialties: ["普拉提"], status: "active" },
  ];
  const cardTemplates = [
    { id: "card-month", name: "瑜伽月卡", sessions: 8, price: 680, validityDays: 45, applicable: "瑜伽团课" },
    { id: "card-10", name: "精品课 10 次卡", sessions: 10, price: 1280, validityDays: 120, applicable: "团课 / 精品课" },
    { id: "card-pregnancy", name: "孕产专项 8 次卡", sessions: 8, price: 1680, validityDays: 90, applicable: "孕产瑜伽" },
    { id: "card-private", name: "私教体验卡", sessions: 3, price: 980, validityDays: 60, applicable: "私教课" },
  ];
  const courses: Course[] = [
    { id: "c-yoga-basic", name: "瑜伽基础", category: "瑜伽", teacherId: "t-chen", cardTemplateId: "card-month", difficulty: 2, duration: 60, price: 168, intro: "从基础呼吸和体式开始，建立稳定的练习节奏。", status: "published" },
    { id: "c-pilates", name: "核心床普拉提", category: "普拉提", teacherId: "t-lin", cardTemplateId: "card-10", difficulty: 3, duration: 50, price: 238, intro: "通过器械训练改善核心稳定与身体控制。", status: "published" },
    { id: "c-prenatal", name: "孕产瑜伽", category: "孕产", teacherId: "t-zhao", cardTemplateId: "card-pregnancy", difficulty: 1, duration: 60, price: 198, intro: "为孕期不同阶段提供温和、安全的练习。", status: "published" },
    { id: "c-private-assessment", name: "私教体态评估", category: "私教", teacherId: "t-lin", cardTemplateId: "card-private", difficulty: 2, duration: 60, price: 680, intro: "一对一评估活动度与体态特点，制定个人练习方案。", status: "published" },
    { id: "c-stretch", name: "午间舒展", category: "瑜伽", teacherId: "t-wang", cardTemplateId: "card-month", difficulty: 1, duration: 45, price: 128, intro: "用简单的拉伸动作缓解久坐带来的紧张。", status: "draft" },
  ];
  const students: Student[] = [
    { id: "s-lin", name: "林悦", phone: "13910001234", joinedOn: dateOffset(-110), cards: [{ id: "sc-101", studentId: "s-lin", templateId: "card-month", remaining: 3, expiresOn: dateOffset(18), status: "active" }, { id: "sc-102", studentId: "s-lin", templateId: "card-private", remaining: 1, expiresOn: dateOffset(33), status: "active" }] },
    { id: "s-zhou", name: "周宁", phone: "13910005678", joinedOn: dateOffset(-84), cards: [{ id: "sc-103", studentId: "s-zhou", templateId: "card-10", remaining: 6, expiresOn: dateOffset(62), status: "active" }] },
    { id: "s-chen", name: "陈静", phone: "13910009876", joinedOn: dateOffset(-64), cards: [{ id: "sc-104", studentId: "s-chen", templateId: "card-pregnancy", remaining: 5, expiresOn: dateOffset(46), status: "active" }] },
    { id: "s-lin-2", name: "林悦", phone: "13910004321", joinedOn: dateOffset(-20), cards: [{ id: "sc-105", studentId: "s-lin-2", templateId: "card-month", remaining: 1, expiresOn: dateOffset(6), status: "active" }] },
    { id: "s-wu", name: "吴晓", phone: "13910001111", joinedOn: dateOffset(-210), cards: [{ id: "sc-106", studentId: "s-wu", templateId: "card-10", remaining: 0, expiresOn: dateOffset(-20), status: "exhausted" }] },
  ];
  const lessons: Lesson[] = [
    { id: "l-401", courseId: "c-yoga-basic", teacherId: "t-chen", date: dateOffset(0), start: "10:00", duration: 60, room: "瑜伽房 A", capacity: 12, booked: 9, status: "scheduled" },
    { id: "l-402", courseId: "c-pilates", teacherId: "t-lin", date: dateOffset(0), start: "14:00", duration: 50, room: "器械房", capacity: 6, booked: 4, status: "scheduled" },
    { id: "l-403", courseId: "c-prenatal", teacherId: "t-zhao", date: dateOffset(1), start: "09:30", duration: 60, room: "瑜伽房 B", capacity: 8, booked: 5, status: "scheduled" },
    { id: "l-404", courseId: "c-yoga-basic", teacherId: "t-wang", date: dateOffset(1), start: "18:30", duration: 60, room: "瑜伽房 A", capacity: 12, booked: 11, status: "scheduled" },
  ];
  const bookings = [
    { id: "b-01", studentId: "s-lin", lessonId: "l-401", status: "booked" as const },
    { id: "b-02", studentId: "s-zhou", lessonId: "l-401", status: "checked-in" as const },
    { id: "b-03", studentId: "s-chen", lessonId: "l-403", status: "booked" as const },
    { id: "b-04", studentId: "s-wu", lessonId: "l-402", status: "no-show" as const },
  ];
  return { teachers, courses, cardTemplates, students, lessons, bookings };
}

function maskPhone(phone: string): string {
  return phone.replace(/^(\d{3})\d{4}(\d{4})$/, "$1****$2");
}

function toMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map((part) => Number(part));
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) throw new Error("请使用 HH:mm 时间格式。");
  if (hours === undefined || minutes === undefined || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    throw new Error("请使用有效的 HH:mm 时间。");
  }
  return hours * 60 + minutes;
}

export function createMockApi(options: MockApiOptions = {}): WorkspaceApi {
  const storage = options.storage ?? (typeof localStorage === "undefined" ? undefined : localStorage);
  const delay = options.delay ?? localDelay;
  const latencyMs = options.latencyMs ?? 240;
  let state = readInitial();
  let sequence = 500;

  function readInitial(): WorkspaceData {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return createSeedWorkspace();
    try {
      const parsed = JSON.parse(raw) as WorkspaceData;
      if (Array.isArray(parsed.courses) && Array.isArray(parsed.teachers) && Array.isArray(parsed.students)) return parsed;
    } catch {
      storage?.removeItem(STORAGE_KEY);
    }
    return createSeedWorkspace();
  }

  function persist(): void {
    storage?.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  async function wait(): Promise<void> {
    await delay(latencyMs);
  }

  function studentMatches(query: string): Student[] {
    const normalized = query.trim().toLocaleLowerCase();
    if (!normalized) return [];
    const digits = normalized.replace(/\D/g, "");
    return state.students.filter((student) =>
      student.name.toLocaleLowerCase().includes(normalized) ||
      student.id.toLocaleLowerCase() === normalized ||
      (digits.length >= 4 && student.phone.includes(digits)),
    );
  }

  function studentSummary(student: Student): StudentMatch {
    return {
      id: student.id,
      name: student.name,
      phone: maskPhone(student.phone),
      activeCards: student.cards.filter((card) => card.status === "active" && card.remaining > 0).length,
    };
  }

  function checkSlot(teacherId: string, date: string, start: string, duration: number): SlotCheck {
    const startAt = toMinutes(start);
    const endAt = startAt + duration;
    const conflicts = state.lessons
      .filter((lesson) => lesson.teacherId === teacherId && lesson.date === date && lesson.status === "scheduled")
      .filter((lesson) => {
        const otherStart = toMinutes(lesson.start);
        return startAt < otherStart + lesson.duration && otherStart < endAt;
      })
      .map((lesson) => ({
        id: lesson.id,
        course: state.courses.find((course) => course.id === lesson.courseId)?.name ?? "已删除课程",
        start: lesson.start,
        end: `${String(Math.floor((toMinutes(lesson.start) + lesson.duration) / 60)).padStart(2, "0")}:${String((toMinutes(lesson.start) + lesson.duration) % 60).padStart(2, "0")}`,
        room: lesson.room,
      }));
    return { available: conflicts.length === 0, conflicts };
  }

  return {
    async read() {
      await wait();
      return copy(state);
    },
    async findStudents(query) {
      await wait();
      return studentMatches(query).slice(0, 10).map(studentSummary);
    },
    async getStudentCards(query) {
      await wait();
      const matches = studentMatches(query);
      if (matches.length === 0) return { kind: "none", candidates: [] };
      if (matches.length > 1) return { kind: "many", candidates: matches.map(studentSummary) };
      const student = matches[0]!;
      const cards = student.cards.map((card) => ({
        ...copy(card),
        name: state.cardTemplates.find((template) => template.id === card.templateId)?.name ?? "未知卡片",
      }));
      return { kind: "one", student: studentSummary(student), cards };
    },
    async createCourse(input) {
      await wait();
      const name = input.name.trim();
      if (name.length < 2) throw new Error("课程名称至少需要 2 个字。");
      if (state.courses.some((course) => course.name.toLocaleLowerCase() === name.toLocaleLowerCase())) throw new Error("已有同名课程，请先确认是否需要继续创建。");
      const teacher = state.teachers.find((item) => item.id === input.teacherId && item.status === "active");
      if (!teacher) throw new Error("请选择一位在职老师。");
      if (!state.cardTemplates.some((item) => item.id === input.cardTemplateId)) throw new Error("请选择适用卡片。");
      if (!Number.isInteger(input.difficulty) || input.difficulty < 1 || input.difficulty > 5) throw new Error("课程难度需在 1 到 5 星之间。");
      if (input.duration < 15 || input.duration > 240) throw new Error("课程时长需在 15 到 240 分钟之间。");
      const course: Course = { ...copy(input), difficulty: input.difficulty as Course["difficulty"], id: `c-${++sequence}`, name, intro: input.intro.trim(), status: "published" };
      state.courses.unshift(course);
      persist();
      return copy(course);
    },
    async createTeacher(input) {
      await wait();
      const name = input.name.trim();
      const phone = input.phone.trim();
      if (name.length < 2) throw new Error("老师姓名至少需要 2 个字。");
      if (!/^1\d{10}$/.test(phone)) throw new Error("请输入 11 位手机号。");
      if (state.teachers.some((teacher) => teacher.phone === phone)) throw new Error("这个手机号已经登记过了。");
      const teacher = { id: `t-${++sequence}`, name, phone, specialties: input.specialties.map((item) => item.trim()).filter(Boolean), status: "active" as const };
      state.teachers.unshift(teacher);
      persist();
      return copy(teacher);
    },
    async checkTeacherSlot(teacherId, date, start, duration) {
      await wait();
      if (!state.teachers.some((teacher) => teacher.id === teacherId && teacher.status === "active")) throw new Error("找不到在职老师。");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("请提供有效日期。");
      return checkSlot(teacherId, date, start, duration);
    },
    async createLesson(input) {
      await wait();
      if (!state.courses.some((course) => course.id === input.courseId && course.status === "published")) throw new Error("请选择已发布课程。");
      if (!state.teachers.some((teacher) => teacher.id === input.teacherId && teacher.status === "active")) throw new Error("请选择在职老师。");
      if (!input.room.trim()) throw new Error("请填写教室。");
      if (input.capacity < 1 || input.capacity > 40) throw new Error("名额需在 1 到 40 人之间。");
      const slot = checkSlot(input.teacherId, input.date, input.start, input.duration);
      if (!slot.available) throw new Error(`老师该时段已有安排：${slot.conflicts.map((item) => `${item.course} ${item.start}–${item.end}`).join("、")}`);
      const lesson: Lesson = { ...copy(input), id: `l-${++sequence}`, booked: 0, status: "scheduled" };
      state.lessons.unshift(lesson);
      persist();
      return copy(lesson);
    },
    async reset() {
      await wait();
      state = createSeedWorkspace();
      storage?.removeItem(STORAGE_KEY);
      return copy(state);
    },
  };
}
