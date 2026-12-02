-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "username" VARCHAR(22) NOT NULL,
    "username_key" VARCHAR(22) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "email_key" VARCHAR(254) NOT NULL,
    "display_name" VARCHAR(100) NOT NULL,
    "pen_name" VARCHAR(100),
    "bio" TEXT NOT NULL DEFAULT '',
    "role" VARCHAR(12) NOT NULL DEFAULT 'reader',
    "status" VARCHAR(12) NOT NULL DEFAULT 'active',
    "cognito_subject" VARCHAR(128),
    "identity_state" VARCHAR(20) NOT NULL DEFAULT 'provisioning',
    "credential_state" VARCHAR(20) NOT NULL DEFAULT 'ready',
    "credential_generation" INTEGER NOT NULL DEFAULT 0,
    "email_verified" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_families" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "credential_generation" INTEGER NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_families_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL,
    "family_id" UUID NOT NULL,
    "hash" VARCHAR(64) NOT NULL,
    "consumed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "credential_operations" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "phase" VARCHAR(24) NOT NULL DEFAULT 'reserved',
    "state" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "credential_operations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "author_access" (
    "user_id" UUID NOT NULL,
    "state" VARCHAR(12) NOT NULL DEFAULT 'granted',
    "granted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "author_access_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "author_restrictions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "scope" VARCHAR(24) NOT NULL DEFAULT 'author_write',
    "kind" VARCHAR(12) NOT NULL,
    "ends_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),
    "reason" VARCHAR(1000) NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "author_restrictions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "policy_documents" (
    "slug" VARCHAR(24) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "blocks" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "policy_documents_pkey" PRIMARY KEY ("slug")
);

-- CreateTable
CREATE TABLE "policy_revisions" (
    "slug" VARCHAR(24) NOT NULL,
    "version" INTEGER NOT NULL,
    "blocks" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "policy_revisions_pkey" PRIMARY KEY ("slug","version")
);

-- CreateTable
CREATE TABLE "author_acceptances" (
    "user_id" UUID NOT NULL,
    "policy_slug" VARCHAR(24) NOT NULL DEFAULT 'author-terms',
    "terms_version" INTEGER NOT NULL,
    "accepted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "author_acceptances_pkey" PRIMARY KEY ("user_id","policy_slug","terms_version")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "actor_id" UUID,
    "action" VARCHAR(100) NOT NULL,
    "resource_type" VARCHAR(50) NOT NULL,
    "resource_id" VARCHAR(160) NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key_key" ON "users"("username_key");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key_key" ON "users"("email_key");

-- CreateIndex
CREATE UNIQUE INDEX "users_cognito_subject_key" ON "users"("cognito_subject");

-- CreateIndex
CREATE INDEX "refresh_families_user_id_idx" ON "refresh_families"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_hash_key" ON "refresh_tokens"("hash");

-- CreateIndex
CREATE INDEX "refresh_tokens_family_id_idx" ON "refresh_tokens"("family_id");

-- CreateIndex
CREATE INDEX "credential_operations_user_id_idx" ON "credential_operations"("user_id");

-- CreateIndex
CREATE INDEX "author_restrictions_user_id_scope_idx" ON "author_restrictions"("user_id", "scope");

-- CreateIndex
CREATE INDEX "audit_logs_actor_id_created_at_idx" ON "audit_logs"("actor_id", "created_at");

-- AddForeignKey
ALTER TABLE "refresh_families" ADD CONSTRAINT "refresh_families_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "refresh_families"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credential_operations" ADD CONSTRAINT "credential_operations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "author_access" ADD CONSTRAINT "author_access_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "author_restrictions" ADD CONSTRAINT "author_restrictions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "policy_revisions" ADD CONSTRAINT "policy_revisions_slug_fkey" FOREIGN KEY ("slug") REFERENCES "policy_documents"("slug") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "author_acceptances" ADD CONSTRAINT "author_acceptances_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "author_acceptances" ADD CONSTRAINT "author_acceptances_policy_slug_terms_version_fkey" FOREIGN KEY ("policy_slug", "terms_version") REFERENCES "policy_revisions"("slug", "version") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE users ADD CONSTRAINT users_role_check CHECK(role IN ('reader','author','admin'));
ALTER TABLE users ADD CONSTRAINT users_status_check CHECK(status IN ('active','locked'));
ALTER TABLE author_access ADD CONSTRAINT author_access_state_check CHECK(state IN ('granted','revoked'));
ALTER TABLE refresh_families ADD CONSTRAINT family_deadline_check CHECK(expires_at > created_at);
ALTER TABLE author_restrictions ADD CONSTRAINT author_restriction_kind_check CHECK((kind='temporary' AND ends_at IS NOT NULL) OR (kind='permanent' AND ends_at IS NULL));
ALTER TABLE policy_documents ADD CONSTRAINT policy_version_check CHECK(version>0);
CREATE UNIQUE INDEX one_inflight_credential_operation ON credential_operations(user_id) WHERE state IN ('pending','ambiguous');
