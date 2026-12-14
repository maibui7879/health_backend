import { BadRequestException } from '@nestjs/common';
import { shiftDate } from '../../common/utils/local-date';
import { ReplanPreviewDto } from '../dto/replan.dto';
import { normalizeMacros, sumMacros } from './macros';
import { applyPlanSchedule, SchedulePreferences } from '../../ai/utils/plan-schedule';

type Portion = Record<string, unknown>;
export interface ReplanDay extends Record<string, unknown> {
  day?: number;
  meals: Portion[];
}
export interface ReplanActual {
  date: string;
  meal_type: string;
  kcal: number;
}
export interface ReplanWorkoutActual {
  date: string;
  burned_kcal: number;
}
export interface ReplanState {
  date: string;
  meal_index: number;
  status: string;
}

export function adjustRemaining(
  items: ReplanDay[],
  start: string,
  request: ReplanPreviewDto,
  actual: ReplanActual[],
  states: ReplanState[],
  target: number,
  workoutActual: ReplanWorkoutActual[] = [],
  schedulePreferences: SchedulePreferences | null = null,
) {
  const days = structuredClone(items);
  const index = Math.round(
    (Date.parse(request.date) - Date.parse(start)) / 86400000,
  );
  if (!days[index]?.meals?.[request.from_meal_index])
    throw new BadRequestException('Không tìm thấy bữa bắt đầu điều chỉnh.');
  if (!Number.isFinite(target) || target <= 0)
    throw new BadRequestException('Thiếu mục tiêu kcal/ngày.');
  const warnings = [
    'PORTION_ADJUSTMENT_ONLY',
    'DIARY_MAY_BE_INCOMPLETE',
    'TDEE_ACTIVITY_ALREADY_INCLUDED',
  ];
  if (request.replan_workout !== true) warnings.push('WORKOUT_NOT_REPLANNED');
  const kcalOf = (meal: Portion) => {
    const parts = Array.isArray(meal.items)
      ? (meal.items as Portion[])
      : [meal];
    const values = parts.map((part) => part.estimated_kcal ?? part.kcal);
    if (
      values.some(
        (value) =>
          typeof value !== 'number' || !Number.isFinite(value) || value < 0,
      )
    )
      throw new BadRequestException('Thiếu kcal khẩu phần gốc.');
    return values.reduce<number>((sum, value) => sum + Number(value), 0);
  };
  let excess = 0;
  for (let i = 0; i <= index; i++) {
    const date = shiftDate(start, i);
    const logged = actual.filter((row) => row.date === date);
    const planned = days[i].meals
      .filter((meal) => logged.some((row) => row.meal_type === meal.meal_type))
      .reduce((sum, meal) => sum + kcalOf(meal), 0);
    excess += Math.max(
      0,
      logged.reduce((sum, row) => sum + row.kcal, 0) - planned,
    );
  }
  if (request.strategy === 'EXTEND') {
    for (let i = 0; i < (request.extend_days ?? 0); i++) {
      const template = structuredClone(items[(i + index) % items.length]);
      days.push({
        ...template,
        day: days.length + 1,
        date: shiftDate(start, days.length),
      });
    }
  }

  const changedWorkouts: { date: string; before: Record<string, unknown>; after: Record<string, unknown> }[] = [];
  if (request.replan_workout === true) {
    const futureDays = days.slice(index);
    const scheduledDays = applyPlanSchedule(futureDays, {
      startDate: request.date,
      preferences: schedulePreferences,
    });
    scheduledDays.forEach((scheduledDay, offset) => {
      const dayIndex = index + offset;
      const before = days[dayIndex].workout as Record<string, unknown> | undefined;
      const after = scheduledDay.workout as Record<string, unknown> | undefined;
      if (!before || !after) return;
      const beforeStart = String(before.start_time ?? before.scheduled_time ?? '');
      const afterStart = String(after.start_time ?? after.scheduled_time ?? '');
      const beforeEnd = String(before.end_time ?? '');
      const afterEnd = String(after.end_time ?? '');
      if (beforeStart === afterStart && beforeEnd === afterEnd) return;
      days[dayIndex].workout = after;
      const date = shiftDate(start, dayIndex);
      changedWorkouts.push({ date, before, after });
      if (Array.isArray(days[dayIndex].schedule)) {
        const entries = (days[dayIndex].schedule as Record<string, unknown>[]).filter(
          (entry) => entry.type !== 'WORKOUT',
        );
        entries.push({
          type: 'WORKOUT',
          key: after.template_code ?? after.activity_type ?? after.activity,
          title: after.activity ?? after.name,
          start_time: after.start_time,
          end_time: after.end_time,
        });
        days[dayIndex].schedule = entries.sort((a, b) =>
          String(a.start_time ?? '').localeCompare(String(b.start_time ?? '')),
        );
      }
    });
  }
  const changed: { date: string; meal_index: number }[] = [];
  let reduction = 0;
  const perDayReduction =
    request.strategy === 'MILD_ADJUSTMENT'
      ? Math.min(excess / (days.length - index), target * 0.1)
      : 0;
  for (let i = index; i < days.length; i++) {
    const date = shiftDate(start, i);
    const eligible = days[i].meals
      .map((meal, m) => ({ meal, m }))
      .filter(
        ({ meal, m }) =>
          !(i === index && m < request.from_meal_index) &&
          !states.some(
            (state) =>
              state.date === date &&
              state.meal_index === m &&
              state.status !== 'OPEN',
          ) &&
          !actual.some(
            (row) => row.date === date && row.meal_type === meal.meal_type,
          ),
      );
    if (!eligible.length) continue;
    const original = eligible.reduce((sum, { meal }) => sum + kcalOf(meal), 0);
    if (original <= 0)
      throw new BadRequestException(
        'Không thể điều chỉnh bữa có tổng kcal bằng 0.',
      );
    const consumed = actual
      .filter((row) => row.date === date)
      .reduce((sum, row) => sum + row.kcal, 0);
    const untouched = days[i].meals
      .filter(
        (_, m) =>
          !eligible.some((entry) => entry.m === m) &&
          !actual.some(
            (row) =>
              row.date === date && row.meal_type === days[i].meals[m].meal_type,
          ),
      )
      .reduce((sum, meal) => sum + kcalOf(meal), 0);
    const remaining = target - consumed - untouched - perDayReduction;
    // Conservative product bound, not an individualized dietary prescription.
    const desired = Math.max(original * 0.9, remaining);
    const ratio = Math.min(1.1, desired / original);
    if (remaining < original * 0.9)
      warnings.push('UNRECOVERED_EXCESS_NO_FORCED_COMPENSATION');
    if (desired / original > 1.1) warnings.push('PORTION_INCREASE_CAPPED');
    reduction += Math.max(0, original - original * ratio);
    for (const { meal, m } of eligible) {
      const parts = Array.isArray(meal.items)
        ? (meal.items as Portion[])
        : [meal];
      for (const part of parts) {
        for (const key of [
          'estimated_kcal',
          'kcal',
          'weight_g',
          'protein_g',
          'carbs_g',
          'fat_g',
        ]) {
          if (typeof part[key] === 'number' && Number.isFinite(part[key]))
            part[key] = Math.round(part[key] * ratio * 100) / 100;
        }
      }
      if (Array.isArray(meal.items))
        Object.assign(meal, sumMacros(parts.map(normalizeMacros)), {
          total_kcal: kcalOf(meal),
        });
      changed.push({ date, meal_index: m });
    }
    const macros = days[i].meals
      .flatMap((meal) =>
        Array.isArray(meal.items) ? (meal.items as Portion[]) : [meal],
      )
      .map(normalizeMacros);
    Object.assign(days[i], sumMacros(macros), {
      total_kcal: days[i].meals.reduce((sum, meal) => sum + kcalOf(meal), 0),
    });
  }
  if (!changed.length)
    throw new BadRequestException('Không còn bữa chưa ghi nhận để điều chỉnh.');
  return {
    items: days,
    date_to: shiftDate(start, days.length - 1),
    summary: {
      strategy: request.strategy,
      target_kcal: target,
      observed_excess_kcal: Math.round(excess),
      estimated_reduction_kcal: Math.round(reduction),
      changed_meals: changed,
      workout_replan_requested: request.replan_workout === true,
      workout_replanned: changedWorkouts.length > 0,
      changed_workouts: changedWorkouts,
      workout_burned_kcal: Math.round(
        workoutActual.reduce((sum, item) => sum + Math.max(0, item.burned_kcal), 0),
      ),
      calorie_model: 'PROFILE_TDEE_INCLUDES_ACTIVITY',
    },
    warnings: [...new Set(warnings)],
  };
}
