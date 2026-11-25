CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
-- AddForeignKey
ALTER TABLE "runs" ADD COLUMN "approved_by" UUID,
ADD COLUMN "approved_at" TIMESTAMPTZ(3);

ALTER TABLE "runs" ADD CONSTRAINT "runs_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
