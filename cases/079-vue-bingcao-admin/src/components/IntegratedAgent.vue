<script setup lang="ts">
import { onBeforeUnmount } from "vue";
import { AgentInline, useAgentState, useAgentTool, usePling } from "@plingjs/vue";
import type { WorkspaceApi } from "../domain/mock-api";
import type { WorkspaceData } from "../domain/types";

const props = defineProps<{
  api: WorkspaceApi;
  data: WorkspaceData;
  page: string;
}>();
const emit = defineEmits<{ changed: []; notice: [message: string] }>();
const pling = usePling();

useAgentState("merchant_workspace", () => ({
  page: props.page,
  courseCount: props.data.courses.length,
  activeTeacherCount: props.data.teachers.filter((teacher) => teacher.status === "active").length,
  todayLessons: props.data.lessons.filter((lesson) => lesson.date === new Date().toISOString().slice(0, 10) && lesson.status === "scheduled").length,
  openBookings: props.data.bookings.filter((booking) => booking.status === "booked").length,
  openIncidents: props.data.bookings.filter((booking) => booking.status === "no-show").length,
  availableCardTemplates: props.data.cardTemplates.map((card) => card.name),
}), { description: "当前门店工作区摘要；不暴露手机号、学员全量档案或内部数据库对象" });

const stopGoals = [
  pling.task.goal({
    id: "merchant.create-course",
    title: "创建课程",
    goal: "在当前门店新增一门课程，确认课程名称、授课老师、适用卡片、难度与时长后保存。",
    description: "先核对同名课程与老师/卡片选择，再提交；不要替用户编造业务信息。",
    constraints: ["写入前先向用户复述课程和授课老师", "老师与卡片必须从当前门店候选中选择", "课程介绍可以留空"],
    successCriteria: ["新课程出现在课程列表", "服务端校验通过并返回课程记录"],
    examples: ["新增孕妇瑜伽，陈老师授课，适用孕产专项卡，难度 2 星，时长 60 分钟"],
    risk: "write",
  }),
  pling.task.goal({
    id: "merchant.schedule-class",
    title: "安排团课",
    goal: "为已发布课程安排团课时间、老师、教室和名额，先检查老师是否有时间冲突，再保存。",
    constraints: ["写入前检查老师时间冲突", "有冲突时停止保存并给出可选时段建议", "保存前复述日期、课程、老师、教室和名额"],
    successCriteria: ["新排课出现在排课列表", "老师日程没有重叠"],
    examples: ["周五下午 3 点安排瑜伽基础，陈老师，瑜伽房 A，12 人"],
    risk: "write",
  }),
  pling.task.goal({
    id: "merchant.schedule-private-lesson",
    title: "安排私教课",
    goal: "为已发布的私教课程安排一对一时段和老师；先检查老师档期，再保存。",
    constraints: ["只选择私教类课程", "写入前检查老师时间冲突", "保存前复述课程、时间、老师和教室"],
    successCriteria: ["一对一排课出现在私教排课列表", "老师日程没有重叠"],
    examples: ["周五下午 3 点安排私教体态评估，林老师，私教室"],
    risk: "write",
  }),
  pling.task.goal({
    id: "merchant.lookup-student-card",
    title: "查询学员会员卡",
    goal: "按学员姓名或手机号末四位查找学员，并回答会员卡种类、剩余次数与有效期。",
    constraints: ["同名时先用脱敏手机号请用户确认", "只返回查询所需的会员卡信息", "这是只读查询，不做扣次或发卡"],
    successCriteria: ["找到唯一学员并列出其会员卡状态"],
    examples: ["林悦还有几次课？", "查手机号尾号 1234 的会员卡"],
    risk: "read",
  }),
];
onBeforeUnmount(() => stopGoals.forEach((stop) => stop()));

useAgentTool({
  id: "merchant.find_students",
  label: "查找学员",
  desc: "按姓名、完整手机号或手机号末四位查找学员。结果使用脱敏手机号区分同名学员，不返回内部 ID。",
  kind: "read",
  params: [{ name: "query", label: "学员姓名或手机号", minLength: 2, maxLength: 80 }],
  run: async ({ query }) => {
    const matches = await props.api.findStudents(String(query));
    return {
      count: matches.length,
      students: matches.map(({ name, phone, activeCards }) => ({ name, phone, activeCards })),
    };
  },
});

useAgentTool({
  id: "merchant.get_student_cards",
  label: "查询会员卡",
  desc: "按学员姓名或手机号末四位查询会员卡。重名时停止并列出脱敏手机号供用户确认；禁止猜测学员。",
  kind: "read",
  params: [{ name: "query", label: "学员姓名或手机号末四位", minLength: 2, maxLength: 80 }],
  run: async ({ query }) => {
    const result = await props.api.getStudentCards(String(query));
    if (result.kind === "none") return { found: false, message: "没有找到匹配学员，请核对姓名或手机号末四位。" };
    if (result.kind === "many") {
      return { found: false, needsClarification: true, candidates: result.candidates.map(({ name, phone }) => ({ name, phone })) };
    }
    return {
      found: true,
      student: { name: result.student.name, phone: result.student.phone },
      cards: result.cards.map(({ name, remaining, expiresOn, status }) => ({ name, remaining, expiresOn, status })),
    };
  },
});

useAgentTool({
  id: "merchant.create_course",
  label: "创建课程",
  desc: "在当前门店创建并发布课程。老师和适用卡片必须从门店已有选项中选择；提交前必须向用户复述核心信息并取得确认。",
  kind: "write",
  confirm: true,
  params: [
    { name: "name", label: "课程名称", minLength: 2, maxLength: 40 },
    { name: "category", label: "课程分类", values: ["瑜伽", "普拉提", "孕产", "私教"] },
    { name: "teacherId", label: "授课老师", options: () => props.data.teachers.filter((teacher) => teacher.status === "active").map((teacher) => ({ value: teacher.id, label: `${teacher.name} · ${teacher.specialties.join(" / ")}` })) },
    { name: "cardTemplateId", label: "适用卡片", options: () => props.data.cardTemplates.map((card) => ({ value: card.id, label: `${card.name} · ${card.sessions} 次` })) },
    { name: "difficulty", label: "难度星级", values: ["1", "2", "3", "4", "5"] },
    { name: "duration", label: "课程时长（分钟）", minLength: 2, maxLength: 3 },
    { name: "price", label: "单次价格（元）", minLength: 1, maxLength: 6 },
    { name: "intro", label: "课程介绍", maxLength: 240, optional: true },
  ],
  run: async (args) => {
    const teacherId = String(args.teacherId);
    const cardTemplateId = String(args.cardTemplateId);
    const course = await props.api.createCourse({
      name: String(args.name),
      category: String(args.category),
      teacherId,
      cardTemplateId,
      difficulty: Number(args.difficulty),
      duration: Number(args.duration),
      price: Number(args.price),
      intro: String(args.intro ?? ""),
    });
    emit("changed");
    emit("notice", `已创建课程「${course.name}」。`);
    return {
      created: true,
      course: course.name,
      teacher: props.data.teachers.find((teacher) => teacher.id === teacherId)?.name,
      applicableCard: props.data.cardTemplates.find((card) => card.id === cardTemplateId)?.name,
      status: "已发布",
    };
  },
});

useAgentTool({
  id: "merchant.add_teacher",
  label: "新增老师",
  desc: "在当前门店新增老师档案；提交前核对老师姓名、手机号和擅长课程。",
  kind: "write",
  confirm: true,
  params: [
    { name: "name", label: "老师姓名", minLength: 2, maxLength: 30 },
    { name: "phone", label: "手机号", pattern: /^1\d{10}$/ },
    { name: "specialties", label: "擅长课程，用顿号分隔", maxLength: 100 },
  ],
  run: async (args) => {
    const teacher = await props.api.createTeacher({
      name: String(args.name),
      phone: String(args.phone),
      specialties: String(args.specialties).split(/[、,，]/),
    });
    emit("changed");
    emit("notice", `已新增老师「${teacher.name}」。`);
    return { created: true, teacher: teacher.name, specialties: teacher.specialties };
  },
});

useAgentTool({
  id: "merchant.check_teacher_slot",
  label: "检查老师档期",
  desc: "检查指定老师在某天某时段是否已有课程。此动作只读，不会创建排课。",
  kind: "read",
  params: [
    { name: "teacherId", label: "老师", options: () => props.data.teachers.filter((teacher) => teacher.status === "active").map((teacher) => ({ value: teacher.id, label: `${teacher.name} · ${teacher.specialties.join(" / ")}` })) },
    { name: "date", label: "日期 YYYY-MM-DD", pattern: /^\d{4}-\d{2}-\d{2}$/ },
    { name: "start", label: "开始时间 HH:mm", pattern: /^\d{2}:\d{2}$/ },
    { name: "duration", label: "时长分钟", minLength: 2, maxLength: 3 },
  ],
  run: async (args) => {
    const teacherId = String(args.teacherId);
    const result = await props.api.checkTeacherSlot(teacherId, String(args.date), String(args.start), Number(args.duration));
    return {
      teacher: props.data.teachers.find((teacher) => teacher.id === teacherId)?.name,
      available: result.available,
      conflicts: result.conflicts,
    };
  },
});

useAgentTool({
  id: "merchant.schedule_group_lesson",
  label: "安排团课",
  desc: "为已发布课程创建团课排期。必须先检查老师冲突，并在写入前向用户复述课程、时间、老师、教室和名额。",
  kind: "write",
  confirm: true,
  params: [
    { name: "courseId", label: "团课课程", options: () => props.data.courses.filter((course) => course.status === "published" && course.category !== "私教").map((course) => ({ value: course.id, label: course.name })) },
    { name: "teacherId", label: "授课老师", options: () => props.data.teachers.filter((teacher) => teacher.status === "active").map((teacher) => ({ value: teacher.id, label: `${teacher.name} · ${teacher.specialties.join(" / ")}` })) },
    { name: "date", label: "日期 YYYY-MM-DD", pattern: /^\d{4}-\d{2}-\d{2}$/ },
    { name: "start", label: "开始时间 HH:mm", pattern: /^\d{2}:\d{2}$/ },
    { name: "duration", label: "时长分钟", minLength: 2, maxLength: 3 },
    { name: "room", label: "教室", maxLength: 40 },
    { name: "capacity", label: "可约人数", minLength: 1, maxLength: 2 },
  ],
  run: async (args) => {
    const courseId = String(args.courseId);
    const teacherId = String(args.teacherId);
    const lesson = await props.api.createLesson({
      courseId,
      teacherId,
      date: String(args.date),
      start: String(args.start),
      duration: Number(args.duration),
      room: String(args.room),
      capacity: Number(args.capacity),
    });
    emit("changed");
    emit("notice", `已安排「${props.data.courses.find((course) => course.id === courseId)?.name}」团课。`);
    return { created: true, date: lesson.date, start: lesson.start, room: lesson.room, capacity: lesson.capacity };
  },
});

useAgentTool({
  id: "merchant.schedule_private_lesson",
  label: "安排私教课",
  desc: "为已发布的私教课程创建一对一排期。必须先检查老师冲突，并在写入前向用户复述课程、时间、老师和教室。",
  kind: "write",
  confirm: true,
  params: [
    { name: "courseId", label: "私教课程", options: () => props.data.courses.filter((course) => course.status === "published" && course.category === "私教").map((course) => ({ value: course.id, label: course.name })) },
    { name: "teacherId", label: "授课老师", options: () => props.data.teachers.filter((teacher) => teacher.status === "active").map((teacher) => ({ value: teacher.id, label: `${teacher.name} · ${teacher.specialties.join(" / ")}` })) },
    { name: "date", label: "日期 YYYY-MM-DD", pattern: /^\d{4}-\d{2}-\d{2}$/ },
    { name: "start", label: "开始时间 HH:mm", pattern: /^\d{2}:\d{2}$/ },
    { name: "duration", label: "时长分钟", minLength: 2, maxLength: 3 },
    { name: "room", label: "私教室", maxLength: 40 },
  ],
  run: async (args) => {
    const courseId = String(args.courseId);
    const teacherId = String(args.teacherId);
    const lesson = await props.api.createLesson({
      courseId,
      teacherId,
      date: String(args.date),
      start: String(args.start),
      duration: Number(args.duration),
      room: String(args.room),
      capacity: 1,
    });
    emit("changed");
    emit("notice", `已安排「${props.data.courses.find((course) => course.id === courseId)?.name}」私教课。`);
    return { created: true, date: lesson.date, start: lesson.start, room: lesson.room, capacity: 1 };
  },
});
</script>

<template>
  <AgentInline
    title="冰草门店助手"
    placeholder="描述你要处理的门店事务…"
    empty-hint="可以直接说“新增一门孕产瑜伽”，也可以查学员会员卡或检查老师档期。"
    :quick="[
      '新增一门孕产瑜伽，陈老师授课，适用孕产专项 8 次卡，难度 2 星，60 分钟，介绍由我补充',
      '查一下林悦的会员卡还剩几次',
      '检查陈老师今天 10:30 到 11:30 有没有排课',
    ]"
    :debug="{ maxCalls: 12 }"
    :task-placement="'pinned'"
    :model-settings="'readonly'"
  />
</template>
