import { progressPercent } from '../learning/learning-metrics.js';
import { serverTime } from '../database/database-time.js';
import { requireActiveActor } from '../auth/account-lock.js';
import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import type { Actor } from '../auth/authorization.js';
import {
  paginated,
  pagination,
  type PaginationQueryDto,
} from '../common/query.js';
import { lockCourse, requirePublished } from '../courses/course-access.js';
import { card } from '../courses/courses.service.js';
import {
  learningEnrollment,
  scopedLesson,
  pendingAssignmentCount,
} from '../learning/learning-access.js';
import { PrismaService } from '../database/prisma.service.js';

export function lessonCompletion(
  completedLessons: number,
  totalLessons: number,
) {
  return {
    completedLessons,
    totalLessons,
    percent: progressPercent(completedLessons, totalLessons),
    completed: totalLessons > 0 && completedLessons === totalLessons,
  };
}

const enrollmentSelect = {
  id: true,
  courseId: true,
  enrolledAt: true,
  course: { select: { ...card, status: true, archivedAt: true } },
} satisfies Prisma.EnrollmentSelect;

@Injectable()
export class EnrollmentsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  enroll(actor: Actor, courseId: string) {
    return this.prisma.transaction(async (tx) => {
      await requireActiveActor(tx, actor);
      requirePublished(await lockCourse(tx, courseId, false));
      if (
        !(await tx.studentProfile.findUnique({
          where: { userId: actor.userId },
          select: { userId: true },
        }))
      ) {
        throw new ForbiddenException('Student profile is required');
      }
      await tx.enrollment.createMany({
        data: { studentId: actor.userId, courseId },
        skipDuplicates: true,
      });
      return tx.enrollment.findUniqueOrThrow({
        where: { studentId_courseId: { studentId: actor.userId, courseId } },
        select: { id: true, courseId: true, enrolledAt: true },
      });
    });
  }

  list(actor: Actor, query: PaginationQueryDto) {
    return this.prisma.transaction(
      async (tx) => {
        const where = { studentId: actor.userId };
        const enrollments = await tx.enrollment.findMany({
          where,
          ...pagination(query),
          select: enrollmentSelect,
          orderBy: [{ enrolledAt: 'desc' }, { id: 'asc' }],
        });
        const total = await tx.enrollment.count({ where });
        const lessons = await tx.lesson.groupBy({
          by: ['courseId'],
          where: {
            courseId: { in: enrollments.map(({ courseId }) => courseId) },
          },
          _count: { _all: true },
        });
        const progress = await tx.lessonProgress.groupBy({
          by: ['enrollmentId'],
          where: { enrollmentId: { in: enrollments.map(({ id }) => id) } },
          _count: { _all: true },
        });
        const byCourse = new Map(
          lessons.map((row) => [row.courseId, row._count._all]),
        );
        const byEnrollment = new Map(
          progress.map((row) => [row.enrollmentId, row._count._all]),
        );
        return paginated(
          enrollments.map((row) => ({
            ...row,
            completion: lessonCompletion(
              byEnrollment.get(row.id) ?? 0,
              byCourse.get(row.courseId) ?? 0,
            ),
          })),
          total,
          query,
        );
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  detail(actor: Actor, courseId: string) {
    return this.prisma.transaction(
      async (tx) => {
        const enrollment = await tx.enrollment.findUnique({
          where: { studentId_courseId: { studentId: actor.userId, courseId } },
          select: enrollmentSelect,
        });
        if (!enrollment) throw new NotFoundException('Enrollment not found');
        return {
          ...enrollment,
          pendingAssignments: await pendingAssignmentCount(
            tx,
            courseId,
            enrollment.id,
          ),
          completion: await this.completion(tx, courseId, enrollment.id),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  complete(actor: Actor, courseId: string, lessonId: string) {
    return this.prisma.transaction(async (tx) => {
      const enrollmentId = await learningEnrollment(tx, actor, courseId, true);
      await scopedLesson(tx, courseId, lessonId);
      const now = await serverTime(tx);
      const where = { enrollmentId_lessonId: { enrollmentId, lessonId } };
      await tx.lessonActivity.upsert({
        where,
        create: {
          enrollmentId,
          lessonId,
          courseId,
          startedAt: now,
          lastSeenAt: now,
        },
        update: {},
      });
      await tx.lessonProgress.createMany({
        data: { enrollmentId, lessonId, courseId, completedAt: now },
        skipDuplicates: true,
      });
      const progress = await tx.lessonProgress.findUniqueOrThrow({
        where: {
          enrollmentId_lessonId: { enrollmentId: enrollmentId, lessonId },
        },
        select: { completedAt: true },
      });
      return {
        lessonId,
        ...progress,
        completion: await this.completion(tx, courseId, enrollmentId),
      };
    });
  }

  private async completion(
    tx: Prisma.TransactionClient,
    courseId: string,
    enrollmentId: string,
  ) {
    const total = await tx.lesson.count({ where: { courseId } });
    const completed = await tx.lessonProgress.count({
      where: { enrollmentId },
    });
    return lessonCompletion(completed, total);
  }
}
