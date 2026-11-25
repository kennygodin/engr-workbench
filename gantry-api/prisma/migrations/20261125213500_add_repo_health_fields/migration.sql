ALTER TABLE "repos" ADD COLUMN "health_check_url" TEXT,
ADD COLUMN "health_check_command" TEXT,
ADD COLUMN "last_health_at" TIMESTAMPTZ(3),
ADD COLUMN "last_health_status" TEXT,
ADD COLUMN "last_health_output" TEXT;
