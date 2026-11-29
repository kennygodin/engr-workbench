-- AlterTable
ALTER TABLE "repos" ADD COLUMN "source_path" TEXT;
ALTER TABLE "repos" ADD COLUMN "local_only" BOOLEAN NOT NULL DEFAULT false;
