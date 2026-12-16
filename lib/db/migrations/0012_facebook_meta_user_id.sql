ALTER TABLE "facebook_connected_pages"
  ADD COLUMN IF NOT EXISTS "meta_user_id" text;

CREATE INDEX IF NOT EXISTS "facebook_connected_pages_meta_user_idx"
  ON "facebook_connected_pages" ("meta_user_id");
