-- Immutable daily snapshot for an actual plan day.
CREATE TABLE IF NOT EXISTS plan_daily_summaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES nutrition_plans(id) ON DELETE CASCADE,
  date date NOT NULL,
  status varchar(16) NOT NULL DEFAULT 'FINALIZED' CHECK (status IN ('FINALIZED')),
  meal_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  workout_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  nutrition_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  finalized_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (plan_id, date)
);

CREATE INDEX IF NOT EXISTS plan_daily_summaries_date_idx
  ON plan_daily_summaries(date);
