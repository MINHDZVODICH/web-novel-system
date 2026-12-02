




-- CreateTable
CREATE TABLE "chapters" (
    "id" UUID NOT NULL,
    "work_id" UUID NOT NULL,
    "number" BIGINT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "draft_revision_id" UUID NOT NULL,
    "published_revision_id" UUID,
    "scheduled_revision_id" UUID,
    "published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "chapters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chapter_revisions" (
    "id" UUID NOT NULL,
    "chapter_id" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "title" VARCHAR(100) NOT NULL,
    "title_key" VARCHAR(100) NOT NULL,
    "content" JSONB NOT NULL,
    "source_mode" VARCHAR(12) NOT NULL,
    "policy_version" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chapter_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chapter_page_slots" (
    "revision_id" UUID NOT NULL,
    "client_page_id" UUID NOT NULL,
    "asset_id" UUID,
    "file_name" VARCHAR(255) NOT NULL,
    "ordinal" INTEGER NOT NULL,

    CONSTRAINT "chapter_page_slots_pkey" PRIMARY KEY ("revision_id","client_page_id")
);

-- CreateTable
CREATE TABLE "chapter_title_claims" (
    "work_id" UUID NOT NULL,
    "title_key" VARCHAR(100) NOT NULL,
    "chapter_id" UUID NOT NULL,

    CONSTRAINT "chapter_title_claims_pkey" PRIMARY KEY ("work_id","title_key")
);

-- CreateTable
CREATE TABLE "chapter_command_receipts" (
    "actor_id" UUID NOT NULL,
    "operation" VARCHAR(80) NOT NULL,
    "key" UUID NOT NULL,
    "payload_hash" VARCHAR(64) NOT NULL,
    "work_id" UUID NOT NULL,
    "result" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "retry_until" TIMESTAMPTZ(3) NOT NULL,
    "retain_until" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "chapter_command_receipts_pkey" PRIMARY KEY ("actor_id","operation","key")
);

-- CreateTable
CREATE TABLE "chapter_media_policies" (
    "version" INTEGER NOT NULL,
    "rules" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chapter_media_policies_pkey" PRIMARY KEY ("version")
);

-- CreateTable
CREATE TABLE "chapter_media_policy_current" (
    "name" VARCHAR(24) NOT NULL,
    "version" INTEGER NOT NULL,

    CONSTRAINT "chapter_media_policy_current_pkey" PRIMARY KEY ("name")
);

-- CreateTable
CREATE TABLE "chapter_imports" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "work_id" UUID NOT NULL,
    "chapter_id" UUID,
    "kind" VARCHAR(16) NOT NULL,
    "policy_version" INTEGER NOT NULL,
    "source_key" VARCHAR(512) NOT NULL,
    "source_version_id" VARCHAR(1024),
    "state" VARCHAR(24) NOT NULL DEFAULT 'awaiting_upload',
    "progress" INTEGER NOT NULL DEFAULT 0,
    "errors" JSONB NOT NULL DEFAULT '[]',
    "manifest" JSONB,
    "committed_result" JSONB,
    "committed_hash" VARCHAR(64),
    "lease_until" TIMESTAMPTZ(3),
    "holder" VARCHAR(80),
    "fence" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "chapter_imports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chapter_schedules" (
    "id" UUID NOT NULL,
    "chapter_id" UUID NOT NULL,
    "revision_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "publish_at" TIMESTAMPTZ(3) NOT NULL,
    "state" VARCHAR(16) NOT NULL DEFAULT 'queued',
    "lease_until" TIMESTAMPTZ(3),
    "holder" VARCHAR(80),
    "fence" INTEGER NOT NULL DEFAULT 0,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ(3) NOT NULL,
    "last_error" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chapter_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chapter_asset_references" (
    "revision_id" UUID NOT NULL,
    "asset_id" UUID NOT NULL,

    CONSTRAINT "chapter_asset_references_pkey" PRIMARY KEY ("revision_id","asset_id")
);

-- CreateTable
CREATE TABLE "import_asset_references" (
    "import_id" UUID NOT NULL,
    "asset_id" UUID NOT NULL,

    CONSTRAINT "import_asset_references_pkey" PRIMARY KEY ("import_id","asset_id")
);

-- CreateIndex
ALTER TABLE chapters ADD CONSTRAINT chapters_work_id_number_key UNIQUE (work_id,number) DEFERRABLE INITIALLY DEFERRED;

-- CreateIndex
CREATE UNIQUE INDEX "chapter_revisions_chapter_id_sequence_key" ON "chapter_revisions"("chapter_id", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "chapter_revisions_chapter_id_id_key" ON "chapter_revisions"("chapter_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "chapter_page_slots_revision_id_ordinal_key" ON "chapter_page_slots"("revision_id", "ordinal");

-- CreateIndex
CREATE INDEX "chapter_title_claims_chapter_id_idx" ON "chapter_title_claims"("chapter_id");

-- CreateIndex
CREATE INDEX "chapter_command_receipts_retain_until_idx" ON "chapter_command_receipts"("retain_until");

-- CreateIndex
CREATE UNIQUE INDEX "chapter_imports_source_key_key" ON "chapter_imports"("source_key");

-- CreateIndex
CREATE INDEX "chapter_imports_state_lease_until_idx" ON "chapter_imports"("state", "lease_until");

-- CreateIndex
CREATE INDEX "chapter_schedules_state_next_attempt_at_idx" ON "chapter_schedules"("state", "next_attempt_at");

-- CreateIndex
CREATE INDEX "chapter_asset_references_asset_id_idx" ON "chapter_asset_references"("asset_id");

-- CreateIndex
CREATE INDEX "import_asset_references_asset_id_idx" ON "import_asset_references"("asset_id");



ALTER TABLE chapters ADD CONSTRAINT chapter_work_fk FOREIGN KEY(work_id) REFERENCES works(id), ADD CONSTRAINT chapter_number_safe CHECK(number BETWEEN 1 AND 9007199254740991), ADD CONSTRAINT chapter_version_positive CHECK(version>0);
ALTER TABLE chapter_revisions ADD CONSTRAINT revision_chapter_fk FOREIGN KEY(chapter_id) REFERENCES chapters(id) DEFERRABLE INITIALLY DEFERRED, ADD CONSTRAINT revision_policy_fk FOREIGN KEY(policy_version) REFERENCES chapter_media_policies(version), ADD CONSTRAINT revision_content_kind CHECK((content->>'kind'='text' AND source_mode IN ('text','zip') AND jsonb_typeof(content->'body')='string') OR (content->>'kind'='pages' AND source_mode IN ('images','zip') AND jsonb_typeof(content->'pages')='array')), ADD CONSTRAINT revision_sequence_positive CHECK(sequence>0);
ALTER TABLE chapters ADD CONSTRAINT draft_same_chapter_fk FOREIGN KEY(id,draft_revision_id) REFERENCES chapter_revisions(chapter_id,id) DEFERRABLE INITIALLY DEFERRED, ADD CONSTRAINT published_same_chapter_fk FOREIGN KEY(id,published_revision_id) REFERENCES chapter_revisions(chapter_id,id) DEFERRABLE INITIALLY DEFERRED, ADD CONSTRAINT scheduled_same_chapter_fk FOREIGN KEY(id,scheduled_revision_id) REFERENCES chapter_revisions(chapter_id,id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE chapters ADD CONSTRAINT chapter_id_work_key UNIQUE(id,work_id);
ALTER TABLE chapter_title_claims ADD CONSTRAINT claim_chapter_work_fk FOREIGN KEY(chapter_id,work_id) REFERENCES chapters(id,work_id), ADD CONSTRAINT claim_title_nonempty CHECK(length(title_key)>0);
ALTER TABLE chapter_page_slots ADD CONSTRAINT slot_revision_fk FOREIGN KEY(revision_id) REFERENCES chapter_revisions(id) ON DELETE CASCADE, ADD CONSTRAINT slot_asset_fk FOREIGN KEY(asset_id) REFERENCES media_assets(id), ADD CONSTRAINT slot_ordinal CHECK(ordinal BETWEEN 1 AND 150);
ALTER TABLE chapter_asset_references ADD CONSTRAINT ref_revision_fk FOREIGN KEY(revision_id) REFERENCES chapter_revisions(id) ON DELETE CASCADE, ADD CONSTRAINT ref_asset_fk FOREIGN KEY(asset_id) REFERENCES media_assets(id);
ALTER TABLE chapter_imports ADD CONSTRAINT import_work_fk FOREIGN KEY(work_id) REFERENCES works(id), ADD CONSTRAINT import_owner_fk FOREIGN KEY(owner_id) REFERENCES users(id), ADD CONSTRAINT import_chapter_fk FOREIGN KEY(chapter_id,work_id) REFERENCES chapters(id,work_id), ADD CONSTRAINT import_policy_fk FOREIGN KEY(policy_version) REFERENCES chapter_media_policies(version), ADD CONSTRAINT import_kind CHECK(kind IN ('novel_zip','comic_zip')), ADD CONSTRAINT import_state CHECK(state IN ('awaiting_upload','processing','ready','rejected','committed'));
ALTER TABLE import_asset_references ADD CONSTRAINT import_ref_fk FOREIGN KEY(import_id) REFERENCES chapter_imports(id) ON DELETE CASCADE, ADD CONSTRAINT import_asset_fk FOREIGN KEY(asset_id) REFERENCES media_assets(id);
ALTER TABLE chapter_schedules ADD CONSTRAINT schedule_revision_fk FOREIGN KEY(chapter_id,revision_id) REFERENCES chapter_revisions(chapter_id,id), ADD CONSTRAINT schedule_actor_fk FOREIGN KEY(actor_id) REFERENCES users(id), ADD CONSTRAINT schedule_state CHECK(state IN ('queued','blocked','retry','done','cancelled'));
CREATE UNIQUE INDEX one_active_chapter_schedule ON chapter_schedules(chapter_id) WHERE state IN ('queued','blocked','retry');
ALTER TABLE chapter_command_receipts ADD CONSTRAINT receipt_actor_fk FOREIGN KEY(actor_id) REFERENCES users(id), ADD CONSTRAINT receipt_work_fk FOREIGN KEY(work_id) REFERENCES works(id);
ALTER TABLE chapter_media_policy_current ADD CONSTRAINT current_policy_fk FOREIGN KEY(version) REFERENCES chapter_media_policies(version);
CREATE FUNCTION uc34_deny_revision_mutation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Immutable chapter revision or policy'; END $$;
CREATE TRIGGER chapter_revision_immutable BEFORE UPDATE ON chapter_revisions FOR EACH ROW EXECUTE FUNCTION uc34_deny_revision_mutation();
CREATE TRIGGER chapter_policy_immutable BEFORE UPDATE OR DELETE ON chapter_media_policies FOR EACH ROW EXECUTE FUNCTION uc34_deny_revision_mutation();
INSERT INTO chapter_media_policies(version,rules) VALUES(1,'{"maxPages":150,"maxImageBytes":5242880,"maxChapterBytes":209715200,"maxPixels":40000000,"mimeTypes":["image/jpeg","image/png","image/webp"]}');
INSERT INTO chapter_media_policy_current(name,version) VALUES('chapter_pages',1);
