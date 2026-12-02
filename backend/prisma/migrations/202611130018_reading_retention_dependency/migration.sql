CREATE INDEX reading_events_base_view ON reading_events(base_view_event_id) WHERE base_view_event_id IS NOT NULL;
