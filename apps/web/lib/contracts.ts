import { z } from 'zod';

export const roleSchema = z.enum(['STUDENT', 'INSTRUCTOR', 'ADMIN']);
export type Role = z.infer<typeof roleSchema>;
export const viewerSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  displayName: z.string(),
  emailVerifiedAt: z.string().nullable(),
  role: z.object({ code: roleSchema }),
});
export type Viewer = z.infer<typeof viewerSchema>;
export const roles = {
  STUDENT: 'Student',
  INSTRUCTOR: 'Instructor',
  ADMIN: 'Admin',
} as const;
export const dashboard = (role: Role) => `/${role.toLowerCase()}`;

export const courseLevels = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'] as const;
export type CourseLevel = (typeof courseLevels)[number];
export type Taxonomy = { id: string; slug: string; label: string };
export type Course = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  thumbnailUrl?: string | null;
  level: CourseLevel;
  publishedAt: string | null;
  category: Taxonomy;
  topics: { topic: Taxonomy }[];
  instructor: { user: { displayName: string } };
};
export type ManagedCourse = Course & {
  objectives: string[];
  moderatedAt: string | null;
  status: 'DRAFT' | 'PUBLISHED' | 'HIDDEN';
  reviewStatus: 'UNSUBMITTED' | 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewReason: string | null;
  archivedAt: string | null;
  updatedAt: string;
};
export type LessonOutline = {
  id: string;
  title: string;
  position: number;
  format: 'TEXT' | 'VIDEO' | 'DOCUMENT';
  previewable: boolean;
  durationSeconds: number | null;
};
export type CourseDetail = Course & {
  objectives?: string[];
  sections: {
    id: string;
    title: string;
    position: number;
    lessons: LessonOutline[];
  }[];
};
export type ManagedDetail = ManagedCourse & Pick<CourseDetail, 'sections'>;
export type LessonContent = LessonOutline & {
  body: string;
  resources: {
    id: string;
    label: string;
    kind: 'VIDEO' | 'PDF' | 'CAPTIONS';
    position: number;
  }[];
};
export type CatalogPage = { items: Course[]; nextCursor: string | null };
export type Page<T> = {
  items: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
};
export type Enrollment = {
  id: string;
  courseId: string;
  enrolledAt: string;
  course: Course & Pick<ManagedCourse, 'status' | 'archivedAt'>;
  completion: {
    completedLessons: number;
    totalLessons: number;
    percent: number;
    completed: boolean;
  };
};
export type LearningMetrics = {
  enrollments: number;
  completedEnrollments: number;
  lessonsCompleted: number;
  totalLessons: number;
  secondsSpent: number;
  attempts: number;
  submittedAttempts: number;
  gradedAttempts: number;
  scoredEnrollmentQuizzes: number;
  meanBestQuizPercent: number | null;
  completionPercent: number;
};
export type TopicPerformance = LearningMetrics & { topic: Taxonomy };
export type ManagedUser = Viewer & { active: boolean };
export type ApiEnvelope<T> = { data: T };
export type ApiFailure = {
  error?: { code?: string; message?: string; details?: unknown };
  requestId?: string;
};
