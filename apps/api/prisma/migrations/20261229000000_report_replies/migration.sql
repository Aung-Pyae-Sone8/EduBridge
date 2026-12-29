-- Keep previous resolutions private. A reply includes course and lesson titles.
ALTER TABLE "ContentReport" ADD COLUMN "reporterNotified" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Notification" ALTER COLUMN "message" TYPE VARCHAR(1000);
