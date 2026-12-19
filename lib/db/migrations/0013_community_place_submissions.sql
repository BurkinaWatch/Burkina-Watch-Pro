CREATE TABLE IF NOT EXISTS "community_place_submissions" (
  "id" text PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" text REFERENCES "users"("id") ON DELETE SET NULL,
  "is_owner" boolean NOT NULL DEFAULT false,
  "place_type" text NOT NULL,
  "name" text NOT NULL,
  "description" text,
  "address" text,
  "ville" text,
  "quartier" text,
  "region" text,
  "latitude" numeric(10, 7),
  "longitude" numeric(10, 7),
  "telephone" text,
  "whatsapp" text,
  "facebook_url" text,
  "website" text,
  "email" text,
  "image_url" text,
  "horaires" text,
  "services" text,
  "practical_info" text,
  "status" text NOT NULL DEFAULT 'PENDING',
  "review_note" text,
  "reviewed_by" text REFERENCES "users"("id") ON DELETE SET NULL,
  "reviewed_at" timestamp,
  "published_place_id" text REFERENCES "places"("id") ON DELETE SET NULL,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "community_place_submissions_status_created_idx"
  ON "community_place_submissions" ("status", "created_at");
CREATE INDEX IF NOT EXISTS "community_place_submissions_user_created_idx"
  ON "community_place_submissions" ("user_id", "created_at");
CREATE INDEX IF NOT EXISTS "community_place_submissions_place_name_idx"
  ON "community_place_submissions" ("place_type", "ville", "name");
CREATE INDEX IF NOT EXISTS "places_community_map_idx"
  ON "places" ("source", "latitude", "longitude");
