ALTER TABLE works ADD CONSTRAINT work_format_type_check CHECK (
 (medium='novel' AND type IN ('novel','Novel')) OR
 (medium='comic' AND type IN ('manga','manhwa','manhua','comic'))
);
CREATE FUNCTION prevent_work_medium_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.medium IS DISTINCT FROM OLD.medium THEN
  RAISE EXCEPTION 'Story format cannot be changed after creation' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER work_medium_immutable BEFORE UPDATE OF medium ON works
 FOR EACH ROW EXECUTE FUNCTION prevent_work_medium_change();
