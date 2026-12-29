import {
  ConflictException,
  ForbiddenException,
  Controller,
  Get,
  Header,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Body,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { IsBoolean, IsIn, ValidateIf } from 'class-validator';
import {
  CurrentActor,
  Permission,
  RequirePermissions,
  RequireRoles,
  type Actor,
} from '../auth/authorization.js';
import { requireActiveActor } from '../auth/account-lock.js';
import { PaginationQueryDto, paginated, pagination } from '../common/query.js';
import {
  lockCourse,
  published,
  requirePublished,
} from '../courses/course-access.js';
import { ReasonDto, uuid } from '../courses/course.dto.js';
import { DatabaseModule } from '../database/database.module.js';
import { PrismaService } from '../database/prisma.service.js';
import { ownedCourse } from '../learning/learning-access.js';

class ResolveReportDto extends ReasonDto {
  @ApiPropertyOptional({
    default: false,
    description:
      'Send the resolution to the reporter as an in-app notification',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  notifyReporter?: boolean;
}

class ReportQuery extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['open', 'resolved'] })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(['open', 'resolved'])
  status?: 'open' | 'resolved';
}

@Injectable()
class ManagementService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  roster(actor: Actor, courseId: string, query: PaginationQueryDto) {
    return this.prisma.transaction(async (tx) => {
      await ownedCourse(tx, actor, courseId);
      const where = { courseId };
      const total = await tx.enrollment.count({ where });
      const totalLessons = await tx.lesson.count({ where });
      const rows = await tx.enrollment.findMany({
        where,
        ...pagination(query),
        orderBy: [{ enrolledAt: 'desc' }, { id: 'asc' }],
        select: {
          id: true,
          enrolledAt: true,
          student: { select: { user: { select: { displayName: true } } } },
          _count: { select: { lessonProgress: true } },
        },
      });
      return paginated(
        rows.map(({ id, enrolledAt, student, _count }) => ({
          id,
          enrolledAt,
          name: student.user.displayName,
          totalLessons,
          completedLessons: _count.lessonProgress,
        })),
        total,
        query,
      );
    });
  }

  async overview() {
    const db = this.prisma.client;
    const cutoff = new Date(Date.now() - 30 * 86400_000);
    const [
      students,
      instructors,
      publishedCourses,
      pendingCourses,
      activeUsers,
      activity,
    ] = await Promise.all([
      db.studentProfile.count(),
      db.instructorProfile.count(),
      db.course.count({ where: published }),
      db.course.count({ where: { reviewStatus: 'PENDING', archivedAt: null } }),
      db.user.count({
        where: {
          disabledAt: null,
          devices: { some: { revokedAt: null, lastSeenAt: { gte: cutoff } } },
        },
      }),
      db.$queryRaw<
        { day: string; enrollments: number; lessonsCompleted: number }[]
      >`
        WITH days AS (SELECT generate_series(CURRENT_DATE - 13, CURRENT_DATE, interval '1 day')::date AS day),
        enrollments AS (SELECT "enrolledAt"::date AS day, count(*)::int AS total FROM "Enrollment"
          WHERE "enrolledAt" >= CURRENT_DATE - 13 GROUP BY 1),
        completions AS (SELECT "completedAt"::date AS day, count(*)::int AS total FROM "LessonProgress"
          WHERE "completedAt" >= CURRENT_DATE - 13 GROUP BY 1)
        SELECT to_char(days.day, 'YYYY-MM-DD') AS day, COALESCE(enrollments.total, 0) AS enrollments,
          COALESCE(completions.total, 0) AS "lessonsCompleted"
        FROM days LEFT JOIN enrollments USING (day) LEFT JOIN completions USING (day) ORDER BY days.day`,
    ]);
    return {
      students,
      instructors,
      publishedCourses,
      pendingCourses,
      activeUsers,
      activity,
    };
  }

  report(
    actor: Actor,
    courseId: string,
    reason: string,
    lessonId: string | null = null,
  ) {
    return this.prisma.transaction(async (tx) => {
      await requireActiveActor(tx, actor);
      requirePublished(await lockCourse(tx, courseId, false));
      if (lessonId) {
        const lesson = await tx.lesson.findUnique({
          where: { id_courseId: { id: lessonId, courseId } },
          select: { previewable: true },
        });
        if (!lesson) throw new NotFoundException('Lesson not found');
        if (!lesson.previewable) {
          const enrollment = await tx.enrollment.findUnique({
            where: {
              studentId_courseId: { studentId: actor.userId, courseId },
            },
            select: { id: true },
          });
          if (!enrollment)
            throw new ForbiddenException('Enrollment is required');
        }
      }
      const target = { courseId, lessonId, reporterId: actor.userId };
      await tx.contentReport.createMany({
        data: [{ ...target, reason }],
        skipDuplicates: true,
      });
      return tx.contentReport.findFirstOrThrow({
        where: target,
        select: { id: true },
      });
    });
  }

  async reports(query: ReportQuery) {
    const db = this.prisma.client;
    const where = {
      resolvedAt: query.status === 'resolved' ? { not: null } : null,
    };
    const [items, total] = await db.$transaction(
      [
        db.contentReport.findMany({
          where,
          ...pagination(query),
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          select: {
            id: true,
            reason: true,
            createdAt: true,
            resolvedAt: true,
            resolution: true,
            reporterNotified: true,
            course: { select: { id: true, title: true, status: true } },
            lesson: { select: { id: true, title: true } },
            reporter: { select: { displayName: true } },
          },
        }),
        db.contentReport.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return paginated(items, total, query);
  }

  resolve(
    actor: Actor,
    id: string,
    { reason: resolution, notifyReporter = false }: ResolveReportDto,
  ) {
    return this.prisma.transaction(async (tx) => {
      await requireActiveActor(tx, actor);
      const changed = await tx.contentReport.updateMany({
        where: { id, resolvedAt: null },
        data: {
          resolvedAt: new Date(),
          resolvedById: actor.userId,
          resolution,
          reporterNotified: notifyReporter,
        },
      });
      if (changed.count) {
        if (notifyReporter) {
          const report = await tx.contentReport.findUniqueOrThrow({
            where: { id },
            select: {
              reporterId: true,
              course: { select: { title: true } },
              lesson: { select: { title: true } },
            },
          });
          const target = report.lesson
            ? `${report.course.title} — ${report.lesson.title}`
            : report.course.title;
          await tx.notification.create({
            data: {
              userId: report.reporterId,
              kind: 'REPORT_RESPONSE',
              message: `Admin reply to your report on “${target}”
${resolution}`,
            },
          });
        }
        return { id };
      }
      if (!(await tx.contentReport.count({ where: { id } })))
        throw new NotFoundException('Report not found');
      throw new ConflictException('Report has already been resolved');
    });
  }
}

@ApiBearerAuth()
@ApiTags('dashboard management')
@Controller()
class ManagementController {
  constructor(
    @Inject(ManagementService) private readonly management: ManagementService,
  ) {}

  @Get('instructor/courses/:id/enrollments')
  @RequireRoles('INSTRUCTOR')
  @RequirePermissions(Permission.ViewOwnCoursePerformance)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'List enrollments and completion for an owned course',
  })
  roster(
    @CurrentActor() actor: Actor,
    @Param('id', uuid) id: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.management.roster(actor, id, query);
  }

  @Get('admin/analytics/overview')
  @RequireRoles('ADMIN')
  @RequirePermissions(Permission.ViewPlatformAnalytics)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Read platform accounts, course inventory and activity trends',
  })
  overview() {
    return this.management.overview();
  }

  @Post('courses/:id/reports')
  @RequireRoles('STUDENT', 'INSTRUCTOR')
  @ApiOperation({
    summary: 'Report a published course for administrator review',
  })
  report(
    @CurrentActor() actor: Actor,
    @Param('id', uuid) id: string,
    @Body() body: ReasonDto,
  ) {
    return this.management.report(actor, id, body.reason);
  }

  @Post('courses/:id/lessons/:lessonId/reports')
  @RequireRoles('STUDENT', 'INSTRUCTOR')
  @ApiOperation({
    summary: 'Report a preview or enrolled lesson for administrator review',
  })
  reportLesson(
    @CurrentActor() actor: Actor,
    @Param('id', uuid) id: string,
    @Param('lessonId', uuid) lessonId: string,
    @Body() body: ReasonDto,
  ) {
    return this.management.report(actor, id, body.reason, lessonId);
  }

  @Get('admin/reports')
  @RequireRoles('ADMIN')
  @RequirePermissions(Permission.ModerateContent)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List reports filed against course content' })
  reports(@Query() query: ReportQuery) {
    return this.management.reports(query);
  }

  @Patch('admin/reports/:id')
  @RequireRoles('ADMIN')
  @RequirePermissions(Permission.ModerateContent)
  @ApiOperation({
    summary: 'Resolve a content report privately or send the reporter a reply',
  })
  resolve(
    @CurrentActor() actor: Actor,
    @Param('id', uuid) id: string,
    @Body() body: ResolveReportDto,
  ) {
    return this.management.resolve(actor, id, body);
  }
}

@Module({
  imports: [DatabaseModule],
  controllers: [ManagementController],
  providers: [ManagementService],
})
export class ManagementModule {}
