'use client';

import {
  isLessonMediaType,
  lessonMedia,
  lessonMediaTypes,
} from '@edubridge/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AxiosRequestConfig } from 'axios';
import { api } from './api';
import type {
  LearningMetrics,
  LessonContent,
  ManagedDetail,
  ManagedUser,
  Page,
  Taxonomy,
} from './contracts';
import type { Assignment, Quiz } from './student';

export type {
  Assignment,
  LearningMetrics,
  LessonContent,
  ManagedDetail,
  ManagedUser,
  Page,
  Quiz,
  Taxonomy,
};

export function newCourseSlug(title: string) {
  const prefix = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 103)
    .replace(/^-|-$/g, '');
  return `${prefix || 'course'}-${crypto.randomUUID()}`;
}

export const authorCourse = (id: string) => `/instructor/courses/${id}`;
export const instructorPage = (id: string, tab = '') =>
  authorCourse(id) + (tab ? '/' + tab : '');
export const adminCourse = (id: string) => `/admin/courses/${id}`;

export type EnrollmentRow = {
  id: string;
  name: string;
  enrolledAt: string;
  totalLessons: number;
  completedLessons: number;
};
export type SubmissionRow = NonNullable<Assignment['submission']> & {
  enrollmentId: string;
  enrollment: { student: { user: { displayName: string } } };
};
export type QuizDefinition = Quiz & {
  randomizeQuestions: boolean;
  randomizeOptions: boolean;
  questions: {
    id: string;
    kind: 'SINGLE' | 'MULTIPLE' | 'TRUE_FALSE' | 'SHORT_ANSWER';
    prompt: string;
    explanation: string | null;
    options: { id: string; text: string; isCorrect: boolean }[];
  }[];
};
export type Report = {
  id: string;
  reason: string;
  createdAt: string;
  resolvedAt: string | null;
  resolution: string | null;
  reporterNotified: boolean;
  course: { id: string; title: string; status: string };
  lesson: { id: string; title: string } | null;
  reporter: { displayName: string };
};
export type PlatformOverview = {
  students: number;
  instructors: number;
  publishedCourses: number;
  pendingCourses: number;
  activeUsers: number;
  activity: { day: string; enrollments: number; lessonsCompleted: number }[];
};
export type CourseAction = 'submit' | 'publish' | 'unpublish' | 'archive';

export function managementRead<T>(path: string, options?: AxiosRequestConfig) {
  return api<T>(path, options);
}
export function useManagementQuery<T>(
  viewerId: string,
  path: string,
  params?: Record<string, unknown>,
  enabled = true,
) {
  return useQuery({
    queryKey: ['management', viewerId, path, params],
    queryFn: ({ signal }) => managementRead<T>(path, { signal, params }),
    enabled,
  });
}

export function useCategoryOptions(viewerId: string) {
  return useQuery({
    queryKey: ['management', viewerId, '/categories', 'options'],
    queryFn: async ({ signal }) => {
      const load = (page: number) =>
        managementRead<Page<Taxonomy>>('/categories', {
          signal,
          params: { page, limit: 100 },
        });
      const first = await load(1);
      const items = [...first.items];
      for (let page = 2; page <= first.pagination.totalPages; page++) {
        items.push(...(await load(page)).items);
      }
      return items;
    },
  });
}

export type Change = {
  path: string;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  data?: unknown;
};
export function useManagementChange<T>(
  viewerId: string,
  affected: string[],
  onSaved?: (result: T) => void,
) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: ({ path, method, data }: Change) =>
      api<T>(path, { method, data }),
    onSuccess: (result) => {
      for (const path of affected)
        void cache.invalidateQueries({
          queryKey: ['management', viewerId, path],
        });
      onSaved?.(result);
    },
  });
}

export function resourceContentType(file: File) {
  if (isLessonMediaType(file.type)) return file.type;
  const name = file.name.toLowerCase();
  return lessonMediaTypes.find((type) =>
    name.endsWith(lessonMedia[type].extension),
  );
}

export async function attachResource(
  courseId: string,
  lessonId: string,
  label: string,
  file: File,
  existingAsset?: string,
) {
  const assetId =
    existingAsset ??
    (
      await api<{ id: string }>('/uploads', {
        method: 'POST',
        data: file,
        params: { fileName: file.name },
        headers: { 'Content-Type': resourceContentType(file) },
        timeout: 305_000,
      })
    ).id;
  return {
    assetId,
    attach: () =>
      api(`${authorCourse(courseId)}/lessons/${lessonId}/resources`, {
        method: 'POST',
        data: { assetId, label },
      }),
  };
}
