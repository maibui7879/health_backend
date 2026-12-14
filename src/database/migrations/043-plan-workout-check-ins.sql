-- Track completion of workout items inside an active nutrition plan.
CREATE TABLE IF NOT EXISTS plan_workout_states (
  plan_id uuid NOT NULL REFERENCES nutrition_plans(id) ON DELETE CASCADE,
  date date NOT NULL,
  workout_index integer NOT NULL CHECK (workout_index >= 0),
  status varchar(16) NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED','COMPLETED','SKIPPED')),
  workout_id uuid NULL REFERENCES workouts(id) ON DELETE SET NULL,
  completed_at timestamptz NULL,
  skipped_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (plan_id, date, workout_index)
);

CREATE INDEX IF NOT EXISTS plan_workout_states_date_idx
  ON plan_workout_states(date, status);
