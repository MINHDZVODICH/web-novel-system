CREATE TABLE media_discarded_versions (
 asset_id uuid NOT NULL REFERENCES media_assets(id),
 source_version_id varchar(1024) NOT NULL,
 source_key varchar(512) NOT NULL,
 verified_object_key varchar(512),
 created_at timestamptz(3) NOT NULL,
 delete_lease_until timestamptz(3),
 deleted_at timestamptz(3),
 PRIMARY KEY (asset_id,source_version_id)
);
CREATE INDEX media_discarded_versions_created_at_idx ON media_discarded_versions(created_at);
