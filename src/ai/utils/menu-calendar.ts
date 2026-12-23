import { dateRange, localDate, shiftDate } from '../../common/utils/local-date';
import { normalizeMacros, sumMacros } from '../../nutrition/utils/macros';

export function planCalendar(args: {
  start_date?: string;
  period?: 'WEEK' | 'MONTH';
  duration_days?: number;
}) {
  const start = args.start_date ?? localDate();
  dateRange(start, start);
  const year = Number(start.slice(0, 4));
  const month = Number(start.slice(5, 7));
  // MONTH is a rolling month: same day next month, clamped at month end.
  const nextMonthDays = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const next = new Date(
    Date.UTC(year, month, Math.min(Number(start.slice(8)), nextMonthDays)),
  )
    .toISOString()
    .slice(0, 10);
  const count =
    args.duration_days ??
    (args.period === 'MONTH'
      ? Math.round((Date.parse(next) - Date.parse(start)) / 86400000)
      : args.period === 'WEEK'
        ? 7
        : 7);
  return {
    start_date: start,
    end_date: shiftDate(start, count - 1),
    duration_days: count,
  };
}

export function groupMenu(items: Record<string, unknown>[], selected?: string) {
  const types = selected ? [selected] : ['BREAKFAST', 'LUNCH', 'DINNER'];
  const normalized = items.map((item) => {
    const type = selected ?? item.meal_type;
    if (typeof type !== 'string' || !types.includes(type))
      throw new Error('Missing or invalid menu meal_type');
    if (
      typeof item.estimated_kcal !== 'number' ||
      !Number.isFinite(item.estimated_kcal) ||
      item.estimated_kcal < 0
    )
      throw new Error('Invalid menu kcal');
    return {
      ...item,
      meal_type: type,
      estimated_kcal: item.estimated_kcal,
      ...normalizeMacros(item),
    };
  });
  if (
    normalized.length &&
    types.some((type) => !normalized.some((item) => item.meal_type === type))
  )
    throw new Error('Missing menu meal');
  return types.map((meal_type) => {
    const portions = normalized.filter((item) => item.meal_type === meal_type);
    return {
      meal_type,
      items: portions,
      total_kcal: portions.reduce((sum, item) => sum + item.estimated_kcal, 0),
      ...sumMacros(portions),
    };
  });
}
