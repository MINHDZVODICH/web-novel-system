ALTER TABLE media_assets ADD COLUMN work_id UUID REFERENCES works(id), ADD COLUMN policy_version INTEGER REFERENCES chapter_media_policies(version);
CREATE INDEX media_asset_work_idx ON media_assets(work_id);
