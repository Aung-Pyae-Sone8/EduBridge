BEGIN;
ALTER TABLE "ContentReport" ADD COLUMN "lessonId" UUID,
  ADD CONSTRAINT "ContentReport_lessonId_courseId_fkey"
  FOREIGN KEY ("lessonId", "courseId") REFERENCES "Lesson"("id", "courseId")
  ON DELETE RESTRICT ON UPDATE CASCADE;

DROP INDEX "ContentReport_courseId_reporterId_key";
CREATE UNIQUE INDEX "ContentReport_courseId_reporterId_lessonId_key"
  ON "ContentReport"("courseId", "reporterId", "lessonId");
CREATE UNIQUE INDEX "ContentReport_course_only_key"
  ON "ContentReport"("courseId", "reporterId") WHERE "lessonId" IS NULL;
COMMIT;
