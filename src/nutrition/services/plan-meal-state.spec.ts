import { PlanCheckInService } from './plan-check-in.service';
import { PlanStatus } from '../entities/nutrition-plan.entity';

describe('plan meal lifecycle', () => {
  const dto = { date: '2026-01-01', meal_index: 0 };
  function setup(count = 3, initial?: string) {
    const portion = {
      estimated_kcal: 200,
      protein_g: 10,
      carbs_g: 20,
      fat_g: 5,
    };
    const plan = {
      user_id: 'u',
      status: PlanStatus.ACTIVE,
      is_template: false,
      date_from: dto.date,
      date_to: dto.date,
      items: [
        {
          day: 1,
          meals: [
            {
              meal_type: 'LUNCH',
              items: Array.from({ length: 4 }, () => portion),
            },
          ],
        },
      ],
    };
    let state = initial
      ? {
          status: initial,
          finished_at: initial === 'OPEN' ? null : '2026-01-01T06:30:00Z',
        }
      : undefined;
    const logged = Array.from({ length: count }, (_, i) => ({
      ...portion,
      plan_item_index: i,
    }));
    const query = jest.fn(
      (sql: string, params: unknown[]): Promise<unknown[]> => {
        if (sql.startsWith('SELECT status'))
          return Promise.resolve(state ? [state] : []);
        if (sql.startsWith('SELECT estimated_kcal'))
          return Promise.resolve(logged);
        if (sql.startsWith('INSERT INTO plan_meal_states')) {
          const status = sql.includes("VALUES ($1,$2,$3,'OPEN')")
            ? 'OPEN'
            : String(params[3]);
          state = {
            status,
            finished_at: status === 'OPEN' ? null : '2026-01-01T06:30:00Z',
          };
          return Promise.resolve([state]);
        }
        return Promise.resolve([]);
      },
    );
    const manager = {
      query,
      getRepository: () => ({ findOne: () => Promise.resolve(plan) }),
    };
    const repository = {
      manager: {
        transaction: (fn: (m: typeof manager) => Promise<unknown>) =>
          fn(manager),
      },
    };
    return { service: new PlanCheckInService(repository as never), query };
  }

  it('finishes 3/4 items without creating any diary entries; repeated finish is idempotent', async () => {
    const { service, query } = setup();
    const result = await service.mealState('u', 'p', dto, 'finish');
    expect(result).toMatchObject({
      status: 'FINISHED',
      summary: {
        planned_items: 4,
        checked_in_items: 3,
        not_eaten_items: 1,
        pending_items: 0,
      },
      actual: { kcal: 600, protein_g: 30, carbs_g: 60, fat_g: 15 },
      planned: { kcal: 800 },
    });
    expect(await service.mealState('u', 'p', dto, 'finish')).toEqual(result);
    expect(
      query.mock.calls.filter(([sql]) => sql.startsWith('INSERT')),
    ).toHaveLength(1);
    expect(
      query.mock.calls.some(([sql]) => sql.includes('UPDATE daily_nutritions')),
    ).toBe(false);
  });

  it('requires explicit skip for an empty meal; can reopen and read pending items', async () => {
    const { service } = setup(0);
    await expect(service.mealState('u', 'p', dto, 'finish')).rejects.toThrow(
      'EMPTY_MEAL',
    );
    expect(
      await service.mealState('u', 'p', { ...dto, skip: true }, 'finish'),
    ).toMatchObject({
      status: 'SKIPPED',
      actual: { kcal: 0 },
      summary: { not_eaten_items: 4 },
    });
    expect(await service.mealState('u', 'p', dto, 'reopen')).toMatchObject({
      status: 'NOT_STARTED',
      finished_at: null,
      summary: { pending_items: 4 },
    });
  });

  it('does not mark an unfinished meal as not eaten or skip recorded food', async () => {
    const { service } = setup();
    expect(await service.mealState('u', 'p', dto, 'read')).toMatchObject({
      status: 'IN_PROGRESS',
      summary: { not_eaten_items: 0, pending_items: 1 },
    });
    await expect(
      service.mealState('u', 'p', { ...dto, skip: true }, 'finish'),
    ).rejects.toThrow();
  });

  it('blocks check-ins on a closed meal until reopened', async () => {
    const { service } = setup(3, 'FINISHED');
    await expect(
      service.checkIn('u', 'p', { ...dto, weight_g: 200 }),
    ).rejects.toThrow('MEAL_CLOSED');
  });
});
