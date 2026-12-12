export type WorkoutTimePreference =
  | 'AUTO'
  | 'BEFORE_WORK'
  | 'LUNCH'
  | 'AFTER_WORK'
  | 'EVENING';

export interface SchedulePreferences {
  wake_time?: string;
  sleep_time?: string;
  work_start_time?: string | null;
  work_end_time?: string | null;
  work_days?: number[];
  workout_preference?: WorkoutTimePreference;
}

type Day = Record<string, any>;

const DEFAULT_MEALS = { breakfast: '07:30', lunch: '12:15', dinner: '19:00' };
const DEFAULTS: Required<Pick<SchedulePreferences, 'wake_time' | 'sleep_time' | 'workout_preference'>> = {
  wake_time: '06:30',
  sleep_time: '23:00',
  workout_preference: 'AUTO',
};

function minutes(value: unknown, fallback: number): number {
  if (typeof value !== 'string' || !/^\d{2}:\d{2}$/.test(value)) return fallback;
  const [hour, minute] = value.split(':').map(Number);
  return hour * 60 + minute;
}

function formatTime(value: number): string {
  const normalized = ((Math.round(value) % 1440) + 1440) % 1440;
  return `${String(Math.floor(normalized / 60)).padStart(2, '0')}:${String(normalized % 60).padStart(2, '0')}`;
}

function isoWeekday(date: Date): number {
  const day = date.getUTCDay();
  return day === 0 ? 7 : day;
}

function overlapsWork(start: number, end: number, workStart?: number, workEnd?: number) {
  return workStart != null && workEnd != null && start < workEnd && end > workStart;
}

export function applyPlanSchedule(
  days: Day[],
  options: {
    startDate?: string;
    mealTimes?: Record<string, string> | null;
    preferences?: SchedulePreferences | null;
  } = {},
) {
  const preferences = { ...DEFAULTS, ...(options.preferences ?? {}) };
  const wake = minutes(preferences.wake_time, minutes(DEFAULTS.wake_time, 390));
  const sleep = minutes(preferences.sleep_time, minutes(DEFAULTS.sleep_time, 1380));
  const mealTimes = { ...DEFAULT_MEALS, ...(options.mealTimes ?? {}) };
  const workDays = preferences.work_days?.length ? preferences.work_days : [1, 2, 3, 4, 5];
  const workoutDuration = (day: Day) => Math.min(Math.max(Number(day.workout?.duration_minutes) || 30, 20), 120);

  return days.map((day, index) => {
    const date = options.startDate
      ? new Date(`${options.startDate}T00:00:00Z`)
      : null;
    if (date) date.setUTCDate(date.getUTCDate() + index);
    const isWorkday = date ? workDays.includes(isoWeekday(date)) : true;
    const workStart = preferences.work_start_time ? minutes(preferences.work_start_time, 0) : undefined;
    const workEnd = preferences.work_end_time ? minutes(preferences.work_end_time, 0) : undefined;
    const safeStart = wake + 30;
    const safeEnd = Math.max(safeStart + 30, sleep - 30);
    const schedule = (day.meals ?? []).map((meal: Day) => {
      const key = String(meal.meal_type ?? '').toLowerCase();
      const time = Math.min(Math.max(minutes(mealTimes[key], safeStart), safeStart), safeEnd);
      return { ...meal, scheduled_time: formatTime(time) };
    });

    const duration = workoutDuration(day);
    const pref = preferences.workout_preference ?? 'AUTO';
    const afterWork = workEnd != null ? workEnd + 30 : 18 * 60;
    const beforeWork = workStart != null ? workStart - duration - 30 : 7 * 60;
    const evening = Math.max(minutes(mealTimes.dinner, 1140) + 60, 19 * 60);
    const lunch = 12 * 60 + 45;
    const candidates = pref === 'BEFORE_WORK'
      ? [beforeWork, afterWork, evening]
      : pref === 'LUNCH'
        ? [lunch, afterWork, beforeWork]
        : pref === 'AFTER_WORK'
          ? [afterWork, evening, beforeWork]
          : pref === 'EVENING'
            ? [evening, afterWork, beforeWork]
            : isWorkday
              ? [afterWork, beforeWork, evening, lunch]
              : [evening, 9 * 60, 16 * 60];
    const workoutStart = candidates.find((candidate) =>
      candidate >= safeStart && candidate + duration <= safeEnd &&
      !overlapsWork(candidate, candidate + duration, isWorkday ? workStart : undefined, isWorkday ? workEnd : undefined),
    ) ?? safeStart;
    const workout = day.workout
      ? {
          ...day.workout,
          duration_minutes: duration,
          scheduled_time: formatTime(workoutStart),
          start_time: formatTime(workoutStart),
          end_time: formatTime(workoutStart + duration),
          schedule_reason: isWorkday && workStart != null && workEnd != null
            ? `Ngoài giờ làm (${formatTime(workStart)}–${formatTime(workEnd)})`
            : 'Phù hợp khung giờ sinh hoạt',
        }
      : day.workout;

    const entries = [
      ...schedule.map((meal: Day) => ({
        type: 'MEAL',
        key: meal.meal_type,
        title: meal.suggestion,
        start_time: meal.scheduled_time,
        end_time: meal.scheduled_time,
      })),
      ...(workout ? [{
        type: 'WORKOUT',
        key: workout.template_code ?? workout.activity_type ?? workout.activity,
        title: workout.activity ?? workout.name,
        start_time: workout.start_time,
        end_time: workout.end_time,
      }] : []),
    ].sort((a, b) => a.start_time.localeCompare(b.start_time));

    return {
      ...day,
      meals: schedule,
      workout,
      schedule: entries,
      is_workday: isWorkday,
    };
  });
}
