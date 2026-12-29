-- Preserve historical values while removing the deadline requirement.
ALTER TABLE "Assignment" ALTER COLUMN "dueAt" DROP NOT NULL;
DROP INDEX "Assignment_courseId_dueAt_id_idx";
CREATE INDEX "Assignment_courseId_title_id_idx" ON "Assignment"("courseId", "title", "id");
