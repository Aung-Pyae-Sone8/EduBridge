ALTER TABLE "Course"
ADD COLUMN "objectives" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "thumbnailUrl" VARCHAR(2048);

CREATE TABLE "ContentReport" (
  "id" UUID NOT NULL,
  "courseId" UUID NOT NULL,
  "reporterId" UUID NOT NULL,
  "reason" VARCHAR(500) NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolvedAt" TIMESTAMPTZ(3),
  "resolvedById" UUID,
  "resolution" VARCHAR(500),
  CONSTRAINT "ContentReport_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ContentReport_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ContentReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ContentReport_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ContentReport_resolution_check" CHECK (num_nonnulls("resolvedAt", "resolvedById", "resolution") IN (0, 3))
);
CREATE UNIQUE INDEX "ContentReport_courseId_reporterId_key" ON "ContentReport"("courseId", "reporterId");
CREATE INDEX "ContentReport_resolvedAt_createdAt_id_idx" ON "ContentReport"("resolvedAt", "createdAt", "id");
