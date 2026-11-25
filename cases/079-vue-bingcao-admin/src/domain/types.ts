export type TeacherStatus = "active" | "inactive";
export type LessonStatus = "scheduled" | "cancelled" | "completed";
export type BookingStatus = "booked" | "checked-in" | "no-show";

export interface Teacher {
  id: string;
  name: string;
  phone: string;
  specialties: string[];
  status: TeacherStatus;
}

export interface Course {
  id: string;
  name: string;
  category: string;
  teacherId: string;
  cardTemplateId: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  duration: number;
  price: number;
  intro: string;
  status: "published" | "draft";
}

export interface CardTemplate {
  id: string;
  name: string;
  sessions: number;
  price: number;
  validityDays: number;
  applicable: string;
}

export interface StudentCard {
  id: string;
  studentId: string;
  templateId: string;
  remaining: number;
  expiresOn: string;
  status: "active" | "exhausted" | "expired";
}

export interface Student {
  id: string;
  name: string;
  phone: string;
  joinedOn: string;
  cards: StudentCard[];
}

export interface Lesson {
  id: string;
  courseId: string;
  teacherId: string;
  date: string;
  start: string;
  duration: number;
  room: string;
  capacity: number;
  booked: number;
  status: LessonStatus;
}

export interface Booking {
  id: string;
  studentId: string;
  lessonId: string;
  status: BookingStatus;
}

export interface WorkspaceData {
  teachers: Teacher[];
  courses: Course[];
  cardTemplates: CardTemplate[];
  students: Student[];
  lessons: Lesson[];
  bookings: Booking[];
}

export interface CreateCourseInput {
  name: string;
  category: string;
  teacherId: string;
  cardTemplateId: string;
  difficulty: number;
  duration: number;
  price: number;
  intro: string;
}

export interface CreateLessonInput {
  courseId: string;
  teacherId: string;
  date: string;
  start: string;
  duration: number;
  room: string;
  capacity: number;
}
