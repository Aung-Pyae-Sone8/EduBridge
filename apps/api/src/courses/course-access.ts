import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type Course } from '../../generated/prisma/client.js';

export async function lockCourse(
  tx: Prisma.TransactionClient,
  id: string,
  write: boolean,
  ownerId?: string,
) {
  const owner = ownerId
    ? Prisma.sql`AND "instructorId" = ${ownerId}::uuid`
    : Prisma.empty;
  const lock = write ? Prisma.sql`FOR UPDATE` : Prisma.sql`FOR SHARE`;
  const rows = await tx.$queryRaw<
    { id: string }[]
  >`SELECT "id" FROM "Course" WHERE "id" = ${id}::uuid ${owner} ${lock}`;
  if (!rows.length) throw new NotFoundException('Course not found');
  return tx.course.findUniqueOrThrow({ where: { id } });
}

export const published = { status: 'PUBLISHED', archivedAt: null } as const;
export function requirePublished(
  course: Pick<Course, 'status' | 'archivedAt'>,
) {
  if (course.status !== 'PUBLISHED' || course.archivedAt)
    throw new NotFoundException('Course not found');
}
export function requireEditable(course: Course) {
  if (
    course.archivedAt ||
    course.publishedAt ||
    course.reviewStatus === 'PENDING'
  ) {
    throw new ConflictException('Course curriculum is frozen or under review');
  }
}
export async function invalidateReview(
  tx: Prisma.TransactionClient,
  course: Course,
) {
  if (course.reviewStatus !== 'UNSUBMITTED') {
    await tx.course.update({
      where: { id: course.id },
      data: {
        reviewStatus: 'UNSUBMITTED',
        submittedAt: null,
        reviewedAt: null,
        reviewReason: null,
      },
    });
  }
}
export function requireChanges(input: object) {
  if (!Object.values(input).some((value) => value !== undefined))
    throw new BadRequestException('Provide at least one field to update');
}
export async function mapConstraint<T>(operation: () => Promise<T>) {
  try {
    return await operation();
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error) {
      if (error.code === 'P2002')
        throw new ConflictException('A matching record already exists');
      if (error.code === 'P2003' || error.code === 'P2014')
        throw new ConflictException('Record is in use or a reference changed');
    }
    throw error;
  }
}
