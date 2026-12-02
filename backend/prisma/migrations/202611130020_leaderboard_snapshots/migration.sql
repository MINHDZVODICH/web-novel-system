CREATE TABLE ranking_snapshots(
 id uuid PRIMARY KEY,token_hash char(64) NOT NULL UNIQUE,requester_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 board varchar(8) NOT NULL CHECK(board IN ('readers','authors','works')),period varchar(12) NOT NULL CHECK(period IN ('day','week','last_month')),
 mode varchar(4),period_start timestamptz NOT NULL,period_end timestamptz NOT NULL,as_of timestamptz NOT NULL,expires_at timestamptz NOT NULL,
 state varchar(20) NOT NULL CHECK(state IN ('ready','empty','insufficient_data')),available_from date,
 CHECK(period_end>period_start),CHECK(expires_at>as_of),CHECK((board='works' AND mode IN ('safe','all')) OR (board<>'works' AND mode IS NULL))
);
CREATE INDEX ranking_snapshots_expiry ON ranking_snapshots(expires_at,id);
CREATE INDEX ranking_snapshots_requester ON ranking_snapshots(requester_id);
CREATE TABLE ranking_snapshot_rows(
 snapshot_id uuid NOT NULL REFERENCES ranking_snapshots(id) ON DELETE CASCADE,rank bigint NOT NULL CHECK(rank>0),entity_kind varchar(8) NOT NULL CHECK(entity_kind IN ('person','series')),
 entity_id uuid NOT NULL,score bigint NOT NULL CHECK(score>=0),PRIMARY KEY(snapshot_id,rank),UNIQUE(snapshot_id,entity_id)
);
CREATE TABLE ranking_snapshot_rate_buckets(requester_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,bucket_at timestamptz NOT NULL,amount integer NOT NULL CHECK(amount BETWEEN 1 AND 6),PRIMARY KEY(requester_id,bucket_at));
CREATE INDEX ranking_snapshot_rates_expiry ON ranking_snapshot_rate_buckets(bucket_at);
