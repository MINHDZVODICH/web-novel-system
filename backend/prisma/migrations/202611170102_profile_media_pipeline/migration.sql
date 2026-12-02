ALTER TABLE media_assets DROP CONSTRAINT media_state_check;
ALTER TABLE media_assets ADD CONSTRAINT media_state_check CHECK (
  state IN ('pending','ready','rejected','pending_delete','deleted') AND declared_size>0 AND
  (
    (purpose='cover' AND declared_size<=5242880 AND declared_mime IN ('image/jpeg','image/png') AND work_id IS NULL AND policy_version IS NULL) OR
    (purpose='chapter_page' AND work_id IS NOT NULL AND policy_version IS NOT NULL AND declared_mime IN ('image/jpeg','image/png','image/webp')) OR
    (purpose='avatar' AND declared_size<=2097152 AND declared_mime IN ('image/jpeg','image/png','image/webp') AND work_id IS NULL AND policy_version IS NULL) OR
    (purpose='banner' AND declared_size<=5242880 AND declared_mime IN ('image/jpeg','image/png','image/webp') AND work_id IS NULL AND policy_version IS NULL)
  ) AND
  (state<>'ready' OR (
    checksum IS NOT NULL AND verified_object_key IS NOT NULL AND source_version_id IS NOT NULL AND
    width>0 AND height>0 AND size_bytes>0 AND mime IN ('image/jpeg','image/png','image/webp') AND
    (
      (purpose='cover' AND width>=600 AND height>=800 AND width::bigint*height<=40000000 AND mime IN ('image/jpeg','image/png') AND size_bytes<=5242880) OR
      (purpose='chapter_page') OR
      (purpose='avatar' AND width::bigint*height<=20000000 AND size_bytes<=2097152) OR
      (purpose='banner' AND width::bigint*height<=20000000 AND size_bytes<=5242880)
    )
  ))
);
