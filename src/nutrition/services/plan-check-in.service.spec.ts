import { PlanCheckInService, scalePlanPortion } from './plan-check-in.service';
import { NutritionPlan, PlanStatus } from '../entities/nutrition-plan.entity';
import { localDate } from '../../common/utils/local-date';

describe('plan item check-in', () => {
  const portion = {
    suggestion: 'Cơm gà',
    meal_type: 'LUNCH',
    weight_g: 200,
    kcal: 400,
    protein_g: 30,
    carbs_g: 50,
    fat_g: 10,
  };

  it('scales all nutrients by consumed/reference grams, not by 100g', () => {
    expect(scalePlanPortion(portion, 150)).toEqual({
      estimated_kcal: 300,
      protein_g: 22.5,
      carbs_g: 37.5,
      fat_g: 7.5,
    });
    expect(() =>
      scalePlanPortion({ ...portion, weight_g: undefined }, 150),
    ).toThrow('PLAN_PORTION_WEIGHT_REQUIRED');
    expect(() => scalePlanPortion({ ...portion, fat_g: null }, 150)).toThrow(
      'PLAN_NUTRITION_REQUIRED',
    );
  });

  function setup(
    options: {
      duplicate?: boolean;
      owner?: string;
      status?: PlanStatus;
      weight?: number | null;
      workout?: Record<string, unknown>;
    } = {},
  ) {
    const plan = {
      user_id: options.owner ?? 'user',
      status: options.status ?? PlanStatus.ACTIVE,
      is_template: false,
      date_from: options.workout ? localDate() : '2026-01-01',
      date_to: options.workout ? localDate() : '2026-01-07',
      items: [
        {
          day: 1,
          ...(options.workout ? { workout: options.workout } : {}),
          meals: [
            {
              ...portion,
              weight_g: options.weight === undefined ? 200 : options.weight,
            },
          ],
        },
      ],
    };
    const query = jest.fn(
      (sql: string, ...params: unknown[]): Promise<unknown[]> => {
        void params;
        if (sql.startsWith('SELECT id FROM meal_items'))
          return Promise.resolve(options.duplicate ? [{ id: 'already' }] : []);
        if (sql.startsWith('SELECT id FROM daily_nutritions'))
          return Promise.resolve([{ id: 'daily' }]);
        if (sql.startsWith('INSERT INTO meals('))
          return Promise.resolve([{ id: 'logged' }]);
        if (sql.startsWith('INSERT INTO workouts('))
          return Promise.resolve([{ id: 'workout-logged' }]);
        if (sql.startsWith('INSERT INTO plan_workout_states('))
          return Promise.resolve([{ status: 'COMPLETED', workout_id: 'workout-logged' }]);
        return Promise.resolve([]);
      },
    );
    const manager = {
      query,
      getRepository: (entity: unknown) => ({
        findOne: jest
          .fn()
          .mockResolvedValue(
            entity === NutritionPlan ? plan : { id: 'logged' },
          ),
      }),
    };
    const repo = {
      manager: {
        transaction: (fn: (value: typeof manager) => Promise<unknown>) =>
          fn(manager),
      },
    };
    return { service: new PlanCheckInService(repo as never), query };
  }

  const request = { date: '2026-01-01', meal_index: 0, weight_g: 150 };

  it('writes a linked diary item and daily kcal atomically', async () => {
    const { service, query } = setup();
    expect(await service.checkIn('user', 'plan', request)).toMatchObject({
      checked_in: true,
    });
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO meal_items('),
      [
        'logged',
        'Cơm gà',
        '',
        300,
        22.5,
        37.5,
        7.5,
        false,
        '[]',
        150,
        'plan',
        request.date,
        0,
        0,
      ],
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE daily_nutritions'),
      ['daily', 300],
    );
  });

  it.each([
    [{ duplicate: true }, 'Món này đã được check-in.'],
    [{ owner: 'other' }, 'Kế hoạch không thuộc người dùng.'],
    [{ status: PlanStatus.COMPLETED }, 'Chỉ check-in kế hoạch đang theo.'],
    [{ weight: null }, 'PLAN_PORTION_WEIGHT_REQUIRED'],
  ])(
    'rejects invalid or repeated check-ins without diary writes (%j)',
    async (options, message) => {
      const { service, query } = setup(options);
      await expect(service.checkIn('user', 'plan', request)).rejects.toThrow(
        message,
      );
      expect(
        query.mock.calls.some(([sql]) => sql.startsWith('INSERT INTO meals(')),
      ).toBe(false);
    },
  );

  it('rejects dates and item indices outside the plan', async () => {
    const { service } = setup();
    await expect(
      service.checkIn('user', 'plan', { ...request, date: '2026-01-08' }),
    ).rejects.toThrow();
    await expect(
      service.checkIn('user', 'plan', { ...request, item_index: 1 }),
    ).rejects.toThrow();
  });

  it('keeps the exercise template link when checking in a planned workout', async () => {
    const { service, query } = setup({
      workout: {
        template_id: 'template-001',
        activity_type: 'RUNNING',
        duration_minutes: 30,
        burned_kcal: 250,
      },
    });

    const result = await service.checkInWorkout('user', 'plan', {
      date: localDate(),
      workout_index: 0,
    });

    expect(result).toMatchObject({
      status: 'COMPLETED',
      workout_id: 'workout-logged',
      template_id: 'template-001',
    });
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO workouts('),
      ['user', 'RUNNING', 30, 250, localDate(), 'template-001'],
    );
  });
});
