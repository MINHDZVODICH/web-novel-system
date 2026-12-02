-- Additive schema for community, lists, notifications, support, history soft-delete/restore, and policy revision metadata.
-- Preserves all existing tables, rows, and constraints.

ALTER TABLE "policy_documents" ADD COLUMN "updated_by" UUID;
ALTER TABLE "policy_revisions" ADD COLUMN "change_summary" VARCHAR(500);
ALTER TABLE "policy_revisions" ADD COLUMN "editor_id" UUID;

ALTER TABLE "reading_history" ADD COLUMN "deleted_at" TIMESTAMPTZ(3);
ALTER TABLE "reading_history" ADD COLUMN "batch_id" UUID;
CREATE INDEX "reading_history_user_id_batch_id_idx" ON "reading_history"("user_id", "batch_id");

CREATE TABLE "lists" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "slug" VARCHAR(160) NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "description" VARCHAR(2500) NOT NULL DEFAULT '',
    "is_public" BOOLEAN NOT NULL DEFAULT true,
    "save_count" INTEGER NOT NULL DEFAULT 0 CHECK ("save_count" >= 0),
    "version" INTEGER NOT NULL DEFAULT 1 CHECK ("version" > 0),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),
    CONSTRAINT "lists_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "lists_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "lists_slug_key" ON "lists"("slug");
CREATE INDEX "lists_owner_id_deleted_at_idx" ON "lists"("owner_id", "deleted_at");
CREATE INDEX "lists_is_public_deleted_at_updated_at_idx" ON "lists"("is_public", "deleted_at", "updated_at");

CREATE TABLE "list_items" (
    "list_id" UUID NOT NULL,
    "work_id" UUID NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0 CHECK ("position" >= 0),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "list_items_pkey" PRIMARY KEY ("list_id", "work_id"),
    CONSTRAINT "list_items_list_id_fkey" FOREIGN KEY ("list_id") REFERENCES "lists"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "list_items_work_id_fkey" FOREIGN KEY ("work_id") REFERENCES "works"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "list_items_list_id_position_idx" ON "list_items"("list_id", "position");

CREATE TABLE "saved_lists" (
    "user_id" UUID NOT NULL,
    "list_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "saved_lists_pkey" PRIMARY KEY ("user_id", "list_id"),
    CONSTRAINT "saved_lists_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "saved_lists_list_id_fkey" FOREIGN KEY ("list_id") REFERENCES "lists"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "saved_lists_list_id_idx" ON "saved_lists"("list_id");

CREATE TABLE "posts" (
    "id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "kind" VARCHAR(16) NOT NULL DEFAULT 'post' CHECK ("kind" IN ('post', 'comment', 'review')),
    "target_type" VARCHAR(16) NOT NULL CHECK ("target_type" IN ('board', 'work', 'chapter', 'list', 'user')),
    "target_id" VARCHAR(160) NOT NULL,
    "scope" VARCHAR(200) NOT NULL,
    "title" VARCHAR(200) NOT NULL DEFAULT '',
    "body" VARCHAR(10000) NOT NULL,
    "rating" INTEGER CHECK ("rating" IS NULL OR ("rating" BETWEEN 1 AND 10)),
    "parent_id" UUID,
    "attachment_id" UUID,
    "score" INTEGER NOT NULL DEFAULT 0,
    "upvotes_count" INTEGER NOT NULL DEFAULT 0 CHECK ("upvotes_count" >= 0),
    "downvotes_count" INTEGER NOT NULL DEFAULT 0 CHECK ("downvotes_count" >= 0),
    "status" VARCHAR(16) NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),
    CONSTRAINT "posts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "posts_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "posts_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "posts_target_type_target_id_deleted_at_created_at_idx" ON "posts"("target_type", "target_id", "deleted_at", "created_at");
CREATE INDEX "posts_scope_deleted_at_created_at_idx" ON "posts"("scope", "deleted_at", "created_at");
CREATE INDEX "posts_author_id_deleted_at_idx" ON "posts"("author_id", "deleted_at");
CREATE INDEX "posts_parent_id_idx" ON "posts"("parent_id");

CREATE TABLE "post_votes" (
    "user_id" UUID NOT NULL,
    "post_id" UUID NOT NULL,
    "value" INTEGER NOT NULL CHECK ("value" IN (-1, 1)),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "post_votes_pkey" PRIMARY KEY ("user_id", "post_id"),
    CONSTRAINT "post_votes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "post_votes_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "saved_posts" (
    "user_id" UUID NOT NULL,
    "post_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "saved_posts_pkey" PRIMARY KEY ("user_id", "post_id"),
    CONSTRAINT "saved_posts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "saved_posts_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "saved_posts_post_id_idx" ON "saved_posts"("post_id");

CREATE TABLE "content_reports" (
    "id" UUID NOT NULL,
    "reporter_id" UUID NOT NULL,
    "target_type" VARCHAR(16) NOT NULL CHECK ("target_type" IN ('post', 'list', 'user', 'work', 'comment')),
    "target_id" UUID NOT NULL,
    "reason" VARCHAR(1000) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'new' CHECK ("status" IN ('new', 'in_progress', 'dismissed', 'resolved')),
    "admin_notes" VARCHAR(4000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "content_reports_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "content_reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "content_reports_reporter_id_target_type_target_id_idx" ON "content_reports"("reporter_id", "target_type", "target_id");
CREATE INDEX "content_reports_status_created_at_idx" ON "content_reports"("status", "created_at");

CREATE TABLE "feedback_reviews" (
    "post_id" UUID NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'new' CHECK ("status" IN ('new', 'in_progress', 'dismissed', 'resolved')),
    "note" VARCHAR(4000) NOT NULL DEFAULT '',
    "version" INTEGER NOT NULL DEFAULT 1 CHECK ("version" > 0),
    "updated_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "feedback_reviews_pkey" PRIMARY KEY ("post_id"),
    CONSTRAINT "feedback_reviews_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "feedback_reviews_status_updated_at_idx" ON "feedback_reviews"("status", "updated_at");

CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "type" VARCHAR(50) NOT NULL,
    "text" VARCHAR(500) NOT NULL,
    "href" VARCHAR(500) NOT NULL,
    "read_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "notifications_user_id_read_at_created_at_idx" ON "notifications"("user_id", "read_at", "created_at");

CREATE TABLE "contact_messages" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "name" VARCHAR(100) NOT NULL DEFAULT '',
    "email" VARCHAR(254) NOT NULL DEFAULT '',
    "subject" VARCHAR(200) NOT NULL DEFAULT '',
    "message" VARCHAR(5000) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'new' CHECK ("status" IN ('new', 'in_progress', 'dismissed', 'resolved')),
    "note" VARCHAR(4000) NOT NULL DEFAULT '',
    "version" INTEGER NOT NULL DEFAULT 1 CHECK ("version" > 0),
    "responded_by_admin_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "contact_messages_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "contact_messages_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "contact_messages_status_created_at_idx" ON "contact_messages"("status", "created_at");
CREATE INDEX "contact_messages_email_created_at_idx" ON "contact_messages"("email", "created_at");
