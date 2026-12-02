CREATE TABLE user_work_states (
 user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 work_id uuid NOT NULL REFERENCES works(id) ON DELETE CASCADE,
 bookmarked boolean NOT NULL DEFAULT false,
 status varchar(12), rating_tenths integer,
 version integer NOT NULL CHECK(version>0),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,work_id),
 CHECK(status IS NULL OR status IN ('planning','reading','rereading','paused','completed','dropped')),
 CHECK(rating_tenths IS NULL OR rating_tenths BETWEEN 10 AND 100),
 CHECK((bookmarked AND status IS NOT NULL) OR (NOT bookmarked AND status IS NULL AND rating_tenths IS NULL))
);
CREATE INDEX user_work_states_work_idx ON user_work_states(work_id);
CREATE TABLE public_work_metrics (
 work_id uuid PRIMARY KEY REFERENCES works(id) ON DELETE CASCADE,
 bookmark_count bigint NOT NULL DEFAULT 0 CHECK(bookmark_count>=0),
 rating_sum_tenths bigint NOT NULL DEFAULT 0 CHECK(rating_sum_tenths>=0),
 rating_count bigint NOT NULL DEFAULT 0 CHECK(rating_count>=0),
 rating_dirty_generation bigint NOT NULL DEFAULT 0 CHECK(rating_dirty_generation>=0),
 rating_published_generation bigint NOT NULL DEFAULT 0 CHECK(rating_published_generation>=0),
 rating_as_of timestamptz
);
