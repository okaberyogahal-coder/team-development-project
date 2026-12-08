-- CreateIndex
CREATE INDEX IF NOT EXISTS "learning_materials_status_deleted_at_category_created_at_idx"
  ON "app"."learning_materials"("status", "deleted_at", "category", "created_at");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "material_progress_user_id_started_at_idx"
  ON "app"."material_progress"("user_id", "started_at");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "material_progress_started_at_idx"
  ON "app"."material_progress"("started_at");
