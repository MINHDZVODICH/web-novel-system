CREATE INDEX works_public_discovery ON works(medium,effective_content_rating,status,lower(title),id) WHERE deleted_at IS NULL AND NOT locked AND visibility='public' AND published_chapter_count>0;
CREATE INDEX chapters_public_updated ON chapters(work_id,published_at DESC) WHERE published_revision_id IS NOT NULL AND published_at IS NOT NULL;
CREATE INDEX reading_receipts_retention ON reading_receipts(created_at);
CREATE INDEX history_receipts_retention ON history_receipts(created_at);
CREATE INDEX reading_rate_retention ON reading_rate_buckets(bucket_at);
CREATE INDEX reading_distinct_retention ON reading_distinct_chapters(bucket_at);
CREATE INDEX reader_guests_retention ON reader_guests(expires_at);
CREATE INDEX reading_holds_retention ON reading_actor_holds(hold_until);
