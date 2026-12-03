-- Per consumed portion; NULL means unknown (including historical meals).
ALTER TABLE meal_items
  ADD COLUMN IF NOT EXISTS protein_g double precision CHECK (protein_g >= 0 AND protein_g < 'Infinity'::float8),
  ADD COLUMN IF NOT EXISTS carbs_g double precision CHECK (carbs_g >= 0 AND carbs_g < 'Infinity'::float8),
  ADD COLUMN IF NOT EXISTS fat_g double precision CHECK (fat_g >= 0 AND fat_g < 'Infinity'::float8);
