ALTER TABLE ranking_snapshots ADD CONSTRAINT ranking_snapshot_work_mode_required CHECK(board<>'works' OR mode IS NOT NULL);
