CREATE TABLE app.material_study_progress (
  user_id uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  material_id uuid NOT NULL REFERENCES app.learning_materials(id) ON DELETE CASCADE ON UPDATE CASCADE,
  material_version integer NOT NULL,
  section_id varchar(64) NOT NULL,
  updated_at timestamptz(3) NOT NULL,
  PRIMARY KEY (user_id, material_id, material_version)
);

CREATE TABLE app.material_study_answers (
  user_id uuid NOT NULL,
  material_id uuid NOT NULL,
  material_version integer NOT NULL,
  question_id varchar(64) NOT NULL,
  choice integer NOT NULL CHECK (choice >= 0),
  PRIMARY KEY (user_id, material_id, material_version, question_id),
  CONSTRAINT material_study_answers_progress_fkey FOREIGN KEY (user_id, material_id, material_version)
    REFERENCES app.material_study_progress(user_id, material_id, material_version) ON DELETE CASCADE ON UPDATE CASCADE
);

REVOKE ALL ON app.material_study_progress, app.material_study_answers FROM PUBLIC;
