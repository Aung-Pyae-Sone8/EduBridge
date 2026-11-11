BEGIN;

-- CreateEnum
CREATE TYPE "CourseReviewStatus" AS ENUM ('UNSUBMITTED', 'PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "LessonFormat" AS ENUM ('TEXT', 'VIDEO', 'DOCUMENT');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ModerationAction" ADD VALUE 'APPROVE_COURSE';
ALTER TYPE "ModerationAction" ADD VALUE 'REJECT_COURSE';

-- AlterTable
ALTER TABLE "Course" ADD COLUMN     "archivedAt" TIMESTAMPTZ(3),
ADD COLUMN     "moderatedAt" TIMESTAMPTZ(3),
ADD COLUMN     "reviewReason" VARCHAR(500),
ADD COLUMN     "reviewStatus" "CourseReviewStatus" NOT NULL DEFAULT 'UNSUBMITTED',
ADD COLUMN     "reviewedAt" TIMESTAMPTZ(3),
ADD COLUMN     "submittedAt" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "Lesson" ADD COLUMN     "format" "LessonFormat" NOT NULL DEFAULT 'TEXT',
ADD COLUMN     "previewable" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "Course_reviewStatus_submittedAt_id_idx" ON "Course"("reviewStatus", "submittedAt", "id");

-- CreateIndex
CREATE INDEX "Lesson_courseId_idx" ON "Lesson"("courseId");

-- Preserve existing publication and hidden states when introducing course review.
UPDATE "Course"
SET "reviewStatus" = 'APPROVED', "submittedAt" = "publishedAt", "reviewedAt" = "publishedAt",
    "reviewReason" = 'Imported prior publication',
    "moderatedAt" = CASE WHEN "status" = 'HIDDEN' THEN "publishedAt" END
WHERE "publishedAt" IS NOT NULL;

UPDATE "Lesson" AS lesson
SET "format" = CASE WHEN EXISTS (
  SELECT 1 FROM "LessonResource" WHERE "lessonId" = lesson."id" AND "kind" = 'VIDEO'
) THEN 'VIDEO'::"LessonFormat" ELSE 'DOCUMENT'::"LessonFormat" END
WHERE btrim(lesson."body") = '' AND EXISTS (
  SELECT 1 FROM "LessonResource" WHERE "lessonId" = lesson."id" AND "kind" IN ('VIDEO', 'PDF')
);

ALTER TABLE "Course" ADD CONSTRAINT "Course_review_state_check" CHECK (
  ("reviewStatus" = 'UNSUBMITTED' AND num_nonnulls("submittedAt", "reviewedAt", "reviewReason") = 0)
  OR ("reviewStatus" = 'PENDING' AND "submittedAt" IS NOT NULL AND "reviewedAt" IS NULL AND "reviewReason" IS NULL)
  OR ("reviewStatus" IN ('APPROVED', 'REJECTED') AND num_nonnulls("submittedAt", "reviewedAt", "reviewReason") = 3)
);
ALTER TABLE "Course" ADD CONSTRAINT "Course_publication_review_check"
  CHECK ("publishedAt" IS NULL OR "reviewStatus" = 'APPROVED');
ALTER TABLE "Course" ADD CONSTRAINT "Course_visibility_state_check"
  CHECK (("archivedAt" IS NULL OR "status" <> 'PUBLISHED') AND ("moderatedAt" IS NULL OR "status" = 'HIDDEN'));

ALTER TABLE "AuditEvent" DROP CONSTRAINT "AuditEvent_target_check";
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_target_check" CHECK (
  ("action"::text IN ('PROVISION_INSTRUCTOR', 'ENABLE_ACCOUNT', 'DISABLE_ACCOUNT')
    AND "targetUserId" IS NOT NULL AND "courseId" IS NULL)
  OR ("action"::text IN ('HIDE_COURSE', 'RESTORE_COURSE', 'APPROVE_COURSE', 'REJECT_COURSE')
    AND "courseId" IS NOT NULL AND "targetUserId" IS NULL)
);

INSERT INTO "CourseCategory" ("id", "slug", "label") VALUES
  (gen_random_uuid(), 'technology', 'Technology'),
  (gen_random_uuid(), 'business', 'Business'),
  (gen_random_uuid(), 'languages', 'Languages')
ON CONFLICT ("slug") DO NOTHING;
INSERT INTO "Topic" ("id", "slug", "label") VALUES
  (gen_random_uuid(), 'web-development', 'Web Development'),
  (gen_random_uuid(), 'digital-literacy', 'Digital Literacy'),
  (gen_random_uuid(), 'english', 'English')
ON CONFLICT ("slug") DO NOTHING;

COMMIT;
