ALTER TABLE "User" ADD CONSTRAINT "User_email_normalized_check"
  CHECK ("email" <> '' AND "email" !~ '[[:space:]]' AND "email" = lower("email"));

ALTER TABLE "Course" ADD CONSTRAINT "Course_publication_check"
  CHECK (("status" IN ('PUBLISHED', 'HIDDEN')) = ("publishedAt" IS NOT NULL));

ALTER TABLE "CourseSection" ADD CONSTRAINT "CourseSection_position_check" CHECK ("position" > 0);
ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_position_check" CHECK ("position" > 0);
ALTER TABLE "LessonResource" ADD CONSTRAINT "LessonResource_position_check" CHECK ("position" > 0);
ALTER TABLE "Question" ADD CONSTRAINT "Question_position_check" CHECK ("position" > 0);
ALTER TABLE "AnswerOption" ADD CONSTRAINT "AnswerOption_position_check" CHECK ("position" > 0);
CREATE UNIQUE INDEX "AnswerOption_one_correct_per_question"
  ON "AnswerOption" ("questionId") WHERE "isCorrect";

ALTER TABLE "MediaAsset"
  ADD CONSTRAINT "MediaAsset_verified_metadata_check" CHECK (
    num_nonnulls("byteSize", "sha256", "readyAt") IN (0, 3)
    AND ("byteSize" IS NULL OR "byteSize" > 0)
    AND ("sha256" IS NULL OR "sha256" ~ '^[0-9A-Fa-f]{64}$')
  ),
  ADD CONSTRAINT "MediaAsset_state_check" CHECK (
    ("state" <> 'PENDING' OR "readyAt" IS NULL)
    AND ("state" <> 'READY' OR "readyAt" IS NOT NULL)
    AND (("state" = 'DELETED') = ("deletedAt" IS NOT NULL))
  ),
  ADD CONSTRAINT "MediaAsset_chronology_check" CHECK (
    ("readyAt" IS NULL OR "createdAt" <= "readyAt")
    AND ("deletedAt" IS NULL OR coalesce("readyAt", "createdAt") <= "deletedAt")
  );

ALTER TABLE "Quiz" ADD CONSTRAINT "Quiz_pass_percent_check" CHECK ("passPercent" BETWEEN 0 AND 100);
ALTER TABLE "QuizAttempt" ADD CONSTRAINT "QuizAttempt_score_check"
  CHECK ("questionCount" > 0 AND "correctCount" BETWEEN 0 AND "questionCount");

ALTER TABLE "AssignmentSubmission"
  ADD CONSTRAINT "AssignmentSubmission_revision_check" CHECK ("revision" >= 1),
  ADD CONSTRAINT "AssignmentSubmission_grade_percent_check" CHECK ("gradePercent" BETWEEN 0 AND 100),
  ADD CONSTRAINT "AssignmentSubmission_grade_fields_check"
    CHECK (num_nonnulls("gradePercent", "feedback", "gradedAt", "gradedById") IN (0, 4));

ALTER TABLE "LearningRecommendation" ADD CONSTRAINT "LearningRecommendation_rank_check"
  CHECK ("rank" BETWEEN 1 AND 5);

ALTER TABLE "AuditEvent"
  ADD CONSTRAINT "AuditEvent_reason_check" CHECK ("reason" ~ '[^[:space:]]'),
  ADD CONSTRAINT "AuditEvent_target_check" CHECK (
    ("action" IN ('PROVISION_INSTRUCTOR', 'ENABLE_ACCOUNT', 'DISABLE_ACCOUNT')
      AND "targetUserId" IS NOT NULL AND "courseId" IS NULL)
    OR ("action" IN ('HIDE_COURSE', 'RESTORE_COURSE')
      AND "courseId" IS NOT NULL AND "targetUserId" IS NULL)
  );
