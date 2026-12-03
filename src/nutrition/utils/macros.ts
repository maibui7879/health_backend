export const MACRO_KEYS = ['protein_g', 'carbs_g', 'fat_g'] as const;
export type Macros = Record<(typeof MACRO_KEYS)[number], number | null>;

// Unknown is not zero. Never coerce strings, negatives or missing values.
export function normalizeMacros(value: Record<string, unknown>): Macros {
  return Object.fromEntries(
    MACRO_KEYS.map((key) => {
      const n = value[key];
      return [
        key,
        typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null,
      ];
    }),
  ) as Macros;
}

export function sumMacros(items: Partial<Macros>[]) {
  const totals = Object.fromEntries(
    MACRO_KEYS.map((key) => {
      const values = items.map((item) => item[key]);
      const complete = values.every(
        (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0,
      );
      return [
        `total_${key}`,
        complete
          ? Math.round(
              values.reduce<number>((sum, n) => sum + (n ?? 0), 0) * 100,
            ) / 100
          : null,
      ];
    }),
  ) as Record<
    'total_protein_g' | 'total_carbs_g' | 'total_fat_g',
    number | null
  >;
  return {
    ...totals,
    macros_complete: Object.values(totals).every((n) => n !== null),
  };
}
