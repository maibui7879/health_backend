import { normalizeMacros, sumMacros } from './macros';
import { fallbackPlan } from './menu-fallback';

describe('portion macros', () => {
  it('preserves unknown values and rejects malformed AI numbers', () => {
    expect(
      normalizeMacros({ protein_g: -1, carbs_g: '20', fat_g: Infinity }),
    ).toEqual({ protein_g: null, carbs_g: null, fat_g: null });
    expect(normalizeMacros({ protein_g: 0 }).protein_g).toBe(0);
  });

  it('does not present partial totals as complete', () => {
    expect(
      sumMacros([
        { protein_g: 12, carbs_g: 10, fat_g: 2 },
        { protein_g: null, carbs_g: 4, fat_g: 1 },
      ]),
    ).toEqual({
      total_protein_g: null,
      total_carbs_g: 14,
      total_fat_g: 3,
      macros_complete: false,
    });
    expect(sumMacros([]).total_protein_g).toBe(0);
  });

  it('retains macros in fallback plans and computes daily totals', () => {
    const day = fallbackPlan({ durationDays: 1 }).days[0];
    expect(day.meals[0].protein_g).toBeGreaterThan(0);
    expect(day.total_protein_g).toBe(
      day.meals.reduce((n, m) => n + m.protein_g, 0),
    );
  });
});
