-- Drain activity/review/retention writers; resume only the daily-aware writer.
CREATE TABLE public_work_view_daily_buckets(work_id uuid NOT NULL REFERENCES works(id) ON DELETE CASCADE,day date NOT NULL,views bigint NOT NULL CHECK(views>=0),PRIMARY KEY(work_id,day));
CREATE INDEX daily_view_buckets_time ON public_work_view_daily_buckets(day,work_id);
CREATE TABLE ranking_metric_coverage(metric varchar(32) PRIMARY KEY,full_from date NOT NULL);
INSERT INTO public_work_view_daily_buckets(work_id,day,views) SELECT work_id,day,count(*) FROM reading_events WHERE kind='view' AND state='eligible' GROUP BY work_id,day;
INSERT INTO ranking_metric_coverage(metric,full_from)
SELECT 'work_daily_views',GREATEST((CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date-34,
 COALESCE((SELECT max(finished_at AT TIME ZONE 'UTC')::date FROM _prisma_migrations WHERE migration_name='202611120015_reader_activity' AND finished_at IS NOT NULL AND finished_at<=CURRENT_TIMESTAMP AND rolled_back_at IS NULL),'-infinity'::date));
