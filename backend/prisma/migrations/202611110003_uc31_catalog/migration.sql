-- CreateTable
CREATE TABLE "works" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "cover_id" UUID NOT NULL,
    "slug" VARCHAR(180) NOT NULL,
    "title" VARCHAR(100) NOT NULL,
    "title_key" VARCHAR(100) NOT NULL,
    "synopsis" VARCHAR(500) NOT NULL,
    "medium" VARCHAR(12) NOT NULL DEFAULT 'novel',
    "type" VARCHAR(32) NOT NULL DEFAULT 'Novel',
    "status" VARCHAR(12) NOT NULL DEFAULT 'draft',
    "visibility" VARCHAR(12) NOT NULL DEFAULT 'private',
    "creation_complete" BOOLEAN NOT NULL DEFAULT true,
    "locked" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "chapter_count" INTEGER NOT NULL DEFAULT 0,
    "published_chapter_count" INTEGER NOT NULL DEFAULT 0,
    "release_year" INTEGER,
    "first_published_at" TIMESTAMPTZ(3),
    "declared_content_rating" VARCHAR(12) NOT NULL,
    "effective_content_rating" VARCHAR(12) NOT NULL,
    "admin_content_rating_floor" VARCHAR(12),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "works_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "taxonomies" (
    "id" UUID NOT NULL,
    "kind" VARCHAR(12) NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "minimum_content_rating" VARCHAR(12) NOT NULL DEFAULT 'safe',
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "taxonomies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_taxonomies" (
    "work_id" UUID NOT NULL,
    "taxonomy_id" UUID NOT NULL,

    CONSTRAINT "work_taxonomies_pkey" PRIMARY KEY ("work_id","taxonomy_id")
);

-- CreateTable
CREATE TABLE "create_receipts" (
    "actor_id" UUID NOT NULL,
    "operation" VARCHAR(24) NOT NULL,
    "key" UUID NOT NULL,
    "payload_hash" VARCHAR(64) NOT NULL,
    "work_id" UUID NOT NULL,
    "warnings" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "retry_until" TIMESTAMPTZ(3) NOT NULL,
    "retain_until" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "create_receipts_pkey" PRIMARY KEY ("actor_id","operation","key")
);

-- CreateIndex
CREATE UNIQUE INDEX "works_slug_key" ON "works"("slug");

-- CreateIndex
CREATE INDEX "works_owner_id_status_deleted_at_idx" ON "works"("owner_id", "status", "deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "taxonomies_kind_slug_key" ON "taxonomies"("kind", "slug");

-- CreateIndex
CREATE INDEX "create_receipts_retain_until_idx" ON "create_receipts"("retain_until");

-- AddForeignKey
ALTER TABLE "works" ADD CONSTRAINT "works_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "works" ADD CONSTRAINT "works_cover_id_fkey" FOREIGN KEY ("cover_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_taxonomies" ADD CONSTRAINT "work_taxonomies_work_id_fkey" FOREIGN KEY ("work_id") REFERENCES "works"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_taxonomies" ADD CONSTRAINT "work_taxonomies_taxonomy_id_fkey" FOREIGN KEY ("taxonomy_id") REFERENCES "taxonomies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "create_receipts" ADD CONSTRAINT "create_receipts_work_id_fkey" FOREIGN KEY ("work_id") REFERENCES "works"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
