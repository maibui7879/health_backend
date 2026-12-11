CREATE TABLE IF NOT EXISTS user_food_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  food_id uuid NULL REFERENCES foods(id) ON DELETE SET NULL,
  food_name_vi varchar(255) NOT NULL,
  food_name_en varchar(255) NULL,
  name_key varchar(255) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_food_preferences_user_name_key UNIQUE (user_id, name_key)
);

CREATE INDEX IF NOT EXISTS user_food_preferences_user_idx
  ON user_food_preferences(user_id);
