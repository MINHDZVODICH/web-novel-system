CREATE FUNCTION generate_profile_sample_statistics() RETURNS jsonb
LANGUAGE sql VOLATILE AS $$
  WITH activity AS MATERIALIZED (
    SELECT CURRENT_DATE - offset_day AS day, (300 + floor(random() * 5101))::int AS seconds
    FROM generate_series(0, 120) AS offset_day
    WHERE random() < 0.45
  ), counts AS MATERIALIZED (
    SELECT (5 + floor(random() * 76))::int AS works,
           (10 + floor(random() * 490))::int AS upvotes,
           floor(random() * 10)::int AS downvotes,
           (5 + floor(random() * 121))::int AS comments
  )
  SELECT jsonb_build_object(
    'seconds_read', COALESCE((SELECT sum(seconds) FROM activity), 0),
    'series_read', works,
    'chapters_read', works * (4 + floor(random() * 12))::int,
    'bookmarks', floor(random() * (works + 21))::int,
    'comments', comments,
    'followers', floor(random() * 151)::int,
    'following', floor(random() * 101)::int,
    'reputation', upvotes - downvotes,
    'rep_peak', upvotes - downvotes + floor(random() * 41)::int,
    'upvotes', upvotes,
    'downvotes', downvotes,
    'avg_vote', round((upvotes - downvotes)::numeric / comments, 1),
    'reading_days', COALESCE((SELECT jsonb_agg(jsonb_build_object('date', day, 'seconds', seconds) ORDER BY day) FROM activity), '[]'::jsonb),
    'reputation_history', (
      SELECT jsonb_agg(jsonb_build_object(
        'date', CURRENT_DATE - (12 - point) * 7,
        'rep', round((upvotes - downvotes) * point / 12.0)::int
      ) ORDER BY point)
      FROM generate_series(1, 12) AS point
    )
  ) FROM counts;
$$;

ALTER TABLE users ADD COLUMN profile_sample_statistics jsonb
  NOT NULL DEFAULT generate_profile_sample_statistics();
