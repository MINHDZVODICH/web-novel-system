ALTER TABLE "works"
  ADD COLUMN "language" VARCHAR(32) NOT NULL DEFAULT 'English';

ALTER TABLE "works"
  ADD CONSTRAINT "work_language_check"
  CHECK ("language" IN ('Vietnamese', 'English', 'Chinese (Simplified)', 'Japanese', 'Korean'));

CREATE INDEX "works_language_idx" ON "works"("language");
