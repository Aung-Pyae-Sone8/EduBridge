import { serverTime } from '../database/database-time.js';
import {
  BadRequestException,
  ConflictException,
  GoneException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma, QuizAttempt } from '../../generated/prisma/client.js';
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
  scopedLesson,
} from '../learning/learning-access.js';
import type { ManualQuizGradeDto, QuizDto, SubmitQuizDto } from './quiz.dto.js';
import {
  answerDigest,
  canonicalAnswers,
  gradeAnswers,
  quizScore,
  shuffled,
  validateQuestions,
} from './quiz-grading.js';

const header = {
  id: true,
  courseId: true,
  lessonId: true,
  title: true,
  required: true,
  passPercent: true,
  timeLimitSeconds: true,
  randomizeQuestions: true,
  randomizeOptions: true,
} satisfies Prisma.QuizSelect;
const definition = {
  ...header,
  questions: {
    orderBy: { position: 'asc' },
    include: { options: { orderBy: { position: 'asc' } } },
  },
} satisfies Prisma.QuizSelect;

function questions(input: QuizDto['questions']) {
  return input.map(({ kind, prompt, explanation, options = [] }, index) => ({
    kind,
    prompt,
    explanation,
    position: index + 1,
    options: {
      create: options.map(({ text, correct }, index) => ({
        text,
        isCorrect: correct,
        position: index + 1,
      })),
    },
  }));
}
function summary(attempt: QuizAttempt, passPercent: number) {
  return {
    id: attempt.id,
    quizId: attempt.quizId,
    enrollmentId: attempt.enrollmentId,
    status: attempt.status,
    startedAt: attempt.startedAt,
    expiresAt: attempt.expiresAt,
    submittedAt: attempt.submittedAt,
    gradedAt: attempt.gradedAt,
    questionCount: attempt.questionCount,
    correctCount: attempt.correctCount,
    passed: attempt.passed,
    percent:
      attempt.correctCount === null
        ? null
        : quizScore(attempt.correctCount, attempt.questionCount, passPercent)
            .percent,
  };
}

@Injectable()
export class QuizzesService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  author(actor: Actor, courseId: string, input: QuizDto, id?: string) {
    validateQuestions(input.questions);
    return mapConstraint(() =>
      this.prisma.transaction(async (tx) => {
        const course = await ownedCourse(tx, actor, courseId, true);
        if (input.lessonId) await scopedLesson(tx, courseId, input.lessonId);
        const { questions: items, ...fields } = input;
        const data = {
          ...fields,
          lessonId: fields.lessonId ?? null,
          required: fields.required ?? false,
          randomizeQuestions: fields.randomizeQuestions ?? false,
          randomizeOptions: fields.randomizeOptions ?? false,
        };
        if (id) {
          await this.quiz(tx, courseId, id);
          await tx.answerOption.deleteMany({
            where: { question: { quizId: id } },
          });
          await tx.question.deleteMany({ where: { quizId: id } });
        }
        const nested = { ...data, questions: { create: questions(items) } };
        const result = id
          ? await tx.quiz.update({
              where: { id },
              data: nested,
              select: definition,
            })
          : await tx.quiz.create({
              data: { ...nested, courseId },
              select: definition,
            });
        await invalidateReview(tx, course);
        return result;
      }),
    );
  }

  remove(actor: Actor, courseId: string, id: string) {
    return mapConstraint(() =>
      this.prisma.transaction(async (tx) => {
        const course = await ownedCourse(tx, actor, courseId, true);
        await this.quiz(tx, courseId, id);
        await tx.answerOption.deleteMany({
          where: { question: { quizId: id } },
        });
        await tx.question.deleteMany({ where: { quizId: id } });
        await tx.quiz.delete({ where: { id } });
        await invalidateReview(tx, course);
      }),
    );
  }

  private async quiz(
    tx: Prisma.TransactionClient,
    courseId: string,
    id: string,
  ) {
    const row = await tx.quiz.findUnique({
      where: { id_courseId: { id, courseId } },
      select: header,
    });
    if (!row) throw new NotFoundException('Quiz not found');
    return row;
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
      const items = await tx.quiz.findMany({
        where,
        ...pagination(query),
        orderBy: [{ title: 'asc' }, { id: 'asc' }],
        select: header,
      });
      return paginated(items, await tx.quiz.count({ where }), query);
    });
  }

  authoredDetail(actor: Actor, courseId: string, id: string) {
    return this.prisma.transaction(async (tx) => {
      await ownedCourse(tx, actor, courseId);
      const row = await tx.quiz.findUnique({
        where: { id_courseId: { id, courseId } },
        select: definition,
      });
      if (!row) throw new NotFoundException('Quiz not found');
      return row;
    });
  }

  async start(
    actor: Actor,
    courseId: string,
    quizId: string,
    attemptKey: string,
  ) {
    const result = await this.prisma.transaction(async (tx) => {
      const enrollmentId = await learningEnrollment(tx, actor, courseId, true);
      const quiz = await this.quiz(tx, courseId, quizId);
      const now = await serverTime(tx);
      await this.expire(tx, { enrollmentId, quizId }, now);
      const existing = await tx.quizAttempt.findUnique({
        where: {
          enrollmentId_quizId_attemptKey: { enrollmentId, quizId, attemptKey },
        },
      });
      if (existing)
        return {
          ...summary(existing, quiz.passPercent),
          questions:
            existing.status === 'IN_PROGRESS' ? existing.presentation : null,
        };
      if (
        await tx.quizAttempt.findFirst({
          where: { enrollmentId, quizId },
          select: { id: true },
        })
      ) {
        // Commit any expiry recorded above before rejecting a new start key.
        return null;
      }
      const rows = await tx.question.findMany({
        where: { quizId },
        orderBy: { position: 'asc' },
        select: {
          id: true,
          prompt: true,
          kind: true,
          options: {
            orderBy: { position: 'asc' },
            select: { id: true, text: true },
          },
        },
      });
      if (!rows.length) throw new ConflictException('Quiz has no questions');
      const ordered = quiz.randomizeQuestions ? shuffled(rows) : rows;
      const presentation = ordered.map(({ options, ...row }) => ({
        ...row,
        options:
          quiz.randomizeOptions && row.kind !== 'TRUE_FALSE'
            ? shuffled(options)
            : options,
      }));
      const startedAt = await serverTime(tx);
      const attempt = await tx.quizAttempt.create({
        data: {
          enrollmentId,
          courseId,
          quizId,
          attemptKey,
          questionCount: rows.length,
          startedAt,
          expiresAt: new Date(
            startedAt.getTime() + quiz.timeLimitSeconds * 1000,
          ),
          presentation,
        },
      });
      return { ...summary(attempt, quiz.passPercent), questions: presentation };
    });
    if (!result)
      throw new ConflictException('Only one attempt is allowed per quiz');
    if (result.status === 'EXPIRED')
      throw new GoneException('Quiz attempt expired');
    return result;
  }

  private expire(
    tx: Prisma.TransactionClient,
    where: Prisma.QuizAttemptWhereInput,
    now: Date,
  ) {
    return tx.quizAttempt.updateMany({
      where: { ...where, status: 'IN_PROGRESS', expiresAt: { lte: now } },
      data: { status: 'EXPIRED' },
    });
  }

  private async attempt(
    tx: Prisma.TransactionClient,
    courseId: string,
    quizId: string,
    id: string,
    enrollmentId?: string,
  ) {
    const row = await tx.quizAttempt.findFirst({
      where: { id, courseId, quizId, enrollmentId },
    });
    if (!row) throw new NotFoundException('Quiz attempt not found');
    return row;
  }

  async submit(
    actor: Actor,
    courseId: string,
    quizId: string,
    id: string,
    input: SubmitQuizDto,
  ) {
    const answers = canonicalAnswers(input.responses);
    const hash = answerDigest(answers);
    const result = await this.prisma.transaction(async (tx) => {
      const enrollmentId = await learningEnrollment(tx, actor, courseId, true);
      const quiz = await this.quiz(tx, courseId, quizId);
      const attempt = await this.attempt(
        tx,
        courseId,
        quizId,
        id,
        enrollmentId,
      );
      const now = await serverTime(tx);
      if (
        attempt.status === 'EXPIRED' ||
        (await this.expire(tx, { id }, now)).count
      )
        return null;
      if (attempt.status !== 'IN_PROGRESS') {
        if (attempt.requestHash !== hash)
          throw new ConflictException(
            'This attempt already has a different submission',
          );
        return this.result(tx, attempt, quiz.passPercent);
      }

      const key = await tx.question.findMany({
        where: { quizId },
        select: {
          id: true,
          kind: true,
          options: { select: { id: true, isCorrect: true } },
        },
      });
      if (key.length !== attempt.questionCount)
        throw new ConflictException(
          'Quiz definition changed during the attempt',
        );
      const graded = gradeAnswers(key, answers);
      await tx.quizResponse.createMany({
        data: graded.map(({ questionId, text, isCorrect }) => ({
          questionId,
          text,
          isCorrect,
          attemptId: id,
          quizId,
        })),
      });
      const selections = graded.flatMap(({ questionId, optionIds }) =>
        optionIds.map((optionId) => ({ attemptId: id, questionId, optionId })),
      );
      if (selections.length)
        await tx.quizSelection.createMany({ data: selections });
      const pending = graded.some(({ isCorrect }) => isCorrect === null);
      const count = graded.filter(({ isCorrect }) => isCorrect).length;
      const updated = await tx.quizAttempt.update({
        where: { id },
        data: {
          requestHash: hash,
          submittedAt: now,
          status: pending ? 'PENDING_GRADE' : 'GRADED',
          correctCount: pending ? null : count,
          gradedAt: pending ? null : now,
          passed: pending
            ? null
            : quizScore(count, key.length, quiz.passPercent).passed,
        },
      });
      if (!pending)
        await tx.notification.create({
          data: {
            userId: actor.userId,
            kind: 'QUIZ_GRADED',
            message: 'Your quiz results are available in your course.',
          },
        });
      return this.result(tx, updated, quiz.passPercent);
    });
    if (!result) throw new GoneException('Quiz attempt expired');
    return result;
  }

  listAttempts(
    actor: Actor,
    courseId: string,
    quizId: string,
    query: PaginationQueryDto,
    owner = false,
  ) {
    return this.prisma.transaction(async (tx) => {
      const enrollmentId = owner
        ? undefined
        : await learningEnrollment(tx, actor, courseId);
      if (owner) await ownedCourse(tx, actor, courseId);
      const quiz = await this.quiz(tx, courseId, quizId);
      const where = { courseId, quizId, enrollmentId };
      const now = await serverTime(tx);
      const rows = await tx.quizAttempt.findMany({
        where,
        ...pagination(query),
        orderBy: [{ startedAt: 'desc' }, { id: 'asc' }],
        include: {
          enrollment: {
            select: {
              student: { select: { user: { select: { displayName: true } } } },
            },
          },
        },
      });
      const items = rows.map((row) => ({
        ...summary(row, quiz.passPercent),
        ...(owner && { studentName: row.enrollment.student.user.displayName }),
        status:
          row.status === 'IN_PROGRESS' && row.expiresAt && row.expiresAt <= now
            ? 'EXPIRED'
            : row.status,
      }));
      return paginated(items, await tx.quizAttempt.count({ where }), query);
    });
  }

  detail(
    actor: Actor,
    courseId: string,
    quizId: string,
    id: string,
    owner = false,
  ) {
    return this.prisma.transaction(async (tx) => {
      const enrollmentId = owner
        ? undefined
        : await learningEnrollment(tx, actor, courseId);
      if (owner) await ownedCourse(tx, actor, courseId);
      const quiz = await this.quiz(tx, courseId, quizId);
      const attempt = await this.attempt(
        tx,
        courseId,
        quizId,
        id,
        enrollmentId,
      );
      const now = await serverTime(tx);
      if (
        attempt.status === 'IN_PROGRESS' &&
        attempt.expiresAt &&
        attempt.expiresAt <= now
      ) {
        return {
          ...summary(attempt, quiz.passPercent),
          status: 'EXPIRED',
          responses: [],
        };
      }
      if (!owner && attempt.status === 'IN_PROGRESS') {
        return {
          ...summary(attempt, quiz.passPercent),
          questions: attempt.presentation,
          serverNow: now,
          responses: [],
        };
      }
      return this.result(tx, attempt, quiz.passPercent);
    });
  }

  manualGrade(
    actor: Actor,
    courseId: string,
    quizId: string,
    id: string,
    input: ManualQuizGradeDto,
  ) {
    return this.prisma.transaction(async (tx) => {
      await ownedCourse(tx, actor, courseId);
      const quiz = await this.quiz(tx, courseId, quizId);
      const existing = await this.attempt(tx, courseId, quizId, id);
      await tx.$queryRaw`SELECT "id" FROM "Enrollment" WHERE "id" = ${existing.enrollmentId}::uuid FOR UPDATE`;
      const attempt = await this.attempt(tx, courseId, quizId, id);
      if (attempt.status !== 'PENDING_GRADE')
        throw new ConflictException('Quiz attempt does not need grading');
      const pending = await tx.quizResponse.findMany({
        where: { attemptId: id, isCorrect: null },
        select: { questionId: true },
      });
      const expected = new Set(pending.map(({ questionId }) => questionId));
      const ids = input.answers.map(({ questionId }) =>
        questionId.toLowerCase(),
      );
      if (
        ids.length !== expected.size ||
        new Set(ids).size !== ids.length ||
        ids.some((questionId) => !expected.has(questionId))
      ) {
        throw new BadRequestException(
          'Grade each pending short answer exactly once',
        );
      }
      for (const { questionId, correct, feedback } of input.answers) {
        await tx.quizResponse.update({
          where: { attemptId_questionId: { attemptId: id, questionId } },
          data: { isCorrect: correct, feedback },
        });
      }
      const correctCount = await tx.quizResponse.count({
        where: { attemptId: id, isCorrect: true },
      });
      const gradedAt = await serverTime(tx);
      const updated = await tx.quizAttempt.update({
        where: { id },
        data: {
          status: 'GRADED',
          gradedAt,
          correctCount,
          passed: quizScore(
            correctCount,
            attempt.questionCount,
            quiz.passPercent,
          ).passed,
        },
      });
      const enrollment = await tx.enrollment.findUniqueOrThrow({
        where: { id: attempt.enrollmentId },
        select: { studentId: true },
      });
      await tx.notification.create({
        data: {
          userId: enrollment.studentId,
          kind: 'QUIZ_GRADED',
          message: 'Your instructor has graded your quiz.',
        },
      });
      return this.result(tx, updated, quiz.passPercent);
    });
  }

  private async result(
    tx: Prisma.TransactionClient,
    attempt: QuizAttempt,
    passPercent: number,
  ) {
    const responses = attempt.submittedAt
      ? await tx.quizResponse.findMany({
          where: { attemptId: attempt.id },
          orderBy: { question: { position: 'asc' } },
          select: {
            questionId: true,
            text: true,
            isCorrect: true,
            feedback: true,
            question: {
              select: { prompt: true, kind: true, explanation: true },
            },
            selections: {
              orderBy: { option: { position: 'asc' } },
              select: { option: { select: { id: true, text: true } } },
            },
          },
        })
      : [];
    return { ...summary(attempt, passPercent), responses };
  }
}
