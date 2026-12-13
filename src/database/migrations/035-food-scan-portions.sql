-- Food scan v2: store the portion/package scope selected by the user.
ALTER TABLE meal_items ADD COLUMN IF NOT EXISTS amount_unit varchar(16);
ALTER TABLE meal_items ADD COLUMN IF NOT EXISTS serving_count double precision;
ALTER TABLE meal_items ADD COLUMN IF NOT EXISTS serving_size double precision;
ALTER TABLE meal_items ADD COLUMN IF NOT EXISTS package_size double precision;
ALTER TABLE meal_items ADD COLUMN IF NOT EXISTS package_unit varchar(16);
ALTER TABLE meal_items ADD COLUMN IF NOT EXISTS kcal_scope varchar(20);
