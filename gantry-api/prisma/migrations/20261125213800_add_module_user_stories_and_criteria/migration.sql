-- CreateTable
-- User stories and acceptance criteria live on modules; history is kept on module_versions.
ALTER TABLE "modules" ADD COLUMN "user_stories" TEXT[],
ADD COLUMN "acceptance_criteria" TEXT[];
