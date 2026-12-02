BEGIN;

ALTER TABLE users DROP CONSTRAINT users_role_check;
UPDATE users SET role = 'member' WHERE role IN ('reader', 'author');
ALTER TABLE users
  ALTER COLUMN role SET DEFAULT 'member',
  ADD CONSTRAINT users_role_check CHECK (role IN ('member', 'admin'));

COMMIT;
