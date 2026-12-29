import { randomUUID } from 'node:crypto';
import {
  ConflictException,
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
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentActor,
  Permission,
  RequirePermissions,
  RequireRoles,
  type Actor,
} from '../auth/authorization.js';
import { PaginationQueryDto, paginated, pagination } from '../common/query.js';
import { uuid } from '../courses/course.dto.js';
import { published } from '../courses/course-access.js';
import { card } from '../courses/courses.service.js';
import { DatabaseModule } from '../database/database.module.js';
import { PrismaService } from '../database/prisma.service.js';
import {
  learningEnrollment,
  pendingAssignmentCount,
} from '../learning/learning-access.js';

const notification = {
  id: true,
  kind: true,
  message: true,
  createdAt: true,
  readAt: true,
} as const;

@Injectable()
class StudentService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  dashboard(studentId: string) {
    return this.prisma.transaction(async (tx) => {
      const enrollment = { studentId, course: published };
      const [recent, activity, pendingAssignments, scores, suggested] =
        await Promise.all([
          tx.lessonActivity.findMany({
            where: { enrollment },
            orderBy: [{ lastSeenAt: 'desc' }, { lessonId: 'asc' }],
            take: 6,
            select: {
              courseId: true,
              lessonId: true,
              lastSeenAt: true,
              positionSeconds: true,
              lesson: { select: { title: true } },
              enrollment: { select: { course: { select: { title: true } } } },
            },
          }),
          tx.lessonActivity.aggregate({
            where: { enrollment },
            _count: true,
            _sum: { secondsSpent: true },
          }),
          tx.assignment.findMany({
            where: {
              course: { ...published, enrollments: { some: { studentId } } },
              submissions: { none: { enrollment: { studentId } } },
            },
            orderBy: [{ title: 'asc' }, { id: 'asc' }],
            take: 6,
            select: {
              id: true,
              courseId: true,
              title: true,
              course: { select: { title: true } },
            },
          }),
          tx.quizAttempt.findMany({
            where: { enrollment, status: 'GRADED' },
            orderBy: [{ gradedAt: 'desc' }, { id: 'asc' }],
            take: 6,
            select: {
              id: true,
              courseId: true,
              quizId: true,
              correctCount: true,
              questionCount: true,
              quiz: { select: { title: true } },
            },
          }),
          tx.enrollment.findMany({
            where: {
              ...enrollment,
              course: {
                ...published,
                sections: {
                  some: {
                    lessons: {
                      some: {
                        progress: { none: { enrollment: { studentId } } },
                      },
                    },
                  },
                },
              },
            },
            orderBy: [{ enrolledAt: 'desc' }, { id: 'asc' }],
            take: 6,
            select: {
              course: {
                select: {
                  id: true,
                  title: true,
                  sections: {
                    where: {
                      lessons: {
                        some: {
                          progress: { none: { enrollment: { studentId } } },
                        },
                      },
                    },
                    orderBy: { position: 'asc' },
                    take: 1,
                    select: {
                      lessons: {
                        where: {
                          progress: { none: { enrollment: { studentId } } },
                        },
                        orderBy: { position: 'asc' },
                        take: 1,
                        select: { id: true, title: true },
                      },
                    },
                  },
                },
              },
            },
          }),
        ]);
      return {
        recent,
        activity: {
          lessonsOpened: activity._count,
          secondsSpent: activity._sum.secondsSpent ?? 0,
        },
        pendingAssignments,
        scores,
        suggested: suggested.flatMap(({ course }) =>
          course.sections.flatMap(({ lessons }) =>
            lessons.map((lesson) => ({
              ...lesson,
              courseId: course.id,
              courseTitle: course.title,
            })),
          ),
        ),
      };
    });
  }

  async recommendations(studentId: string) {
    const db = this.prisma.client;
    const topics = await db.courseTopic.findMany({
      where: { course: { enrollments: { some: { studentId } } } },
      distinct: ['topicId'],
      select: { topicId: true },
    });
    const where = { ...published, enrollments: { none: { studentId } } };
    const orderBy = [
      { enrollments: { _count: 'desc' } },
      { publishedAt: 'desc' },
      { id: 'asc' },
    ] as const;
    const related = topics.length
      ? await db.course.findMany({
          where: {
            ...where,
            topics: {
              some: { topicId: { in: topics.map(({ topicId }) => topicId) } },
            },
          },
          select: card,
          take: 12,
          orderBy: [...orderBy],
        })
      : [];
    if (related.length === 12) return related;
    return [
      ...related,
      ...(await db.course.findMany({
        where: { ...where, id: { notIn: related.map(({ id }) => id) } },
        select: card,
        take: 12 - related.length,
        orderBy: [...orderBy],
      })),
    ];
  }

  notifications(userId: string, query: PaginationQueryDto) {
    return this.prisma.transaction(async (tx) => {
      const where = { userId };
      const items = await tx.notification.findMany({
        where,
        select: notification,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pagination(query),
      });
      const total = await tx.notification.count({ where });
      const unreadCount = await tx.notification.count({
        where: { userId, readAt: null },
      });
      return { ...paginated(items, total, query), unreadCount };
    });
  }

  async read(userId: string, id: string) {
    return this.prisma.transaction(async (tx) => {
      await tx.notification.updateMany({
        where: { userId, id, readAt: null },
        data: { readAt: new Date() },
      });
      const item = await tx.notification.findFirst({
        where: { userId, id },
        select: notification,
      });
      if (!item) throw new NotFoundException('Notification not found');
      return item;
    });
  }

  certificates(studentId: string, query: PaginationQueryDto) {
    return this.prisma.transaction(async (tx) => {
      const where = { enrollment: { studentId } };
      const items = await tx.certificate.findMany({
        where,
        orderBy: [{ issuedAt: 'desc' }, { reference: 'asc' }],
        ...pagination(query),
      });
      return paginated(items, await tx.certificate.count({ where }), query);
    });
  }

  claim(actor: Actor, courseId: string) {
    return this.prisma.transaction(async (tx) => {
      const enrollmentId = await learningEnrollment(tx, actor, courseId, true);
      const existing = await tx.certificate.findUnique({
        where: { enrollmentId },
      });
      if (existing) return existing;
      const [remaining, lessonCount, quizzes, assignments] = await Promise.all([
        tx.lesson.count({
          where: { courseId, progress: { none: { enrollmentId } } },
        }),
        tx.lesson.count({ where: { courseId } }),
        tx.quiz.count({
          where: {
            courseId,
            required: true,
            attempts: {
              none: { enrollmentId, status: 'GRADED', passed: true },
            },
          },
        }),
        pendingAssignmentCount(tx, courseId, enrollmentId),
      ]);
      if (assignments)
        throw new ConflictException(
          'Submit all course assignments before claiming a certificate.',
        );
      if (!lessonCount || remaining || quizzes)
        throw new ConflictException(
          'Complete all lessons and pass all required quizzes before claiming a certificate.',
        );
      const user = await tx.user.findUniqueOrThrow({
        where: { id: actor.userId },
        select: { displayName: true },
      });
      const course = await tx.course.findUniqueOrThrow({
        where: { id: courseId },
        select: { title: true },
      });
      return tx.certificate.create({
        data: {
          enrollmentId,
          reference: randomUUID(),
          issuedName: user.displayName,
          issuedCourseTitle: course.title,
        },
      });
    });
  }
}

@ApiTags('student learning')
@ApiBearerAuth()
@RequireRoles('STUDENT')
@RequirePermissions(Permission.ViewPersonalProgress)
@Controller()
class StudentController {
  constructor(
    @Inject(StudentService) private readonly student: StudentService,
  ) {}

  @Get('me/learning-dashboard')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Get personal learning activity, pending assignments and scores',
  })
  dashboard(@CurrentActor() actor: Actor) {
    return this.student.dashboard(actor.userId);
  }

  @Get('me/recommendations')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Get published course suggestions based on enrolled topics',
  })
  recommendations(@CurrentActor() actor: Actor) {
    return this.student.recommendations(actor.userId);
  }

  @Get('me/certificates')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List your earned certificates' })
  certificates(
    @CurrentActor() actor: Actor,
    @Query() query: PaginationQueryDto,
  ) {
    return this.student.certificates(actor.userId, query);
  }

  @Post('courses/:courseId/certificate')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Claim a certificate after meeting the course completion requirements',
  })
  claim(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) courseId: string,
  ) {
    return this.student.claim(actor, courseId);
  }
}

@ApiTags('notifications')
@ApiBearerAuth()
@RequireRoles('STUDENT', 'INSTRUCTOR')
@Controller()
class NotificationsController {
  constructor(
    @Inject(StudentService) private readonly student: StudentService,
  ) {}

  @Get('me/notifications')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List your notifications and total unread count' })
  notifications(
    @CurrentActor() actor: Actor,
    @Query() query: PaginationQueryDto,
  ) {
    return this.student.notifications(actor.userId, query);
  }

  @Patch('me/notifications/:id/read')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Mark one of your notifications as read' })
  read(@CurrentActor() actor: Actor, @Param('id', uuid) id: string) {
    return this.student.read(actor.userId, id);
  }
}

@Module({
  imports: [DatabaseModule],
  controllers: [StudentController, NotificationsController],
  providers: [StudentService],
})
export class StudentModule {}
