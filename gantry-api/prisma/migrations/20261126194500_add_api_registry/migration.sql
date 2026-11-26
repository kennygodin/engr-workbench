-- P18: third-party API registry. Endpoints keep their own classification and
-- provider link, while the provider rows carry auth, owner and docs metadata.
CREATE TABLE "api_providers" (
    "id" UUID NOT NULL,
    "repo_id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "auth" TEXT NOT NULL DEFAULT 'none',
    "owner" TEXT,
    "docs_url" TEXT,
    "description" TEXT,
    "actor" TEXT NOT NULL DEFAULT 'user',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "api_providers_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "endpoints"
    ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'internal',
    ADD COLUMN "notes" TEXT,
    ADD COLUMN "provider_id" UUID;

CREATE UNIQUE INDEX "api_providers_repo_id_slug_key" ON "api_providers"("repo_id", "slug");
CREATE INDEX "api_providers_repo_id_idx" ON "api_providers"("repo_id");
CREATE INDEX "endpoints_provider_id_idx" ON "endpoints"("provider_id");

ALTER TABLE "api_providers" ADD CONSTRAINT "api_providers_repo_id_fkey" FOREIGN KEY ("repo_id") REFERENCES "repos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "endpoints" ADD CONSTRAINT "endpoints_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "api_providers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
