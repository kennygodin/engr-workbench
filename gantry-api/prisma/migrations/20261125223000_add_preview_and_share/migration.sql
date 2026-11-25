-- P4: preview environments + export/share.
ALTER TABLE "repos" ADD COLUMN "preview_command" TEXT,
ADD COLUMN "preview_port" INTEGER;

ALTER TABLE "runs" ADD COLUMN "preview_url" TEXT,
ADD COLUMN "preview_status" TEXT,
ADD COLUMN "preview_pid" INTEGER,
ADD COLUMN "preview_port" INTEGER,
ADD COLUMN "preview_output" TEXT;

CREATE TABLE "share_links" (
    "id" UUID NOT NULL,
    "repo_id" UUID NOT NULL,
    "token" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "share_links_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "share_links_token_key" ON "share_links"("token");

ALTER TABLE "share_links" ADD CONSTRAINT "share_links_repo_id_fkey"
FOREIGN KEY ("repo_id") REFERENCES "repos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
