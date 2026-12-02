-- CreateTable
CREATE TABLE "media_assets" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "purpose" VARCHAR(24) NOT NULL DEFAULT 'cover',
    "source_key" VARCHAR(512) NOT NULL,
    "declared_mime" VARCHAR(32) NOT NULL,
    "declared_size" INTEGER NOT NULL,
    "state" VARCHAR(24) NOT NULL DEFAULT 'pending',
    "source_version_id" VARCHAR(1024),
    "verified_object_key" VARCHAR(512),
    "checksum" VARCHAR(64),
    "width" INTEGER,
    "height" INTEGER,
    "mime" VARCHAR(32),
    "size_bytes" INTEGER,
    "error_code" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ready_at" TIMESTAMPTZ(3),
    "reconciled_at" TIMESTAMPTZ(3),
    "delete_lease_until" TIMESTAMPTZ(3),

    CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media_references" (
    "work_id" UUID NOT NULL,
    "asset_id" UUID NOT NULL,

    CONSTRAINT "media_references_pkey" PRIMARY KEY ("work_id","asset_id")
);

-- CreateTable
CREATE TABLE "media_receipts" (
    "event_id" VARCHAR(160) NOT NULL,
    "asset_id" UUID NOT NULL,
    "payload_hash" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "media_receipts_pkey" PRIMARY KEY ("event_id")
);

-- CreateTable
CREATE TABLE "job_leases" (
    "name" VARCHAR(80) NOT NULL,
    "holder" VARCHAR(80) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "job_leases_pkey" PRIMARY KEY ("name")
);

-- CreateIndex
CREATE UNIQUE INDEX "media_assets_source_key_key" ON "media_assets"("source_key");

-- CreateIndex
CREATE UNIQUE INDEX "media_assets_verified_object_key_key" ON "media_assets"("verified_object_key");

-- CreateIndex
CREATE INDEX "media_assets_owner_id_state_idx" ON "media_assets"("owner_id", "state");

-- CreateIndex
CREATE INDEX "media_references_asset_id_idx" ON "media_references"("asset_id");

-- AddForeignKey
ALTER TABLE "media_references" ADD CONSTRAINT "media_references_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
