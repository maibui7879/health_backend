ALTER TABLE plan_daily_summaries
  ADD COLUMN IF NOT EXISTS notification_sent_at timestamptz NULL;

CREATE INDEX IF NOT EXISTS plan_daily_summaries_notification_idx
  ON plan_daily_summaries(notification_sent_at, date);
