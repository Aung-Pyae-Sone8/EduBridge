import { z } from 'zod';

export const studentId = z.uuidv4();
export const learningPath = (courseId: string, section = '') =>
  `/student/learn/${courseId}${section ? '/' + section : ''}`;
export const courseApi = (courseId: string) => `/courses/${courseId}`;
export const lessonPath = (courseId: string, lessonId: string) =>
  learningPath(courseId, `lesson/${lessonId}`);

export type Activity = {
  lessonId: string;
  revision: number;
  positionSeconds: number | null;
  completedAt: string | null;
  lastSeenAt: string | null;
  secondsSpent: number;
};

export type StudentDashboard = {
  recent: (Pick<Activity, 'lessonId' | 'positionSeconds' | 'lastSeenAt'> & {
    courseId: string;
    lesson: { title: string };
    enrollment: { course: { title: string } };
  })[];
  activity: { lessonsOpened: number; secondsSpent: number };
  deadlines: {
    id: string;
    courseId: string;
    title: string;
    dueAt: string;
    course: { title: string };
  }[];
  scores: {
    id: string;
    courseId: string;
    quizId: string;
    correctCount: number;
    questionCount: number;
    quiz: { title: string };
  }[];
  suggested: {
    id: string;
    title: string;
    courseId: string;
    courseTitle: string;
  }[];
};

export type Quiz = {
  id: string;
  title: string;
  lessonId: string | null;
  required: boolean;
  passPercent: number;
  timeLimitSeconds: number;
};
export type Question = {
  id: string;
  prompt: string;
  kind: 'SINGLE' | 'MULTIPLE' | 'TRUE_FALSE' | 'SHORT_ANSWER';
  options: { id: string; text: string }[];
};
export type Attempt = {
  id: string;
  status: 'IN_PROGRESS' | 'GRADED' | 'PENDING_GRADE' | 'EXPIRED';
  expiresAt: string | null;
  startedAt: string;
  serverNow?: string;
  percent: number | null;
  passed: boolean | null;
  questions?: Question[];
  responses?: {
    questionId: string;
    text: string | null;
    isCorrect: boolean | null;
    feedback: string | null;
    question: { prompt: string; explanation: string | null };
    selections: { option: { id: string; text: string } }[];
  }[];
};

export const answerDraft = z.record(
  studentId,
  z.union([z.string().max(2000), z.array(studentId).max(8)]),
);
export type Answers = z.infer<typeof answerDraft>;
export function quizResponses(questions: Question[], answers: Answers) {
  return questions.flatMap<{
    questionId: string;
    text?: string;
    optionIds?: string[];
  }>((question) => {
    const value = answers[question.id];
    if (question.kind === 'SHORT_ANSWER')
      return typeof value === 'string' && value.trim()
        ? [{ questionId: question.id, text: value.trim() }]
        : [];
    const valid = Array.isArray(value)
      ? [...new Set(value)].filter((id) =>
          question.options.some((option) => option.id === id),
        )
      : [];
    return valid.length
      ? [
          {
            questionId: question.id,
            optionIds: question.kind === 'MULTIPLE' ? valid : valid.slice(0, 1),
          },
        ]
      : [];
  });
}
export function secondsLeft(expiresAt: string, now: number) {
  return Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 1000));
}
export const maxPdfBytes = 15 * 1024 * 1024;
export const assignmentInput = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('text'),
    text: z.string().trim().min(1, 'Enter your response.').max(16000),
  }),
  z.object({
    mode: z.literal('file'),
    file: z.file().min(1).max(maxPdfBytes).mime('application/pdf'),
  }),
]);
export type Assignment = {
  id: string;
  title: string;
  prompt: string;
  dueAt: string;
  allowFile: boolean;
  allowText: boolean;
  allowResubmission: boolean;
  submission: null | {
    revision: number;
    text: string | null;
    gradePercent: number | null;
    feedback: string | null;
    gradedAt: string | null;
    submittedAt: string;
    asset: { id: string; originalName: string } | null;
  };
};

export type Notification = {
  id: string;
  message: string;
  createdAt: string;
  readAt: string | null;
};
export type Certificate = {
  reference: string;
  issuedName: string;
  issuedCourseTitle: string;
  issuedAt: string;
};
export function dateLabel(value: string) {
  return new Intl.DateTimeFormat('en', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}
