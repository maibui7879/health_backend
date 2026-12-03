import { NutritionService } from './nutrition.service';
import { MealType } from '../entities/meal.entity';

describe('meal macro persistence', () => {
  const item = {
    food_name_vi: 'Cơm gà',
    estimated_kcal: 400,
    is_allergen: false,
    protein_g: 30,
    carbs_g: 45,
    fat_g: 11,
  };

  it('persists portion macros when creating a meal', async () => {
    const daily = { id: 'daily', total_kcal: 0 };
    const dailyRepo = {
      findOne: jest.fn().mockResolvedValue(daily),
      save: jest.fn(),
    };
    const mealRepo = {
      create: jest.fn((value: unknown) => value),
      save: jest.fn(),
    };
    const service = new NutritionService(
      dailyRepo as never,
      mealRepo as never,
      {} as never,
      {} as never,
      { recordMeal: jest.fn() } as never,
    );
    const result = await service.createMeal('user', {
      date: '2026-12-03',
      meal_type: MealType.LUNCH,
      items: [item],
    });
    expect(mealRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ items: [expect.objectContaining(item)] }),
    );
    expect(result.total_protein_g).toBe(30);
  });

  it('includes macros in replacement SQL and returns recalculated totals', async () => {
    const updated = { items: [item] };
    const manager = {
      query: jest
        .fn()
        .mockResolvedValueOnce([
          { id: 'meal', daily_nutrition_id: 'daily', meal_kcal: 200 },
        ])
        .mockResolvedValue([]),
      getRepository: jest.fn(() => ({
        findOne: jest.fn().mockResolvedValue(updated),
      })),
    };
    const dailyRepo = {
      manager: {
        transaction: jest.fn((fn: (m: typeof manager) => Promise<unknown>) =>
          fn(manager),
        ),
      },
    };
    const service = new NutritionService(
      dailyRepo as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const result = await service.updateMeal('user', 'meal', { items: [item] });
    expect(manager.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO meal_items'),
      ['meal', item.food_name_vi, '', 400, false, '[]', 30, 45, 11],
    );
    expect(result).toMatchObject({
      total_protein_g: 30,
      macros_complete: true,
    });
  });
});
