import { ReplanService } from './replan.service';
import { localDate } from '../../common/utils/local-date';
import { PlanStatus } from '../entities/nutrition-plan.entity';

describe('replan preview/apply', () => {
  function setup(overlapOnApply = false) {
    const date = localDate();
    const plan = {
      id: 'plan',
      user_id: 'u',
      status: PlanStatus.ACTIVE,
      is_template: false,
      date_from: date,
      date_to: date,
      goal_snapshot: {},
      items: [
        {
          day: 1,
          meals: ['BREAKFAST', 'LUNCH', 'DINNER'].map((meal_type) => ({
            meal_type,
            kcal: 600,
            protein_g: 30,
            carbs_g: 60,
            fat_g: 20,
            weight_g: 300,
          })),
        },
      ],
    };
    let revision: Record<string, unknown> | undefined;
    const diary: Record<string, unknown>[] = [];
    const query = jest.fn(
      (sql: string, params: unknown[]): Promise<unknown[]> => {
        if (sql.includes('FROM meals m JOIN')) return Promise.resolve(diary);
        if (sql.startsWith('SELECT to_char')) return Promise.resolve([]);
        if (sql.startsWith('INSERT INTO nutrition_plan_revisions')) {
          revision = {
            fingerprint: params[3],
            after_plan: JSON.parse(String(params[5])) as unknown,
            applied_at: null,
            expired: false,
          };
          return Promise.resolve([{ id: 'preview', expires_at: 'later' }]);
        }
        if (sql.startsWith('SELECT after_plan'))
          return Promise.resolve(revision ? [revision] : []);
        if (sql.startsWith('SELECT id FROM nutrition_plans'))
          return Promise.resolve(overlapOnApply ? [{ id: 'other-plan' }] : []);
        if (sql.startsWith('UPDATE nutrition_plan_revisions') && revision)
          revision.applied_at = 'now';
        return Promise.resolve([]);
      },
    );
    const manager = {
      query,
      getRepository: () => ({ findOne: () => Promise.resolve(plan) }),
    };
    const repository = {
      manager: {
        transaction: (
          _isolation: string,
          fn: (m: typeof manager) => Promise<unknown>,
        ) => fn(manager),
      },
    };
    const users = {
      getMe: () => Promise.resolve({ profile: { daily_kcal_target: 1800 } }),
    };
    const service = new ReplanService(repository as never, users as never);
    return { service, plan, diary, query, date };
  }

  it('previews without changing plan, then applies once without altering diary', async () => {
    const { service, query, date } = setup();
    const preview = await service.preview('u', 'plan', {
      date,
      from_meal_index: 1,
      strategy: 'KEEP_DAILY_TARGET',
    });
    expect(preview.applied).toBe(false);
    expect(
      query.mock.calls.some(([sql]) =>
        sql.startsWith('UPDATE nutrition_plans'),
      ),
    ).toBe(false);
    expect(await service.apply('u', 'plan', 'preview')).toMatchObject({
      applied: true,
    });
    expect(await service.apply('u', 'plan', 'preview')).toMatchObject({
      already_applied: true,
    });
    expect(
      query.mock.calls.filter(([sql]) =>
        sql.startsWith('UPDATE nutrition_plans'),
      ),
    ).toHaveLength(1);
    expect(
      query.mock.calls.some(
        ([sql]) =>
          sql.startsWith('INSERT INTO meals') ||
          sql.startsWith('UPDATE daily_nutritions'),
      ),
    ).toBe(false);
  });

  it('rejects stale diary snapshots and unauthorized access', async () => {
    const { service, diary, query, date } = setup();
    await service.preview('u', 'plan', {
      date,
      from_meal_index: 1,
      strategy: 'KEEP_DAILY_TARGET',
    });
    diary.push({ date, meal_type: 'BREAKFAST', kcal: 900 });
    await expect(service.apply('u', 'plan', 'preview')).rejects.toThrow(
      'STALE_PREVIEW',
    );
    await expect(
      service.preview('other', 'plan', {
        date,
        from_meal_index: 1,
        strategy: 'KEEP_DAILY_TARGET',
      }),
    ).rejects.toThrow();
    expect(
      query.mock.calls.some(([sql]) =>
        sql.startsWith('UPDATE nutrition_plans'),
      ),
    ).toBe(false);
  });

  it('rejects applying an extension that overlaps another active plan', async () => {
    const { service, query, date } = setup(true);
    await service.preview('u', 'plan', {
      date,
      from_meal_index: 1,
      strategy: 'KEEP_DAILY_TARGET',
    });

    await expect(service.apply('u', 'plan', 'preview')).rejects.toThrow(
      'Khoảng ngày của kế hoạch bị trùng với kế hoạch đang theo',
    );
    expect(
      query.mock.calls.some(([sql]) =>
        sql.startsWith('UPDATE nutrition_plans'),
      ),
    ).toBe(false);
  });
});
