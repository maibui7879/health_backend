import { groupMenu, planCalendar } from './menu-calendar';

describe('menu calendar', () => {
  it('dates weekly and rolling monthly plans across month/year boundaries', () => {
    expect(planCalendar({ start_date: '2026-12-28', period: 'WEEK' })).toEqual({
      start_date: '2026-12-28',
      end_date: '2027-01-03',
      duration_days: 7,
    });
    expect(planCalendar({ start_date: '2026-12-03', period: 'MONTH' })).toEqual(
      { start_date: '2026-12-03', end_date: '2027-01-02', duration_days: 31 },
    );
    expect(
      planCalendar({ start_date: '2028-02-01', period: 'MONTH' }).duration_days,
    ).toBe(29);
    expect(
      planCalendar({ start_date: '2026-01-31', period: 'MONTH' }).end_date,
    ).toBe('2026-02-27');
    expect(
      planCalendar({
        start_date: '2026-12-03',
        period: 'MONTH',
        duration_days: 10,
      }).duration_days,
    ).toBe(10);
    expect(() => planCalendar({ start_date: '2026-02-30' })).toThrow();
  });

  it('defaults to a 7-day plan', () => {
    expect(planCalendar({ start_date: '2026-12-03' })).toEqual({
      start_date: '2026-12-03',
      end_date: '2026-12-09',
      duration_days: 7,
    });
  });

  it('groups and totals meals without guessing missing meal types', () => {
    const items = ['DINNER', 'BREAKFAST', 'LUNCH'].map((meal_type) => ({
      meal_type,
      estimated_kcal: 400,
      protein_g: 20,
      carbs_g: 50,
      fat_g: 10,
    }));
    const meals = groupMenu(items);
    expect(meals.map((meal) => meal.meal_type)).toEqual([
      'BREAKFAST',
      'LUNCH',
      'DINNER',
    ]);
    expect(meals[0]).toMatchObject({ total_kcal: 400, total_protein_g: 20 });
    expect(() => groupMenu([{ estimated_kcal: 400 }])).toThrow();
    expect(() => groupMenu(items.slice(0, 2))).toThrow();
    expect(groupMenu([{ estimated_kcal: 100 }], 'SNACK')[0].meal_type).toBe(
      'SNACK',
    );
  });
});
