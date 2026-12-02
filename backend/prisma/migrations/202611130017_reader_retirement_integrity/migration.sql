-- State removal can originate from a user FK cascade, outside Library commands.
-- Retire its aggregate contribution in the same transaction. Work cascades
-- subsequently remove their metrics, so this never preserves a deleted work.
CREATE FUNCTION reader_state_removed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.bookmarked THEN
    UPDATE public_work_metrics
       SET bookmark_count=bookmark_count-1,
           rating_dirty_generation=rating_dirty_generation+
             CASE WHEN OLD.rating_tenths IS NOT NULL THEN 1 ELSE 0 END
     WHERE work_id=OLD.work_id;
  END IF;
  RETURN OLD;
END;
$$;
CREATE TRIGGER reader_state_removed_metrics
AFTER DELETE ON user_work_states
FOR EACH ROW EXECUTE FUNCTION reader_state_removed();
