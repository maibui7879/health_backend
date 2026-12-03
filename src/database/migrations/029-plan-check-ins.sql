ALTER TABLE meal_items
  ADD COLUMN IF NOT EXISTS weight_g double precision CHECK (weight_g > 0 AND weight_g < 'Infinity'::float8),
  ADD COLUMN IF NOT EXISTS plan_id uuid REFERENCES nutrition_plans(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS plan_date date,
  ADD COLUMN IF NOT EXISTS plan_meal_index integer,
  ADD COLUMN IF NOT EXISTS plan_item_index integer;
CREATE UNIQUE INDEX IF NOT EXISTS meal_items_plan_check_in_unique
  ON meal_items(plan_id, plan_date, plan_meal_index, plan_item_index)
  WHERE plan_id IS NOT NULL;
