-- P6: runs can rebuild one module or feature instead of the whole catalog.
ALTER TYPE "run_kind" ADD VALUE IF NOT EXISTS 'rebuild';
ALTER TABLE "runs" ADD COLUMN "scope" JSONB;
