import { serverTime } from '../database/database-time.js';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  Inject,
  Injectable,
  Module,
  Param,
  Put,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { IsInt, Max, Min, ValidateIf } from 'class-validator';
import {
  CurrentActor,
  Permission,
  RequirePermissions,
  RequireRoles,
  type Actor,
} from '../auth/authorization.js';
import { uuid } from '../courses/course.dto.js';
import { DatabaseModule } from '../database/database.module.js';
import { PrismaService } from '../database/prisma.service.js';
import { learningEnrollment, scopedLesson } from './learning-access.js';

import { creditedSeconds, MAX_VIDEO_SECONDS } from './learning-metrics.js';

class ProgressDto {
  @ApiProperty({
    description:
      'Revision returned by the last progress read, or 0 for a new lesson',
  })
  @IsInt()
  @Min(0)
  @Max(2147483646)
  expectedRevision!: number;

  @ApiPropertyOptional({
    description: 'Playback position in seconds for a video lesson',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(MAX_VIDEO_SECONDS)
  positionSeconds?: number;
}

@Injectable()
class ProgressService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  update(actor: Actor, courseId: string, lessonId: string, input: ProgressDto) {
    return this.prisma.transaction(async (tx) => {
      const enrollmentId = await learningEnrollment(tx, actor, courseId, true);
      const lesson = await scopedLesson(tx, courseId, lessonId);
      if (
        input.positionSeconds !== undefined &&
        (lesson.format !== 'VIDEO' ||
          lesson.durationSeconds === null ||
          input.positionSeconds > lesson.durationSeconds)
      ) {
        throw new BadRequestException(
          'Playback position must be within a video with a configured duration',
        );
      }
      const where = { enrollmentId_lessonId: { enrollmentId, lessonId } };
      const previous = await tx.lessonActivity.findUnique({ where });
      if ((previous?.revision ?? 0) !== input.expectedRevision)
        throw new ConflictException('Progress revision changed');
      const latest = previous
        ? await tx.lessonActivity.findFirst({
            where: { enrollmentId },
            orderBy: [{ lastSeenAt: 'desc' }, { lessonId: 'asc' }],
            select: { lessonId: true },
          })
        : null;
      const clock = await serverTime(tx);
      const now =
        previous && previous.lastSeenAt > clock ? previous.lastSeenAt : clock;
      const revision = input.expectedRevision + 1;
      const activity = await tx.lessonActivity.upsert({
        where,
        create: {
          enrollmentId,
          lessonId,
          courseId,
          revision,
          startedAt: now,
          lastSeenAt: now,
          positionSeconds: input.positionSeconds,
        },
        update: {
          lastSeenAt: now,
          positionSeconds: input.positionSeconds,
          revision,
          secondsSpent: {
            increment:
              previous && latest?.lessonId === lesson.id
                ? creditedSeconds(previous.lastSeenAt, now)
                : 0,
          },
        },
      });
      const completion = await tx.lessonProgress.findUnique({
        where,
        select: { completedAt: true },
      });
      return { ...activity, completedAt: completion?.completedAt ?? null };
    });
  }

  detail(actor: Actor, courseId: string, lessonId: string) {
    return this.prisma.transaction(async (tx) => {
      const enrollmentId = await learningEnrollment(tx, actor, courseId);
      const lesson = await scopedLesson(tx, courseId, lessonId);
      const where = { enrollmentId_lessonId: { enrollmentId, lessonId } };
      const activity = await tx.lessonActivity.findUnique({ where });
      const completion = await tx.lessonProgress.findUnique({
        where,
        select: { completedAt: true },
      });
      return {
        lesson,
        startedAt: activity?.startedAt ?? null,
        lastSeenAt: activity?.lastSeenAt ?? null,
        positionSeconds: activity?.positionSeconds ?? null,
        secondsSpent: activity?.secondsSpent ?? 0,
        revision: activity?.revision ?? 0,
        completedAt: completion?.completedAt ?? null,
      };
    });
  }

  resume(actor: Actor, courseId: string) {
    return this.prisma.transaction(async (tx) => {
      const enrollmentId = await learningEnrollment(tx, actor, courseId);
      const activity = await tx.lessonActivity.findFirst({
        where: { enrollmentId },
        orderBy: [{ lastSeenAt: 'desc' }, { lessonId: 'asc' }],
        include: {
          lesson: {
            select: {
              id: true,
              title: true,
              format: true,
              durationSeconds: true,
            },
          },
        },
      });
      if (!activity) return null;
      const completed = await tx.lessonProgress.findUnique({
        where: {
          enrollmentId_lessonId: { enrollmentId, lessonId: activity.lessonId },
        },
        select: { completedAt: true },
      });
      return { ...activity, completedAt: completed?.completedAt ?? null };
    });
  }
}

@ApiTags('learning progress')
@ApiBearerAuth()
@RequireRoles('STUDENT')
@RequirePermissions(
  Permission.AccessEnrolledLessons,
  Permission.ViewPersonalProgress,
)
@Controller('courses/:courseId')
class ProgressController {
  constructor(
    @Inject(ProgressService) private readonly progress: ProgressService,
  ) {}

  @Put('lessons/:lessonId/progress')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Start or record a lesson heartbeat and optional video playback position',
  })
  update(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) courseId: string,
    @Param('lessonId', uuid) lessonId: string,
    @Body() input: ProgressDto,
  ) {
    return this.progress.update(actor, courseId, lessonId, input);
  }

  @Get('lessons/:lessonId/progress')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Read your lesson start, completion, and playback state',
  })
  detail(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) courseId: string,
    @Param('lessonId', uuid) lessonId: string,
  ) {
    return this.progress.detail(actor, courseId, lessonId);
  }

  @Get('resume')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Resume the most recently active lesson in an enrolled course',
  })
  resume(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) courseId: string,
  ) {
    return this.progress.resume(actor, courseId);
  }
}
@Module({
  imports: [DatabaseModule],
  controllers: [ProgressController],
  providers: [ProgressService],
})
export class ProgressModule {}
