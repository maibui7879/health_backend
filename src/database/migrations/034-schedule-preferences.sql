-- Khung giờ sinh hoạt dùng để AI xếp lịch meal/workout thực tế hơn.
ALTER TABLE user_settings
  ADD COLUMN IF NOT EXISTS schedule_preferences jsonb;

UPDATE user_settings
SET schedule_preferences = jsonb_build_object(
  'wake_time', '06:30',
  'sleep_time', '23:00',
  'work_start_time', NULL,
  'work_end_time', NULL,
  'work_days', jsonb_build_array(1, 2, 3, 4, 5),
  'workout_preference', 'AUTO'
)
WHERE schedule_preferences IS NULL;
