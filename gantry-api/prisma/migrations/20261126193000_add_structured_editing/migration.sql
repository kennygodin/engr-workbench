-- P17: first-class story/criterion rows and auditable in-place plan/diff edits.
-- Existing module arrays are backfilled into rows, then kept as a prompt mirror.
CREATE TABLE "stories" (
    "id" UUID NOT NULL,
    "module_id" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "position" INTEGER NOT NULL DEFAULT 0,
    "actor" TEXT NOT NULL DEFAULT 'user',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stories_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "criteria" (
    "id" UUID NOT NULL,
    "module_id" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "position" INTEGER NOT NULL DEFAULT 0,
    "actor" TEXT NOT NULL DEFAULT 'user',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "criteria_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "stories_module_id_position_idx" ON "stories"("module_id", "position");
CREATE INDEX "criteria_module_id_position_idx" ON "criteria"("module_id", "position");

ALTER TABLE "stories" ADD CONSTRAINT "stories_module_id_fkey" FOREIGN KEY ("module_id") REFERENCES "modules"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "criteria" ADD CONSTRAINT "criteria_module_id_fkey" FOREIGN KEY ("module_id") REFERENCES "modules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "stories" ("id", "module_id", "text", "source", "position", "actor")
SELECT gen_random_uuid(), m."id", s."text", 'index', s."ord" - 1, 'user'
FROM "modules" m, unnest(m."user_stories") WITH ORDINALITY AS s("text", "ord");

INSERT INTO "criteria" ("id", "module_id", "text", "source", "position", "actor")
SELECT gen_random_uuid(), m."id", c."text", 'index', c."ord" - 1, 'user'
FROM "modules" m, unnest(m."acceptance_criteria") WITH ORDINALITY AS c("text", "ord");

ALTER TABLE "runs" ADD COLUMN "plan_edited_by" TEXT;
ALTER TABLE "runs" ADD COLUMN "plan_edited_at" TIMESTAMPTZ(3);
ALTER TABLE "runs" ADD COLUMN "diff_edited_by" TEXT;
ALTER TABLE "runs" ADD COLUMN "diff_edited_at" TIMESTAMPTZ(3);
