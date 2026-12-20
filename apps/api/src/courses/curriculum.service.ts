import { requireActiveActor } from '../auth/account-lock.js';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import type { Actor } from '../auth/authorization.js';
import { PrismaService } from '../database/prisma.service.js';
import { resourceKind } from '../uploads/media-policy.js';
import {
  invalidateReview,
  lockCourse,
  mapConstraint,
  requireChanges,
  requireEditable,
} from './course-access.js';
import type { LessonDto, LessonPatchDto, ResourceDto } from './course.dto.js';

function nextPosition(count: number, last: number | null, limit: number) {
  if (count >= limit || last === 2_147_483_647)
    throw new ConflictException('Curriculum item limit reached');
  return (last ?? 0) + 1;
}
export function orderedPositions(
  siblings: { id: string }[],
  requested: string[],
) {
  const ids = requested.map((id) => id.toLowerCase());
  const available = new Set(siblings.map(({ id }) => id));
  if (
    ids.length !== siblings.length ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !available.has(id))
  ) {
    throw new BadRequestException('Provide each sibling ID exactly once');
  }
  return ids.map((id, index) => ({ id, position: index + 1 }));
}

@Injectable()
export class CurriculumService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private edit<T>(
    actor: Actor,
    courseId: string,
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
  ) {
    return mapConstraint(() =>
      this.prisma.transaction(async (tx) => {
        await requireActiveActor(tx, actor);
        const course = await lockCourse(tx, courseId, true, actor.userId);
        requireEditable(course);
        const result = await operation(tx);
        await invalidateReview(tx, course);
        return result;
      }),
    );
  }
  private async requireSection(
    tx: Prisma.TransactionClient,
    courseId: string,
    id: string,
  ) {
    if (
      !(await tx.courseSection.findUnique({
        where: { id_courseId: { id, courseId } },
        select: { id: true },
      }))
    ) {
      throw new NotFoundException('Section not found');
    }
  }
  private async requireLesson(
    tx: Prisma.TransactionClient,
    courseId: string,
    id: string,
  ) {
    if (
      !(await tx.lesson.findUnique({
        where: { id_courseId: { id, courseId } },
        select: { id: true },
      }))
    ) {
      throw new NotFoundException('Lesson not found');
    }
  }

  createSection(actor: Actor, courseId: string, title: string) {
    return this.edit(actor, courseId, async (tx) => {
      const siblings = await tx.courseSection.aggregate({
        where: { courseId },
        _max: { position: true },
        _count: true,
      });
      return tx.courseSection.create({
        data: {
          title,
          courseId,
          position: nextPosition(siblings._count, siblings._max.position, 100),
        },
      });
    });
  }
  updateSection(actor: Actor, courseId: string, id: string, title: string) {
    return this.edit(actor, courseId, async (tx) => {
      await this.requireSection(tx, courseId, id);
      return tx.courseSection.update({ where: { id }, data: { title } });
    });
  }
  deleteSection(actor: Actor, courseId: string, id: string) {
    return this.edit(actor, courseId, async (tx) => {
      await this.requireSection(tx, courseId, id);
      if (
        await tx.quiz.findFirst({
          where: { courseId, lesson: { sectionId: id } },
          select: { id: true },
        })
      ) {
        throw new ConflictException(
          'Remove linked lesson quizzes before deleting this section',
        );
      }
      await tx.lessonResource.deleteMany({
        where: { lesson: { sectionId: id, courseId } },
      });
      await tx.lesson.deleteMany({ where: { sectionId: id, courseId } });
      await tx.courseSection.delete({ where: { id } });
    });
  }
  createLesson(
    actor: Actor,
    courseId: string,
    sectionId: string,
    input: LessonDto,
  ) {
    return this.edit(actor, courseId, async (tx) => {
      const format = input.format ?? 'VIDEO';
      if (input.durationSeconds !== undefined && format !== 'VIDEO') {
        throw new BadRequestException('Only video lessons accept a duration');
      }
      await this.requireSection(tx, courseId, sectionId);
      const siblings = await tx.lesson.aggregate({
        where: { sectionId },
        _max: { position: true },
        _count: true,
      });
      return tx.lesson.create({
        data: {
          ...input,
          format,
          body: input.body ?? '',
          courseId,
          sectionId,
          position: nextPosition(siblings._count, siblings._max.position, 200),
        },
      });
    });
  }
  updateLesson(
    actor: Actor,
    courseId: string,
    id: string,
    input: LessonPatchDto,
  ) {
    requireChanges(input);
    return this.prisma.transaction(async (tx) => {
      await requireActiveActor(tx, actor);
      const course = await lockCourse(tx, courseId, true, actor.userId);
      const current = await tx.lesson.findUnique({
        where: { id_courseId: { id, courseId } },
      });
      if (!current) throw new NotFoundException('Lesson not found');

      // Videos published before duration tracking can fill the missing playback metadata once.
      const legacyDuration =
        course.publishedAt &&
        !course.archivedAt &&
        !course.moderatedAt &&
        current.format === 'VIDEO' &&
        current.durationSeconds === null &&
        input.durationSeconds !== undefined &&
        Object.entries(input).filter(([, value]) => value !== undefined)
          .length === 1;
      if (!legacyDuration) requireEditable(course);
      const format = input.format ?? current.format;
      if (input.durationSeconds !== undefined && format !== 'VIDEO') {
        throw new BadRequestException('Only video lessons accept a duration');
      }
      const lesson = await tx.lesson.update({
        where: { id },
        data: {
          ...input,
          durationSeconds: format === 'VIDEO' ? input.durationSeconds : null,
        },
      });
      if (!legacyDuration) await invalidateReview(tx, course);
      return lesson;
    });
  }

  deleteLesson(actor: Actor, courseId: string, id: string) {
    return this.edit(actor, courseId, async (tx) => {
      await this.requireLesson(tx, courseId, id);
      if (
        await tx.quiz.findFirst({
          where: { courseId, lessonId: id },
          select: { id: true },
        })
      ) {
        throw new ConflictException(
          'Remove linked quizzes before deleting this lesson',
        );
      }
      await tx.lessonResource.deleteMany({ where: { lessonId: id } });
      await tx.lesson.delete({ where: { id } });
    });
  }
  reorderSections(actor: Actor, courseId: string, ids: string[]) {
    return this.edit(actor, courseId, async (tx) => {
      const siblings = await tx.courseSection.findMany({
        where: { courseId },
        select: { id: true, position: true },
      });
      return this.reorder(
        tx,
        siblings,
        ids,
        Prisma.sql`"CourseSection"`,
        Prisma.sql`"courseId" = ${courseId}::uuid`,
      );
    });
  }
  reorderLessons(
    actor: Actor,
    courseId: string,
    sectionId: string,
    ids: string[],
  ) {
    return this.edit(actor, courseId, async (tx) => {
      await this.requireSection(tx, courseId, sectionId);
      const siblings = await tx.lesson.findMany({
        where: { courseId, sectionId },
        select: { id: true, position: true },
      });
      return this.reorder(
        tx,
        siblings,
        ids,
        Prisma.sql`"Lesson"`,
        Prisma.sql`"sectionId" = ${sectionId}::uuid`,
      );
    });
  }
  private async reorder(
    tx: Prisma.TransactionClient,
    siblings: { id: string; position: number }[],
    ids: string[],
    table: Prisma.Sql,
    scope: Prisma.Sql,
  ) {
    const positions = orderedPositions(siblings, ids);
    if (!positions.length) return positions;
    const max = Math.max(...siblings.map(({ position }) => position));
    if (max > 1_073_741_823)
      throw new ConflictException(
        'Curriculum positions exceed the reorder range',
      );
    // Move the siblings out of the final range before applying swaps.
    await tx.$executeRaw`UPDATE ${table} SET "position" = "position" + ${max}::int WHERE ${scope}`;
    const values = Prisma.join(
      positions.map(
        ({ id, position }) => Prisma.sql`(${id}::uuid, ${position}::int)`,
      ),
    );
    await tx.$executeRaw`
      UPDATE ${table} AS item SET "position" = ordering.position
      FROM (VALUES ${values}) AS ordering(id, position) WHERE item."id" = ordering.id
    `;
    return positions;
  }

  attach(actor: Actor, courseId: string, lessonId: string, input: ResourceDto) {
    return this.edit(actor, courseId, async (tx) => {
      await this.requireLesson(tx, courseId, lessonId);
      const [asset] = await tx.$queryRaw<{ contentType: string }[]>`
        SELECT "contentType" FROM "MediaAsset" WHERE "id" = ${input.assetId}::uuid
          AND "uploadedById" = ${actor.userId}::uuid AND "state" = 'READY' FOR SHARE
      `;
      const kind = asset && resourceKind(asset.contentType);
      if (!kind) throw new NotFoundException('Ready media asset not found');
      // edit() holds the course write lock through the check and insert.
      if (
        await tx.lessonResource.findFirst({
          where: { lessonId },
          select: { id: true },
        })
      ) {
        throw new ConflictException(
          'Remove the existing lesson file before attaching another.',
        );
      }
      return tx.lessonResource.create({
        data: {
          ...input,
          lessonId,
          kind,
          position: 1,
        },
      });
    });
  }
  detach(actor: Actor, courseId: string, lessonId: string, id: string) {
    return this.edit(actor, courseId, async (tx) => {
      await this.requireLesson(tx, courseId, lessonId);
      if (
        !(await tx.lessonResource.deleteMany({ where: { id, lessonId } })).count
      ) {
        throw new NotFoundException('Lesson resource not found');
      }
    });
  }
}
