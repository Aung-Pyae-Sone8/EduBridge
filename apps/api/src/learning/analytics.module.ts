import {
  Controller,
  Get,
  Header,
  Inject,
  Injectable,
  Module,
  Param,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Prisma } from '../../generated/prisma/client.js';
import { requireActiveActor } from '../auth/account-lock.js';
import {
  CurrentActor,
  Permission,
  RequirePermissions,
  RequireRoles,
  type Actor,
} from '../auth/authorization.js';
import { paginated, pagination, PaginationQueryDto } from '../common/query.js';
import { uuid } from '../courses/course.dto.js';
import { DatabaseModule } from '../database/database.module.js';
import { PrismaService } from '../database/prisma.service.js';
import { learningEnrollment, ownedCourse } from './learning-access.js';
import { progressPercent } from './learning-metrics.js';

interface Metrics {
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
}
const emptyMetrics: Metrics = {
  enrollments: 0,
  completedEnrollments: 0,
  lessonsCompleted: 0,
  totalLessons: 0,
  secondsSpent: 0,
  attempts: 0,
  submittedAttempts: 0,
  gradedAttempts: 0,
  scoredEnrollmentQuizzes: 0,
  meanBestQuizPercent: null,
};

function analytics(scope: Prisma.Sql, grouped = false) {
  const groupColumn = grouped
    ? Prisma.sql`s.group_id AS "groupId",`
    : Prisma.empty;
  return Prisma.sql`
    WITH scope AS (${scope}),
    enrolled AS (SELECT DISTINCT id, course_id FROM scope),
    courses AS (SELECT DISTINCT course_id FROM enrolled),
    lesson_totals AS (
      SELECT l."courseId", count(*) AS total
      FROM "Lesson" l JOIN courses c ON c.course_id = l."courseId" GROUP BY l."courseId"
    ), completion AS (
      SELECT p."enrollmentId", count(*) AS completed FROM "LessonProgress" p
      JOIN enrolled e ON e.id = p."enrollmentId" GROUP BY p."enrollmentId"
    ), activity AS (
      SELECT a."enrollmentId", sum(a."secondsSpent") AS seconds FROM "LessonActivity" a
      JOIN enrolled e ON e.id = a."enrollmentId" GROUP BY a."enrollmentId"
    ), quiz AS (
      SELECT a."enrollmentId", a."quizId", count(*) AS attempts,
        count(a."submittedAt") AS submitted, count(a."gradedAt") AS graded,
        max(a."correctCount"::numeric * 100 / a."questionCount") FILTER (WHERE a.status = 'GRADED') AS best
      FROM "QuizAttempt" a JOIN enrolled e ON e.id = a."enrollmentId"
      GROUP BY a."enrollmentId", a."quizId"
    ), scores AS (
      SELECT "enrollmentId", sum(attempts) AS attempts, sum(submitted) AS submitted,
        sum(graded) AS graded, sum(best) AS best_total, count(best) AS best_count
      FROM quiz GROUP BY "enrollmentId"
    )
    SELECT ${groupColumn} count(*)::float8 AS enrollments,
      count(*) FILTER (WHERE l.total > 0 AND l.total = p.completed)::float8 AS "completedEnrollments",
      coalesce(sum(p.completed), 0)::float8 AS "lessonsCompleted",
      coalesce(sum(l.total), 0)::float8 AS "totalLessons",
      coalesce(sum(a.seconds), 0)::float8 AS "secondsSpent",
      coalesce(sum(q.attempts), 0)::float8 AS attempts,
      coalesce(sum(q.submitted), 0)::float8 AS "submittedAttempts",
      coalesce(sum(q.graded), 0)::float8 AS "gradedAttempts",
      coalesce(sum(q.best_count), 0)::float8 AS "scoredEnrollmentQuizzes",
      round(sum(q.best_total) / nullif(sum(q.best_count), 0), 2)::float8 AS "meanBestQuizPercent"
    FROM scope s LEFT JOIN lesson_totals l ON l."courseId" = s.course_id
    LEFT JOIN completion p ON p."enrollmentId" = s.id
    LEFT JOIN activity a ON a."enrollmentId" = s.id
    LEFT JOIN scores q ON q."enrollmentId" = s.id
    GROUP BY s.group_id
  `;
}
function report(metrics: Metrics) {
  return {
    ...metrics,
    completionPercent: progressPercent(
      metrics.lessonsCompleted,
      metrics.totalLessons,
    ),
  };
}

@Injectable()
class AnalyticsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  course(actor: Actor, courseId: string, owner: boolean) {
    return this.prisma.transaction(async (tx) => {
      if (owner) await ownedCourse(tx, actor, courseId);
      const enrollment = owner
        ? undefined
        : await learningEnrollment(tx, actor, courseId);
      const filter = enrollment
        ? Prisma.sql`AND e.id = ${enrollment}::uuid`
        : Prisma.empty;
      const [row] = await tx.$queryRaw<Metrics[]>(
        analytics(Prisma.sql`
        SELECT e.id, e."courseId" AS course_id, NULL::uuid AS group_id
        FROM "Enrollment" e WHERE e."courseId" = ${courseId}::uuid ${filter}
      `),
      );
      const metrics = row ?? emptyMetrics;
      const topics = await tx.courseTopic.findMany({
        where: { courseId },
        orderBy: { topic: { slug: 'asc' } },
        select: { topic: true },
      });
      return {
        courseId,
        ...report(metrics),
        topicPerformance: topics.map(({ topic }) => ({
          topic,
          ...report(metrics),
        })),
      };
    });
  }

  topics(actor: Actor, query: PaginationQueryDto) {
    return this.prisma.transaction(
      async (tx) => {
        await requireActiveActor(tx, actor);
        const { skip, take } = pagination(query);
        const topicScope = Prisma.sql`
        SELECT e.id, e."courseId" AS course_id, ct."topicId" AS group_id
        FROM "Enrollment" e JOIN "CourseTopic" ct ON ct."courseId" = e."courseId"
        JOIN selected ON selected.id = ct."topicId" WHERE e."studentId" = ${actor.userId}::uuid
      `;
        const rows = await tx.$queryRaw<
          (Metrics & { groupId: string; slug: string; label: string })[]
        >`
        WITH selected AS (
          SELECT t.id, t.slug, t.label FROM "Topic" t
          WHERE EXISTS (SELECT 1 FROM "CourseTopic" ct JOIN "Enrollment" e ON e."courseId" = ct."courseId"
            WHERE ct."topicId" = t.id AND e."studentId" = ${actor.userId}::uuid)
          ORDER BY t.slug LIMIT ${take} OFFSET ${skip}
        )
        SELECT metrics.*, selected.slug, selected.label FROM (${analytics(topicScope, true)}) metrics
        JOIN selected ON selected.id = metrics."groupId" ORDER BY selected.slug
      `;
        const total = await tx.topic.count({
          where: {
            courses: {
              some: {
                course: { enrollments: { some: { studentId: actor.userId } } },
              },
            },
          },
        });
        return paginated(
          rows.map(({ groupId, slug, label, ...metrics }) => ({
            topic: { id: groupId, slug, label },
            ...report(metrics),
          })),
          total,
          query,
        );
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  platform(actor: Actor) {
    return this.prisma.transaction(async (tx) => {
      await requireActiveActor(tx, actor);
      const [row] = await tx.$queryRaw<Metrics[]>(
        analytics(Prisma.sql`
        SELECT e.id, e."courseId" AS course_id, NULL::uuid AS group_id FROM "Enrollment" e
      `),
      );
      const metrics = row ?? emptyMetrics;
      return report(metrics);
    });
  }
}

@ApiTags('learning analytics')
@ApiBearerAuth()
@Controller()
class AnalyticsController {
  constructor(
    @Inject(AnalyticsService) private readonly analytics: AnalyticsService,
  ) {}

  @Get('me/courses/:courseId/analytics')
  @RequireRoles('STUDENT')
  @RequirePermissions(Permission.ViewPersonalProgress)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Read your completion, learning time, and quiz metrics for a course',
  })
  student(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
  ) {
    return this.analytics.course(actor, course, false);
  }

  @Get('me/analytics/topics')
  @RequireRoles('STUDENT')
  @RequirePermissions(Permission.ViewPersonalProgress)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Aggregate your performance across courses grouped by topic tag',
  })
  topics(@CurrentActor() actor: Actor, @Query() query: PaginationQueryDto) {
    return this.analytics.topics(actor, query);
  }

  @Get('instructor/courses/:courseId/analytics')
  @RequireRoles('INSTRUCTOR')
  @RequirePermissions(Permission.ViewOwnCoursePerformance)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Read aggregate learning metrics for an owned course',
  })
  instructor(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
  ) {
    return this.analytics.course(actor, course, true);
  }

  @Get('admin/analytics/learning')
  @RequireRoles('ADMIN')
  @RequirePermissions(Permission.ViewPlatformAnalytics)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Read platform-wide learning and assessment aggregates',
  })
  platform(@CurrentActor() actor: Actor) {
    return this.analytics.platform(actor);
  }
}
@Module({
  imports: [DatabaseModule],
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
})
export class AnalyticsModule {}
