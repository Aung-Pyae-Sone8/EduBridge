import { requireActiveActor } from '../auth/account-lock.js';
import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import type { Actor } from '../auth/authorization.js';
import { PrismaService } from '../database/prisma.service.js';
import { MediaStorage } from '../uploads/media-storage.js';
import { lockCourse, requirePublished } from './course-access.js';

type Audience =
  | { kind: 'preview' }
  | { kind: 'student' | 'owner' | 'reviewer'; actor: Actor };

@Injectable()
export class DeliveryService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MediaStorage) private readonly storage: MediaStorage,
  ) {}

  private access<T>(
    audience: Audience,
    courseId: string,
    lessonId: string,
    read: (
      tx: Prisma.TransactionClient,
      lesson: Prisma.LessonWhereInput,
    ) => Promise<T>,
  ) {
    return this.prisma.transaction(async (tx) => {
      if (audience.kind !== 'preview')
        await requireActiveActor(tx, audience.actor);
      const owner =
        audience.kind === 'owner' ? audience.actor.userId : undefined;
      const course = await lockCourse(tx, courseId, false, owner);
      if (audience.kind === 'student' || audience.kind === 'preview')
        requirePublished(course);
      if (
        audience.kind === 'student' &&
        !(await tx.enrollment.findUnique({
          where: {
            studentId_courseId: { studentId: audience.actor.userId, courseId },
          },
          select: { id: true },
        }))
      )
        throw new ForbiddenException('Enrollment is required');
      return read(tx, {
        id: lessonId,
        courseId,
        previewable: audience.kind === 'preview' ? true : undefined,
      });
    });
  }

  lesson(audience: Audience, courseId: string, lessonId: string) {
    return this.access(audience, courseId, lessonId, async (tx, where) => {
      const row = await tx.lesson.findFirst({
        where,
        select: {
          id: true,
          title: true,
          body: true,
          format: true,
          durationSeconds: true,
          previewable: true,
          position: true,
          resources: {
            where: { asset: { state: 'READY' } },
            orderBy: { position: 'asc' },
            select: { id: true, label: true, kind: true, position: true },
          },
        },
      });
      if (!row) throw new NotFoundException('Lesson not found');
      return row;
    });
  }

  async resource(
    audience: Audience,
    courseId: string,
    lessonId: string,
    id: string,
    attachment = false,
  ) {
    const asset = await this.access(
      audience,
      courseId,
      lessonId,
      async (tx, lesson) => {
        const row = await tx.lessonResource.findFirst({
          where: { id, lesson, asset: { state: 'READY' } },
          select: {
            asset: {
              select: {
                objectKey: true,
                contentType: true,
                originalName: true,
              },
            },
          },
        });
        if (!row) throw new NotFoundException('Lesson resource not found');
        return row.asset;
      },
    );
    return this.storage.download(
      asset.objectKey,
      asset.contentType,
      attachment ? asset.originalName : undefined,
    );
  }
}
