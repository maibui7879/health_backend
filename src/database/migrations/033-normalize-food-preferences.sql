-- Chuẩn hóa LIKE/DISLIKE vào một hồ sơ food preference duy nhất.
ALTER TABLE user_food_preferences
  ADD COLUMN IF NOT EXISTS preference varchar(10) NOT NULL DEFAULT 'DISLIKE';
ALTER TABLE user_food_preferences
  ADD COLUMN IF NOT EXISTS kcal_100g float NOT NULL DEFAULT 0;
ALTER TABLE user_food_preferences
  ADD COLUMN IF NOT EXISTS protein_100g float NOT NULL DEFAULT 0;
ALTER TABLE user_food_preferences
  ADD COLUMN IF NOT EXISTS carbs_100g float NOT NULL DEFAULT 0;
ALTER TABLE user_food_preferences
  ADD COLUMN IF NOT EXISTS fat_100g float NOT NULL DEFAULT 0;
ALTER TABLE user_food_preferences
  ADD COLUMN IF NOT EXISTS note varchar(255) NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'user_food_preferences_preference_check'
  ) THEN
    ALTER TABLE user_food_preferences
      ADD CONSTRAINT user_food_preferences_preference_check
      CHECK (preference IN ('LIKE', 'DISLIKE'));
  END IF;
END $$;

-- Giữ nguyên id để các client đang lưu favorite id không bị mất liên kết.
INSERT INTO user_food_preferences (
  id, user_id, food_id, food_name_vi, food_name_en, name_key,
  preference, kcal_100g, protein_100g, carbs_100g, fat_100g, note, created_at, updated_at
)
SELECT
  f.id,
  f.user_id,
  f.food_id,
  f.food_name_vi,
  f.food_name_en,
  lower(regexp_replace(trim(f.food_name_vi), '\s+', ' ', 'g')),
  'LIKE',
  f.kcal_100g,
  f.protein_100g,
  f.carbs_100g,
  f.fat_100g,
  f.note,
  f.created_at,
  f.created_at
FROM favorite_foods f
WHERE NOT EXISTS (
  SELECT 1
  FROM user_food_preferences p
  WHERE p.user_id = f.user_id
    AND p.name_key = lower(regexp_replace(trim(f.food_name_vi), '\s+', ' ', 'g'))
);

CREATE INDEX IF NOT EXISTS user_food_preferences_user_preference_idx
  ON user_food_preferences(user_id, preference);
