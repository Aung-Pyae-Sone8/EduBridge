import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { requireActiveActor } from '../auth/account-lock.js';
import type { Actor } from '../auth/authorization.js';
import {
  lockCourse,
  requireEditable,
  requirePublished,
} from '../courses/course-access.js';

export async function learningEnrollment(
  tx: Prisma.TransactionClient,
  actor: Actor,
  courseId: string,
  write = false,
) {
  await requireActiveActor(tx, actor);
  requirePublished(await lockCourse(tx, courseId, false));
  if (write) {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "Enrollment" WHERE "studentId" = ${actor.userId}::uuid
        AND "courseId" = ${courseId}::uuid FOR UPDATE
    `;
    if (rows[0]) return rows[0].id;
  } else {
    const row = await tx.enrollment.findUnique({
      where: { studentId_courseId: { studentId: actor.userId, courseId } },
      select: { id: true },
    });
    if (row) return row.id;
  }
  throw new ForbiddenException('Enrollment is required');
}

export async function ownedCourse(
  tx: Prisma.TransactionClient,
  actor: Actor,
  courseId: string,
  edit = false,
) {
  await requireActiveActor(tx, actor);
  const course = await lockCourse(tx, courseId, edit, actor.userId);
  if (edit) requireEditable(course);
  return course;
}

export async function scopedLesson(
  tx: Prisma.TransactionClient,
  courseId: string,
  lessonId: string,
) {
  const lesson = await tx.lesson.findUnique({
    where: { id_courseId: { id: lessonId, courseId } },
    select: { id: true, title: true, format: true, durationSeconds: true },
  });
  if (!lesson) throw new NotFoundException('Lesson not found');
  return lesson;
}

export function pendingAssignmentCount(
  tx: Prisma.TransactionClient,
  courseId: string,
  enrollmentId: string,
) {
  return tx.assignment.count({
    where: { courseId, submissions: { none: { enrollmentId } } },
  });
}
