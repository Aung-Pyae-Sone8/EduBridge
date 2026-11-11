BEGIN;

-- CreateEnum
CREATE TYPE "AccountChallengeKind" AS ENUM ('VERIFY_EMAIL', 'RESET_PASSWORD', 'INSTRUCTOR_INVITE');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "emailVerifiedAt" TIMESTAMPTZ(3),
ALTER COLUMN "passwordHash" DROP NOT NULL;

-- AlterTable
ALTER TABLE "RefreshSession" ADD COLUMN     "deviceId" UUID;

-- AlterTable
ALTER TABLE "UserDevice" ADD COLUMN     "label" VARCHAR(120);

-- CreateTable
CREATE TABLE "AccountChallenge" (
    "userId" UUID NOT NULL,
    "kind" "AccountChallengeKind" NOT NULL,
    "tokenHash" CHAR(64) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AccountChallenge_pkey" PRIMARY KEY ("userId","kind")
);

-- CreateTable
CREATE TABLE "RefreshRotation" (
    "tokenHash" CHAR(64) NOT NULL,
    "sessionId" UUID NOT NULL,

    CONSTRAINT "RefreshRotation_pkey" PRIMARY KEY ("tokenHash")
);

-- CreateIndex
CREATE UNIQUE INDEX "AccountChallenge_tokenHash_key" ON "AccountChallenge"("tokenHash");

-- CreateIndex
CREATE INDEX "AccountChallenge_expiresAt_idx" ON "AccountChallenge"("expiresAt");

-- CreateIndex
CREATE INDEX "RefreshRotation_sessionId_idx" ON "RefreshRotation"("sessionId");

-- CreateIndex
CREATE INDEX "RefreshSession_deviceId_userId_idx" ON "RefreshSession"("deviceId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "UserDevice_id_userId_key" ON "UserDevice"("id", "userId");

-- AddForeignKey
ALTER TABLE "AccountChallenge" ADD CONSTRAINT "AccountChallenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefreshSession" ADD CONSTRAINT "RefreshSession_deviceId_userId_fkey" FOREIGN KEY ("deviceId", "userId") REFERENCES "UserDevice"("id", "userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefreshRotation" ADD CONSTRAINT "RefreshRotation_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "RefreshSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Older sessions have no associated device and cannot be safely continued.
UPDATE "RefreshSession" SET "revokedAt" = CURRENT_TIMESTAMP WHERE "revokedAt" IS NULL;

ALTER TABLE "RefreshSession" ADD CONSTRAINT "RefreshSession_active_device_check"
  CHECK ("revokedAt" IS NOT NULL OR "deviceId" IS NOT NULL);
ALTER TABLE "User" ADD CONSTRAINT "User_verified_password_check"
  CHECK ("emailVerifiedAt" IS NULL OR "passwordHash" IS NOT NULL);

INSERT INTO "Role" ("id", "code")
VALUES (gen_random_uuid(), 'STUDENT'), (gen_random_uuid(), 'INSTRUCTOR'), (gen_random_uuid(), 'ADMIN')
ON CONFLICT ("code") DO NOTHING;

CREATE TEMP TABLE identity_permissions ("role" TEXT, "permission" TEXT) ON COMMIT DROP;
INSERT INTO identity_permissions VALUES
  ('STUDENT', 'courses:browse'),
  ('STUDENT', 'courses:enroll'),
  ('STUDENT', 'lessons:access-enrolled'),
  ('STUDENT', 'quizzes:take'),
  ('STUDENT', 'assignments:submit'),
  ('STUDENT', 'progress:read-own'),
  ('INSTRUCTOR', 'courses:browse'),
  ('INSTRUCTOR', 'courses:manage-own'),
  ('INSTRUCTOR', 'lessons:manage-own'),
  ('INSTRUCTOR', 'quizzes:manage-own'),
  ('INSTRUCTOR', 'assignments:review-own'),
  ('INSTRUCTOR', 'analytics:read-own-course'),
  ('ADMIN', 'courses:browse'),
  ('ADMIN', 'users:manage'),
  ('ADMIN', 'courses:review'),
  ('ADMIN', 'categories:manage'),
  ('ADMIN', 'content:moderate'),
  ('ADMIN', 'analytics:read-platform');

INSERT INTO "Permission" ("id", "code")
SELECT gen_random_uuid(), "permission" FROM (SELECT DISTINCT "permission" FROM identity_permissions) AS codes
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id"
FROM identity_permissions AS mapping
JOIN "Role" AS r ON r."code" = mapping."role"
JOIN "Permission" AS p ON p."code" = mapping."permission"
ON CONFLICT DO NOTHING;

COMMIT;
