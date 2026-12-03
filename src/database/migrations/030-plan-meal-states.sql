CREATE TABLE IF NOT EXISTS plan_meal_states (
  plan_id uuid NOT NULL REFERENCES nutrition_plans(id) ON DELETE CASCADE,
  date date NOT NULL,
  meal_index integer NOT NULL CHECK (meal_index >= 0),
  status varchar(16) NOT NULL CHECK (status IN ('OPEN','FINISHED','SKIPPED')),
  finished_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(plan_id,date,meal_index)
);
