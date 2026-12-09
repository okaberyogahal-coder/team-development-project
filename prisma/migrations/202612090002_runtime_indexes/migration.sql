-- Runtime performance indexes for AI Navi popularity window, friend nickname lookup, and creator material list.
CREATE INDEX IF NOT EXISTS "material_progress_completed_at_idx"
  ON "app"."material_progress" ("completed_at");

CREATE INDEX IF NOT EXISTS "learning_materials_author_id_deleted_at_updated_at_idx"
  ON "app"."learning_materials" ("author_id", "deleted_at", "updated_at");

CREATE INDEX IF NOT EXISTS "user_profiles_lower_nickname_idx"
  ON "app"."user_profiles" (lower("nickname"));
