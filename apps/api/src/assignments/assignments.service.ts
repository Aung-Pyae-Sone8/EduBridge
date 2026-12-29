import { serverTime } from '../database/database-time.js';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { Prisma } from '../../generated/prisma/client.js';
import type { Actor } from '../auth/authorization.js';
import {
  paginated,
  pagination,
  type PaginationQueryDto,
} from '../common/query.js';
import { invalidateReview, mapConstraint } from '../courses/course-access.js';
import { PrismaService } from '../database/prisma.service.js';
import {
  learningEnrollment,
  ownedCourse,
} from '../learning/learning-access.js';
import { MediaStorage } from '../uploads/media-storage.js';
import { UploadsService } from '../uploads/uploads.service.js';
import type {
  AssignmentDto,
  AssignmentGradeDto,
  SubmissionDto,
} from './assignment.dto.js';

const submissionView = {
  enrollmentId: true,
  assignmentId: true,
  revision: true,
  text: true,
  submittedAt: true,
  gradePercent: true,
  feedback: true,
  gradedAt: true,
  asset: { select: { id: true, originalName: true, contentType: true } },
} satisfies Prisma.AssignmentSubmissionSelect;

export function validateSubmission(
  previous: { revision: number } | null,
  expectedRevision = 0,
) {
  if (previous || expectedRevision !== 0)
    throw new ConflictException(
      'Only one submission is allowed per assignment.',
    );
}

@Injectable()
export class AssignmentsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(UploadsService) private readonly uploads: UploadsService,
    @Inject(MediaStorage) private readonly storage: MediaStorage,
  ) {}

  private async assignment(
    tx: Prisma.TransactionClient,
    courseId: string,
    id: string,
  ) {
    const row = await tx.assignment.findUnique({
      where: { id_courseId: { id, courseId } },
    });
    if (!row) throw new NotFoundException('Assignment not found');
    return row;
  }

  author(actor: Actor, courseId: string, input: AssignmentDto, id?: string) {
    return mapConstraint(() =>
      this.prisma.transaction(async (tx) => {
        const course = await ownedCourse(tx, actor, courseId, true);
        const data = {
          ...input,
          allowFile: input.allowFile ?? true,
          allowText: input.allowText ?? false,
        };
        if (!data.allowFile && !data.allowText)
          throw new BadRequestException('Enable a submission format');
        if (id) await this.assignment(tx, courseId, id);
        const result = id
          ? await tx.assignment.update({ where: { id }, data })
          : await tx.assignment.create({ data: { ...data, courseId } });
        await invalidateReview(tx, course);
        return result;
      }),
    );
  }

  remove(actor: Actor, courseId: string, id: string) {
    return mapConstraint(() =>
      this.prisma.transaction(async (tx) => {
        const course = await ownedCourse(tx, actor, courseId, true);
        await this.assignment(tx, courseId, id);
        await tx.assignment.delete({ where: { id } });
        await invalidateReview(tx, course);
      }),
    );
  }

  list(
    actor: Actor,
    courseId: string,
    query: PaginationQueryDto,
    owner = false,
  ) {
    return this.prisma.transaction(async (tx) => {
      if (owner) await ownedCourse(tx, actor, courseId);
      else await learningEnrollment(tx, actor, courseId);
      const where = { courseId };
      const items = await tx.assignment.findMany({
        where,
        ...pagination(query),
        orderBy: [{ title: 'asc' }, { id: 'asc' }],
      });
      return paginated(items, await tx.assignment.count({ where }), query);
    });
  }

  studentDetail(actor: Actor, courseId: string, assignmentId: string) {
    return this.prisma.transaction(async (tx) => {
      const enrollmentId = await learningEnrollment(tx, actor, courseId);
      const assignment = await this.assignment(tx, courseId, assignmentId);
      const submission = await tx.assignmentSubmission.findUnique({
        where: { enrollmentId_assignmentId: { enrollmentId, assignmentId } },
        select: submissionView,
      });
      return { ...assignment, submission };
    });
  }

  upload(
    actor: Actor,
    courseId: string,
    assignmentId: string,
    fileName: string,
    request: Request,
  ) {
    return this.uploads.upload(actor, fileName, request, {
      assignmentId,
      authorize: async (tx) => {
        const enrollmentId = await learningEnrollment(
          tx,
          actor,
          courseId,
          true,
        );
        const assignment = await this.assignment(tx, courseId, assignmentId);
        if (!assignment.allowFile)
          throw new BadRequestException('Assignment does not accept files');
        const prior = await tx.assignmentSubmission.findUnique({
          where: { enrollmentId_assignmentId: { enrollmentId, assignmentId } },
          select: { revision: true },
        });
        validateSubmission(prior);
      },
    });
  }

  submit(
    actor: Actor,
    courseId: string,
    assignmentId: string,
    input: SubmissionDto,
  ) {
    if ((input.assetId === undefined) === (input.text === undefined)) {
      throw new BadRequestException(
        'Provide one PDF asset or one text response',
      );
    }
    return this.prisma.transaction(async (tx) => {
      const enrollmentId = await learningEnrollment(tx, actor, courseId, true);
      const assignment = await this.assignment(tx, courseId, assignmentId);
      const where = {
        enrollmentId_assignmentId: { enrollmentId, assignmentId },
      };
      const previous = await tx.assignmentSubmission.findUnique({
        where,
        select: { revision: true },
      });
      validateSubmission(previous, input.expectedRevision);
      if (
        (input.assetId && !assignment.allowFile) ||
        (input.text && !assignment.allowText)
      ) {
        throw new BadRequestException('This submission format is unavailable');
      }
      if (input.assetId) {
        const asset = await tx.$queryRaw<{ id: string }[]>`
          SELECT "id" FROM "MediaAsset" WHERE "id" = ${input.assetId}::uuid
            AND "uploadedById" = ${actor.userId}::uuid AND "assignmentUploadId" = ${assignmentId}::uuid
            AND "state" = 'READY' AND "contentType" = 'application/pdf' FOR SHARE
        `;
        if (!asset.length)
          throw new NotFoundException('Assignment PDF not found');
      }
      const now = await serverTime(tx);
      const payload = {
        assetId: input.assetId ?? null,
        text: input.text ?? null,
        submittedAt: now,
      };
      return tx.assignmentSubmission.create({
        data: { ...payload, enrollmentId, assignmentId, courseId },
        select: submissionView,
      });
    });
  }

  submissions(
    actor: Actor,
    courseId: string,
    assignmentId: string,
    query: PaginationQueryDto,
  ) {
    return this.prisma.transaction(async (tx) => {
      await ownedCourse(tx, actor, courseId);
      await this.assignment(tx, courseId, assignmentId);
      const where = { courseId, assignmentId };
      const items = await tx.assignmentSubmission.findMany({
        where,
        ...pagination(query),
        orderBy: [{ submittedAt: 'desc' }, { enrollmentId: 'asc' }],
        select: {
          ...submissionView,
          enrollment: {
            select: {
              student: { select: { user: { select: { displayName: true } } } },
            },
          },
        },
      });
      return paginated(
        items,
        await tx.assignmentSubmission.count({ where }),
        query,
      );
    });
  }

  grade(
    actor: Actor,
    courseId: string,
    assignmentId: string,
    enrollmentId: string,
    input: AssignmentGradeDto,
  ) {
    return this.prisma.transaction(async (tx) => {
      await ownedCourse(tx, actor, courseId);
      await this.assignment(tx, courseId, assignmentId);
      await tx.$queryRaw`SELECT "id" FROM "Enrollment" WHERE "id" = ${enrollmentId}::uuid AND "courseId" = ${courseId}::uuid FOR UPDATE`;
      const where = {
        enrollmentId_assignmentId: { enrollmentId, assignmentId },
      };
      const submission = await tx.assignmentSubmission.findUnique({ where });
      if (!submission || submission.courseId !== courseId)
        throw new NotFoundException('Submission not found');
      if (
        submission.gradedAt ||
        submission.revision !== input.expectedRevision
      ) {
        throw new ConflictException(
          'Submission is already graded or its revision changed',
        );
      }
      const enrollment = await tx.enrollment.findUniqueOrThrow({
        where: { id: enrollmentId },
        select: { studentId: true },
      });
      await tx.notification.create({
        data: {
          userId: enrollment.studentId,
          kind: 'ASSIGNMENT_GRADED',
          message: 'Your instructor has graded your assignment.',
        },
      });
      return tx.assignmentSubmission.update({
        where,
        data: {
          gradePercent: input.gradePercent,
          feedback: input.feedback,
          gradedAt: await serverTime(tx),
          gradedById: actor.userId,
        },
        select: submissionView,
      });
    });
  }

  async download(
    actor: Actor,
    courseId: string,
    assignmentId: string,
    ownerEnrollmentId?: string,
  ) {
    const asset = await this.prisma.transaction(async (tx) => {
      const enrollmentId =
        ownerEnrollmentId ?? (await learningEnrollment(tx, actor, courseId));
      if (ownerEnrollmentId) await ownedCourse(tx, actor, courseId);
      const submission = await tx.assignmentSubmission.findFirst({
        where: {
          assignmentId,
          courseId,
          enrollmentId,
          asset: { state: 'READY' },
        },
        select: { asset: { select: { objectKey: true, contentType: true } } },
      });
      if (!submission?.asset)
        throw new NotFoundException('Submission PDF not found');
      return submission.asset;
    });
    return this.storage.download(asset.objectKey, asset.contentType);
  }
}
