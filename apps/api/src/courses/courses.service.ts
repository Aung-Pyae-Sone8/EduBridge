import { serverTime } from '../database/database-time.js';
import { requireActiveActor } from '../auth/account-lock.js';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import type { Prisma } from '../../generated/prisma/client.js';
import type { Actor } from '../auth/authorization.js';
import { paginated, pagination } from '../common/query.js';
import { PrismaService } from '../database/prisma.service.js';
import {
  invalidateReview,
  lockCourse,
  mapConstraint,
  published,
  requireChanges,
  requireEditable,
} from './course-access.js';
import type {
  CatalogQuery,
  CourseDto,
  CoursePatchDto,
  ManagementQuery,
} from './course.dto.js';
import { prepareThumbnail, thumbnailPath } from './thumbnail.js';

export const card = {
  id: true,
  slug: true,
  title: true,
  summary: true,
  thumbnailUrl: true,
  level: true,
  publishedAt: true,
  category: { select: { id: true, slug: true, label: true } },
  topics: { orderBy: { topic: { slug: 'asc' } }, select: { topic: true } },
  instructor: { select: { user: { select: { displayName: true } } } },
} satisfies Prisma.CourseSelect;

const state = {
  id: true,
  status: true,
  reviewStatus: true,
  reviewReason: true,
  reviewedAt: true,
  submittedAt: true,
  archivedAt: true,
  moderatedAt: true,
  publishedAt: true,
} satisfies Prisma.CourseSelect;
const management = {
  ...card,
  objectives: true,
  ...state,
  updatedAt: true,
} satisfies Prisma.CourseSelect;
const outlineLesson = {
  id: true,
  title: true,
  format: true,
  durationSeconds: true,
  position: true,
  previewable: true,
} as const;
const outline = {
  orderBy: { position: 'asc' },
  select: {
    id: true,
    title: true,
    position: true,
    lessons: { orderBy: { position: 'asc' }, select: outlineLesson },
  },
} satisfies Prisma.Course$sectionsArgs;

function cursorValue(cursor: string) {
  const [iso, id, extra] = Buffer.from(cursor, 'base64url')
    .toString('utf8')
    .split('|');
  const date = new Date(iso ?? '');
  if (
    !id ||
    !isUUID(id, '4') ||
    extra !== undefined ||
    !Number.isFinite(+date) ||
    date.toISOString() !== iso
  ) {
    throw new BadRequestException('Invalid catalog cursor');
  }
  return { date, id };
}

@Injectable()
export class CoursesService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async catalog(query: CatalogQuery) {
    const popular = query.sort === 'popular';
    const cursor =
      query.cursor && !popular ? cursorValue(query.cursor) : undefined;
    if (popular && query.cursor && !isUUID(query.cursor, '4'))
      throw new BadRequestException('Invalid catalog cursor');
    const search = query.search?.replace(/[\\%_]/g, '\\$&');
    const where: Prisma.CourseWhereInput = {
      ...published,
      level: query.level,
      category: query.category ? { slug: query.category } : undefined,
      topics: query.topic
        ? { some: { topic: { slug: query.topic } } }
        : undefined,
      AND: [
        ...(search
          ? [
              {
                OR: [
                  { title: { contains: search, mode: 'insensitive' as const } },
                  {
                    topics: {
                      some: {
                        topic: {
                          label: {
                            contains: search,
                            mode: 'insensitive' as const,
                          },
                        },
                      },
                    },
                  },
                ],
              },
            ]
          : []),
        ...(cursor
          ? [
              {
                OR: [
                  { publishedAt: { lt: cursor.date } },
                  { publishedAt: cursor.date, id: { gt: cursor.id } },
                ],
              },
            ]
          : []),
      ],
    };
    const rows = await this.prisma.client.course.findMany({
      where,
      select: card,
      orderBy: [
        ...(popular ? [{ enrollments: { _count: 'desc' as const } }] : []),
        { publishedAt: 'desc' },
        { id: 'asc' },
      ],
      ...(popular && query.cursor
        ? { cursor: { id: query.cursor }, skip: 1 }
        : {}),
      take: query.limit + 1,
    });
    const items = rows.slice(0, query.limit);
    const last = items.at(-1);
    return {
      items,
      nextCursor:
        rows.length > query.limit && last?.publishedAt
          ? popular
            ? last.id
            : Buffer.from(
                `${last.publishedAt.toISOString()}|${last.id}`,
              ).toString('base64url')
          : null,
    };
  }

  async publicDetail(id: string) {
    const row = await this.prisma.client.course.findFirst({
      where: { id, ...published },
      select: {
        ...card,
        objectives: true,
        sections: outline,
      },
    });
    if (!row) throw new NotFoundException('Course not found');
    return row;
  }

  async list(query: ManagementQuery, ownerId?: string) {
    const where: Prisma.CourseWhereInput = {
      title: query.search
        ? {
            contains: query.search.replace(/[\\%_]/g, '\\$&'),
            mode: 'insensitive',
          }
        : undefined,
      instructorId: ownerId,
      status: query.status,
      reviewStatus:
        query.reviewStatus ?? (ownerId ? undefined : ('PENDING' as const)),
      archivedAt: ownerId ? undefined : null,
    };
    const client = this.prisma.client;
    const [items, total] = await client.$transaction(
      [
        client.course.findMany({
          where,
          ...pagination(query),
          select: management,
          orderBy: ownerId
            ? [{ updatedAt: 'desc' }, { id: 'asc' }]
            : [{ submittedAt: 'asc' }, { id: 'asc' }],
        }),
        client.course.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return paginated(items, total, query);
  }

  async detail(id: string, ownerId?: string) {
    const row = await this.prisma.client.course.findFirst({
      where: { id, instructorId: ownerId },
      select: {
        ...management,
        sections: outline,
      },
    });
    if (!row) throw new NotFoundException('Course not found');
    return row;
  }

  private async taxonomy(
    tx: Prisma.TransactionClient,
    categoryId?: string,
    topics?: string[],
  ) {
    if (
      categoryId &&
      !(await tx.courseCategory.findUnique({
        where: { id: categoryId },
        select: { id: true },
      }))
    ) {
      throw new BadRequestException('Category does not exist');
    }
    if (
      topics?.length &&
      (await tx.topic.count({ where: { id: { in: topics } } })) !==
        topics.length
    ) {
      throw new BadRequestException('One or more topics do not exist');
    }
  }

  async thumbnail(id: string) {
    const row = await this.prisma.client.courseThumbnail.findUnique({
      where: { id },
      select: { image: true },
    });
    if (!row) throw new NotFoundException('Course image not found');
    return row.image;
  }

  async create(
    actor: Actor,
    { topicIds, thumbnailImage, ...fields }: CourseDto,
  ) {
    const thumbnail = await prepareThumbnail(
      thumbnailImage,
      fields.thumbnailUrl,
    );
    if (thumbnail) fields.thumbnailUrl = thumbnailPath(thumbnail.id);
    return mapConstraint(() =>
      this.prisma.transaction(async (tx) => {
        await requireActiveActor(tx, actor);
        await this.taxonomy(tx, fields.categoryId, topicIds);
        return tx.course.create({
          data: {
            ...fields,
            thumbnail: thumbnail ? { create: thumbnail } : undefined,
            instructorId: actor.userId,
            topics: {
              create: (topicIds ?? []).map((topicId) => ({ topicId })),
            },
          },
          select: management,
        });
      }),
    );
  }

  async update(actor: Actor, id: string, input: CoursePatchDto) {
    requireChanges(input);
    const { topicIds, thumbnailImage, ...fields } = input;
    const thumbnail = await prepareThumbnail(
      thumbnailImage,
      fields.thumbnailUrl,
    );
    if (thumbnail) fields.thumbnailUrl = thumbnailPath(thumbnail.id);
    return mapConstraint(() =>
      this.prisma.transaction(async (tx) => {
        await requireActiveActor(tx, actor);
        const course = await lockCourse(tx, id, true, actor.userId);
        if (course.archivedAt || course.reviewStatus === 'PENDING')
          throw new ConflictException('Course cannot be edited');
        if (
          course.publishedAt &&
          fields.slug !== undefined &&
          fields.slug !== course.slug
        ) {
          throw new ConflictException('A published course slug cannot change');
        }
        await this.taxonomy(tx, fields.categoryId, topicIds);
        if (topicIds !== undefined) {
          await tx.courseTopic.deleteMany({ where: { courseId: id } });
          if (topicIds.length)
            await tx.courseTopic.createMany({
              data: topicIds.map((topicId) => ({ courseId: id, topicId })),
            });
        }
        if (fields.thumbnailUrl !== undefined) {
          await tx.courseThumbnail.deleteMany({ where: { courseId: id } });
          if (thumbnail)
            await tx.courseThumbnail.create({
              data: { ...thumbnail, courseId: id },
            });
        }
        if (!course.publishedAt) await invalidateReview(tx, course);
        return tx.course.update({
          where: { id },
          data: fields,
          select: management,
        });
      }),
    );
  }

  submit(actor: Actor, id: string) {
    return this.prisma.transaction(async (tx) => {
      await requireActiveActor(tx, actor);
      const course = await lockCourse(tx, id, true, actor.userId);
      if (course.reviewStatus === 'PENDING' && !course.archivedAt)
        return tx.course.findUniqueOrThrow({ where: { id }, select: state });
      requireEditable(course);
      if (course.reviewStatus === 'APPROVED')
        throw new ConflictException('Course is already approved');
      await this.validateContent(tx, id);
      return tx.course.update({
        where: { id },
        data: {
          reviewStatus: 'PENDING',
          submittedAt: new Date(),
          reviewedAt: null,
          reviewReason: null,
        },
        select: state,
      });
    });
  }

  review(
    actor: Actor,
    id: string,
    decision: 'APPROVED' | 'REJECTED',
    reason: string,
  ) {
    return this.prisma.transaction(async (tx) => {
      await requireActiveActor(tx, actor);
      const course = await lockCourse(tx, id, true);
      if (course.archivedAt || course.reviewStatus !== 'PENDING')
        throw new ConflictException('Course is not awaiting review');
      if (decision === 'APPROVED') await this.validateContent(tx, id);
      await tx.auditEvent.create({
        data: {
          actorId: actor.userId,
          courseId: id,
          reason,
          action: decision === 'APPROVED' ? 'APPROVE_COURSE' : 'REJECT_COURSE',
        },
      });
      return tx.course.update({
        where: { id },
        data: {
          reviewStatus: decision,
          reviewedAt: new Date(),
          reviewReason: reason,
        },
        select: state,
      });
    });
  }

  publish(actor: Actor, id: string, visible: boolean) {
    return this.prisma.transaction(async (tx) => {
      await requireActiveActor(tx, actor);
      const course = await lockCourse(tx, id, true, actor.userId);
      if (
        course.archivedAt ||
        course.moderatedAt ||
        course.reviewStatus !== 'APPROVED'
      ) {
        throw new ConflictException(
          'Publication requires an approved, available course',
        );
      }
      if (!visible && !course.publishedAt)
        throw new ConflictException('Course has never been published');
      if (visible && course.status !== 'PUBLISHED')
        await this.validateContent(tx, id, !course.publishedAt);
      return tx.course.update({
        where: { id },
        data: {
          status: visible ? 'PUBLISHED' : 'HIDDEN',
          publishedAt: course.publishedAt ?? new Date(),
        },
        select: state,
      });
    });
  }

  archive(actor: Actor, id: string) {
    return this.prisma.transaction(async (tx) => {
      await requireActiveActor(tx, actor);
      const course = await lockCourse(tx, id, true, actor.userId);
      return tx.course.update({
        where: { id },
        data: {
          archivedAt: course.archivedAt ?? new Date(),
          status: course.publishedAt ? 'HIDDEN' : 'DRAFT',
        },
        select: state,
      });
    });
  }

  moderate(actor: Actor, id: string, hide: boolean, reason: string) {
    return this.prisma.transaction(async (tx) => {
      await requireActiveActor(tx, actor);
      const course = await lockCourse(tx, id, true);
      if (
        course.archivedAt ||
        !course.publishedAt ||
        (hide ? course.status !== 'PUBLISHED' : !course.moderatedAt)
      ) {
        throw new ConflictException(
          'Course does not support this visibility change',
        );
      }
      await tx.auditEvent.create({
        data: {
          actorId: actor.userId,
          courseId: id,
          reason,
          action: hide ? 'HIDE_COURSE' : 'RESTORE_COURSE',
        },
      });
      return tx.course.update({
        where: { id },
        data: {
          status: hide ? 'HIDDEN' : 'PUBLISHED',
          moderatedAt: hide ? new Date() : null,
        },
        select: state,
      });
    });
  }

  private async validateContent(
    tx: Prisma.TransactionClient,
    courseId: string,
    checkDeadlines = true,
  ) {
    if (!(await tx.lesson.count({ where: { courseId } })))
      throw new ConflictException('Course must contain a lesson');
    const invalid = await tx.lesson.findFirst({
      where: {
        courseId,
        OR: [
          { format: 'TEXT', body: '' },
          { format: 'VIDEO', resources: { none: { kind: 'VIDEO' } } },
          { format: 'DOCUMENT', resources: { none: { kind: 'PDF' } } },
          { resources: { some: { asset: { state: { not: 'READY' } } } } },
        ],
      },
      select: { id: true },
    });
    if (invalid)
      throw new ConflictException(
        'Lessons need content matching their format and ready resources',
      );
    if (
      checkDeadlines &&
      (await tx.assignment.findFirst({
        where: { courseId, dueAt: { lte: await serverTime(tx) } },
        select: { id: true },
      }))
    )
      throw new ConflictException(
        'Assignment deadlines must be in the future before first publication',
      );
  }
}
