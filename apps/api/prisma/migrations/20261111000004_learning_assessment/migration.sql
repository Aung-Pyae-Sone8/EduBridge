BEGIN;

-- CreateEnum
CREATE TYPE "QuestionKind" AS ENUM ('SINGLE', 'MULTIPLE', 'TRUE_FALSE', 'SHORT_ANSWER');

-- CreateEnum
CREATE TYPE "QuizAttemptStatus" AS ENUM ('IN_PROGRESS', 'PENDING_GRADE', 'GRADED', 'EXPIRED');

-- DropForeignKey
ALTER TABLE "QuizResponse" DROP CONSTRAINT "QuizResponse_selectedOptionId_questionId_fkey";

-- DropIndex
DROP INDEX "AnswerOption_one_correct_per_question";

-- DropIndex
DROP INDEX "QuizResponse_selectedOptionId_questionId_idx";

-- AlterTable
ALTER TABLE "Lesson" ADD COLUMN     "durationSeconds" INTEGER;

-- AlterTable
ALTER TABLE "MediaAsset" ADD COLUMN     "assignmentUploadId" UUID;

-- AlterTable
ALTER TABLE "Quiz" ADD COLUMN     "lessonId" UUID,
ADD COLUMN     "randomizeOptions" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "randomizeQuestions" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "timeLimitSeconds" INTEGER NOT NULL DEFAULT 900;

-- AlterTable
ALTER TABLE "Question" ADD COLUMN     "explanation" TEXT,
ADD COLUMN     "kind" "QuestionKind" NOT NULL DEFAULT 'SINGLE';

-- AlterTable
ALTER TABLE "QuizAttempt" ADD COLUMN     "expiresAt" TIMESTAMPTZ(3),
ADD COLUMN     "gradedAt" TIMESTAMPTZ(3),
ADD COLUMN     "presentation" JSONB,
ADD COLUMN     "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "status" "QuizAttemptStatus" NOT NULL DEFAULT 'IN_PROGRESS',
ALTER COLUMN "requestHash" DROP NOT NULL,
ALTER COLUMN "correctCount" DROP NOT NULL,
ALTER COLUMN "passed" DROP NOT NULL,
ALTER COLUMN "submittedAt" DROP NOT NULL,
ALTER COLUMN "submittedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "QuizResponse" ADD COLUMN     "feedback" TEXT,
ADD COLUMN     "isCorrect" BOOLEAN,
ADD COLUMN     "text" TEXT;

-- AlterTable
ALTER TABLE "Assignment" ADD COLUMN     "allowFile" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "allowResubmission" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "allowText" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "AssignmentSubmission" ADD COLUMN     "text" TEXT,
ALTER COLUMN "assetId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "LessonActivity" (
    "enrollmentId" UUID NOT NULL,
    "lessonId" UUID NOT NULL,
    "courseId" UUID NOT NULL,
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "positionSeconds" INTEGER,
    "secondsSpent" INTEGER NOT NULL DEFAULT 0,
    "revision" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "LessonActivity_pkey" PRIMARY KEY ("enrollmentId","lessonId")
);

-- CreateTable
CREATE TABLE "QuizSelection" (
    "attemptId" UUID NOT NULL,
    "questionId" UUID NOT NULL,
    "optionId" UUID NOT NULL,

    CONSTRAINT "QuizSelection_pkey" PRIMARY KEY ("attemptId","questionId","optionId")
);

-- CreateIndex
CREATE INDEX "LessonActivity_enrollmentId_lastSeenAt_lessonId_idx" ON "LessonActivity"("enrollmentId", "lastSeenAt" DESC, "lessonId");

-- CreateIndex
CREATE INDEX "LessonActivity_lessonId_courseId_idx" ON "LessonActivity"("lessonId", "courseId");

-- CreateIndex
CREATE INDEX "QuizSelection_optionId_questionId_idx" ON "QuizSelection"("optionId", "questionId");

-- CreateIndex
CREATE INDEX "MediaAsset_assignmentUploadId_idx" ON "MediaAsset"("assignmentUploadId");

-- CreateIndex
CREATE INDEX "Quiz_lessonId_courseId_idx" ON "Quiz"("lessonId", "courseId");

-- AddForeignKey
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_assignmentUploadId_fkey" FOREIGN KEY ("assignmentUploadId") REFERENCES "Assignment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonActivity" ADD CONSTRAINT "LessonActivity_enrollmentId_courseId_fkey" FOREIGN KEY ("enrollmentId", "courseId") REFERENCES "Enrollment"("id", "courseId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonActivity" ADD CONSTRAINT "LessonActivity_lessonId_courseId_fkey" FOREIGN KEY ("lessonId", "courseId") REFERENCES "Lesson"("id", "courseId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quiz" ADD CONSTRAINT "Quiz_lessonId_courseId_fkey" FOREIGN KEY ("lessonId", "courseId") REFERENCES "Lesson"("id", "courseId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuizSelection" ADD CONSTRAINT "QuizSelection_attemptId_questionId_fkey" FOREIGN KEY ("attemptId", "questionId") REFERENCES "QuizResponse"("attemptId", "questionId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuizSelection" ADD CONSTRAINT "QuizSelection_optionId_questionId_fkey" FOREIGN KEY ("optionId", "questionId") REFERENCES "AnswerOption"("id", "questionId") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Existing completed lessons and quiz submissions keep their original timestamps and choices.
INSERT INTO "LessonActivity" ("enrollmentId", "lessonId", "courseId", "startedAt", "lastSeenAt")
SELECT "enrollmentId", "lessonId", "courseId", "completedAt", "completedAt" FROM "LessonProgress";

UPDATE "QuizAttempt" SET "status" = 'GRADED', "startedAt" = "submittedAt", "gradedAt" = "submittedAt";

INSERT INTO "QuizSelection" ("attemptId", "questionId", "optionId")
SELECT "attemptId", "questionId", "selectedOptionId" FROM "QuizResponse";

UPDATE "QuizResponse" AS response SET "isCorrect" = option."isCorrect"
FROM "AnswerOption" AS option
WHERE option."id" = response."selectedOptionId" AND option."questionId" = response."questionId";

ALTER TABLE "QuizResponse" DROP COLUMN "selectedOptionId";

-- CreateIndex
CREATE UNIQUE INDEX "QuizAttempt_one_in_progress" ON "QuizAttempt"("enrollmentId", "quizId") WHERE (status = 'IN_PROGRESS'::"QuizAttemptStatus");


ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_duration_check"
  CHECK ("durationSeconds" IS NULL OR ("format" = 'VIDEO' AND "durationSeconds" BETWEEN 1 AND 86400));

ALTER TABLE "LessonActivity" ADD CONSTRAINT "LessonActivity_values_check"
  CHECK ("lastSeenAt" >= "startedAt" AND "secondsSpent" >= 0 AND "revision" >= 0
    AND ("positionSeconds" IS NULL OR "positionSeconds" BETWEEN 0 AND 86400));

ALTER TABLE "Quiz" ADD CONSTRAINT "Quiz_time_limit_check" CHECK ("timeLimitSeconds" BETWEEN 30 AND 10800);

ALTER TABLE "QuizAttempt" ADD CONSTRAINT "QuizAttempt_lifecycle_check" CHECK (
  (("expiresAt" IS NULL AND "presentation" IS NULL AND "status" = 'GRADED')
    OR ("expiresAt" > "startedAt" AND "presentation" IS NOT NULL AND "expiresAt" IS NOT NULL))
  AND (
    ("status" IN ('IN_PROGRESS', 'EXPIRED') AND num_nonnulls("requestHash","submittedAt","gradedAt","correctCount","passed") = 0)
    OR ("status" = 'PENDING_GRADE' AND num_nonnulls("requestHash","submittedAt") = 2
        AND num_nonnulls("gradedAt","correctCount","passed") = 0)
    OR ("status" = 'GRADED' AND num_nonnulls("requestHash","submittedAt","gradedAt","correctCount","passed") = 5)
  )
  AND ("submittedAt" IS NULL OR ("submittedAt" >= "startedAt" AND ("expiresAt" IS NULL OR "submittedAt" < "expiresAt")))
  AND ("gradedAt" IS NULL OR "gradedAt" >= "submittedAt")
);

ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_format_check" CHECK ("allowFile" OR "allowText");
ALTER TABLE "AssignmentSubmission" ADD CONSTRAINT "AssignmentSubmission_content_check"
  CHECK (num_nonnulls("assetId", "text") = 1 AND ("text" IS NULL OR "text" ~ '[^[:space:]]'));
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_assignment_pdf_check"
  CHECK ("assignmentUploadId" IS NULL OR "contentType" = 'application/pdf');

COMMIT;
