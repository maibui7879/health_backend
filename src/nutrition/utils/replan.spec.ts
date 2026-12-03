import { adjustRemaining, ReplanDay } from './replan';
import { ReplanPreviewDto } from '../dto/replan.dto';

describe('remaining meal adjustment', () => {
  const days = (): ReplanDay[] =>
    Array.from({ length: 7 }, (_, i) => ({
      day: i + 1,
      meals: ['BREAKFAST', 'LUNCH', 'DINNER'].map((meal_type) => ({
        meal_type,
        suggestion: 'Cơm gà',
        kcal: 600,
        weight_g: 300,
        protein_g: 30,
        carbs_g: 70,
        fat_g: 20,
      })),
    }));
  const request: ReplanPreviewDto = {
    date: '2026-01-04',
    from_meal_index: 1,
    strategy: 'MILD_ADJUSTMENT',
  };

  it('keeps past days and logged breakfast unchanged; scales remaining nutrients together', () => {
    const original = days();
    const result = adjustRemaining(
      original,
      '2026-01-01',
      request,
      [{ date: request.date, meal_type: 'BREAKFAST', kcal: 2000 }],
      [],
      1800,
    );
    expect(result.items.slice(0, 3)).toEqual(original.slice(0, 3));
    expect(result.items[3].meals[0]).toEqual(original[3].meals[0]);
    expect(result.items[3].meals[1]).toMatchObject({
      kcal: 540,
      weight_g: 270,
      protein_g: 27,
      carbs_g: 63,
      fat_g: 18,
    });
    expect(result.warnings).toContain(
      'UNRECOVERED_EXCESS_NO_FORCED_COMPENSATION',
    );
    expect(original[3].meals[1].kcal).toBe(600);
  });

  it('protects closed meals even without diary entries and preserves plan indices', () => {
    const original = days();
    const result = adjustRemaining(
      original,
      '2026-01-01',
      request,
      [],
      [{ date: request.date, meal_index: 1, status: 'SKIPPED' }],
      1500,
    );
    expect(result.items[3].meals[1]).toEqual(original[3].meals[1]);
    expect(result.summary.changed_meals).not.toContainEqual({
      date: request.date,
      meal_index: 1,
    });
  });

  it('extends calendar without changing existing day numbering or forcing calorie compensation', () => {
    const result = adjustRemaining(
      days(),
      '2026-01-01',
      { ...request, strategy: 'EXTEND', extend_days: 2 },
      [],
      [],
      1800,
    );
    expect(result.items).toHaveLength(9);
    expect(result.date_to).toBe('2026-01-09');
    expect(result.items[8].day).toBe(9);
    expect(result.items[8].meals[0].kcal).toBe(600);
  });

  it('does not invent missing macros or calculate a deficit from unlogged meals', () => {
    const original = days();
    original[4].meals[0].protein_g = null;
    const result = adjustRemaining(
      original,
      '2026-01-01',
      request,
      [],
      [],
      1800,
    );
    expect(result.summary.observed_excess_kcal).toBe(0);
    expect(result.items[4].meals[0].protein_g).toBeNull();
    expect(result.items[4].macros_complete).toBe(false);
  });
});
