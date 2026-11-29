-- AlterTable
ALTER TABLE "repos" ADD COLUMN "working_branch" TEXT NOT NULL DEFAULT 'main';
UPDATE "repos" SET "working_branch" = "default_branch";

-- AlterTable
ALTER TABLE "runs" ADD COLUMN "base_branch" TEXT;
