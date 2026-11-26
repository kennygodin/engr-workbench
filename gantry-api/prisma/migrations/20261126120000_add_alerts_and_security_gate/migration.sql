-- P11: user-defined alert rules/history and dismissal of security findings.

CREATE TABLE "alert_rules" (
  "id" UUID NOT NULL,
  "repo_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "trigger" TEXT NOT NULL,
  "severity" TEXT NOT NULL DEFAULT 'any',
  "channels" TEXT[] DEFAULT ARRAY['in_app']::TEXT[],
  "cooldown_minutes" INTEGER NOT NULL DEFAULT 30,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  CONSTRAINT "alert_rules_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "alerts" (
  "id" UUID NOT NULL,
  "repo_id" UUID NOT NULL,
  "rule_id" UUID,
  "trigger" TEXT NOT NULL,
  "severity" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "entity_type" TEXT NOT NULL,
  "entity_id" TEXT NOT NULL,
  "dedupe_key" TEXT NOT NULL,
  "channels" TEXT[],
  "status" TEXT NOT NULL DEFAULT 'open',
  "data" JSONB,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  "resolved_at" TIMESTAMPTZ(3),

  CONSTRAINT "alerts_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "security_findings"
  ADD COLUMN "ignored" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "ignored_at" TIMESTAMPTZ(3);

CREATE INDEX "alert_rules_repo_id_enabled_idx" ON "alert_rules"("repo_id", "enabled");
CREATE INDEX "alerts_repo_id_created_at_idx" ON "alerts"("repo_id", "created_at");
CREATE INDEX "alerts_dedupe_key_created_at_idx" ON "alerts"("dedupe_key", "created_at");

ALTER TABLE "alert_rules"
  ADD CONSTRAINT "alert_rules_repo_id_fkey"
  FOREIGN KEY ("repo_id") REFERENCES "repos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "alerts"
  ADD CONSTRAINT "alerts_repo_id_fkey"
  FOREIGN KEY ("repo_id") REFERENCES "repos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "alerts"
  ADD CONSTRAINT "alerts_rule_id_fkey"
  FOREIGN KEY ("rule_id") REFERENCES "alert_rules"("id") ON DELETE SET NULL ON UPDATE CASCADE;
