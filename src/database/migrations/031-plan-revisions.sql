CREATE TABLE IF NOT EXISTS nutrition_plan_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES nutrition_plans(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  input jsonb NOT NULL,
  fingerprint text NOT NULL,
  before_plan jsonb NOT NULL,
  after_plan jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '30 minutes',
  applied_at timestamptz
);
CREATE INDEX IF NOT EXISTS nutrition_plan_revisions_plan ON nutrition_plan_revisions(plan_id,created_at);
