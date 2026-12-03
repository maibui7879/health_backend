import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { dateRange, localDate } from '../../common/utils/local-date';
import { CheckInPlanDto } from '../dto/check-in-plan.dto';
import { NutritionPlan, PlanStatus } from '../entities/nutrition-plan.entity';
import { Meal, MealType } from '../entities/meal.entity';
import { FinishPlanMealDto, PlanMealKeyDto } from '../dto/finish-plan-meal.dto';
import { normalizeMacros, sumMacros } from '../utils/macros';

export function scalePlanPortion(
  item: Record<string, unknown>,
  weight: number,
) {
  const base = item.weight_g;
  const kcal = item.estimated_kcal ?? item.kcal;
  if (typeof base !== 'number' || !Number.isFinite(base) || base <= 0)
    throw new BadRequestException(
      'PLAN_PORTION_WEIGHT_REQUIRED: Kế hoạch chưa có khối lượng khẩu phần gốc; cần tạo lại hoặc bổ sung khẩu phần trước khi check-in.',
    );
  if (typeof kcal !== 'number' || !Number.isFinite(kcal) || kcal < 0)
    throw new BadRequestException('PLAN_NUTRITION_REQUIRED');
  const macros = normalizeMacros(item);
  if (Object.values(macros).some((value) => value === null))
    throw new BadRequestException(
      'PLAN_NUTRITION_REQUIRED: Thiếu macro của khẩu phần gốc.',
    );
  const scaled = (value: number) =>
    Math.round(((value * weight) / base) * 100) / 100;
  return {
    estimated_kcal: scaled(kcal),
    protein_g: scaled(macros.protein_g!),
    carbs_g: scaled(macros.carbs_g!),
    fat_g: scaled(macros.fat_g!),
  };
}

@Injectable()
export class PlanCheckInService {
  constructor(
    @InjectRepository(NutritionPlan)
    private readonly plans: Repository<NutritionPlan>,
  ) {}

  async mealState(
    userId: string,
    planId: string,
    dto: FinishPlanMealDto | PlanMealKeyDto,
    action: 'read' | 'finish' | 'reopen',
  ) {
    dateRange(dto.date, dto.date);
    if (action !== 'read' && dto.date > localDate())
      throw new BadRequestException('Không thể kết thúc bữa trong tương lai.');
    return this.plans.manager.transaction(async (manager) => {
      const plan = await manager.getRepository(NutritionPlan).findOne({
        where: { id: planId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!plan) throw new NotFoundException('Không tìm thấy kế hoạch.');
      if (plan.user_id !== userId)
        throw new ForbiddenException('Kế hoạch không thuộc người dùng.');
      if (
        plan.is_template ||
        (action !== 'read' && plan.status !== PlanStatus.ACTIVE)
      )
        throw new BadRequestException(
          'Chỉ thay đổi bữa trong kế hoạch đang theo.',
        );
      if (dto.date < plan.date_from || dto.date > plan.date_to)
        throw new BadRequestException('Ngày nằm ngoài kế hoạch.');
      const dayNumber =
        Math.round(
          (Date.parse(dto.date) - Date.parse(plan.date_from)) / 86400000,
        ) + 1;
      const days = plan.items as {
        day?: number;
        meals?: Record<string, unknown>[];
      }[];
      const day =
        days.find((entry) => entry.day === dayNumber) ?? days[dayNumber - 1];
      const meal = day?.meals?.[dto.meal_index];
      if (
        !meal ||
        !Object.values(MealType).includes(meal.meal_type as MealType)
      )
        throw new BadRequestException('Bữa không tồn tại.');
      const portions = (
        Array.isArray(meal.items) ? meal.items : [meal]
      ) as Record<string, unknown>[];
      const key = [planId, dto.date, dto.meal_index];
      const states = await manager.query<
        { status: string; finished_at: string | Date | null }[]
      >(
        'SELECT status, finished_at FROM plan_meal_states WHERE plan_id=$1 AND date=$2 AND meal_index=$3',
        key,
      );
      const logged = await manager.query<
        {
          estimated_kcal: number;
          protein_g: number | null;
          carbs_g: number | null;
          fat_g: number | null;
          plan_item_index: number;
        }[]
      >(
        'SELECT estimated_kcal,protein_g,carbs_g,fat_g,plan_item_index FROM meal_items WHERE plan_id=$1 AND plan_date=$2 AND plan_meal_index=$3',
        key,
      );
      let state = states[0];
      const skip = 'skip' in dto && dto.skip === true;
      if (action === 'finish' && (!state || state.status === 'OPEN')) {
        if (skip && logged.length)
          throw new ConflictException(
            'Bữa đã có món ăn, không thể đánh dấu bỏ bữa.',
          );
        if (!skip && !logged.length)
          throw new BadRequestException(
            'EMPTY_MEAL: Xác nhận skip=true nếu bỏ bữa.',
          );
        const rows = await manager.query<
          { status: string; finished_at: string | Date | null }[]
        >(
          `INSERT INTO plan_meal_states(plan_id,date,meal_index,status,finished_at) VALUES ($1,$2,$3,$4,now()) ON CONFLICT(plan_id,date,meal_index) DO UPDATE SET status=EXCLUDED.status,finished_at=EXCLUDED.finished_at,updated_at=now() RETURNING status,finished_at`,
          [...key, skip ? 'SKIPPED' : 'FINISHED'],
        );
        state = rows[0];
      } else if (action === 'reopen') {
        const rows = await manager.query<
          { status: string; finished_at: string | Date | null }[]
        >(
          `INSERT INTO plan_meal_states(plan_id,date,meal_index,status) VALUES ($1,$2,$3,'OPEN') ON CONFLICT(plan_id,date,meal_index) DO UPDATE SET status='OPEN',finished_at=NULL,updated_at=now() RETURNING status,finished_at`,
          key,
        );
        state = rows[0];
      }
      const terminal =
        state?.status === 'FINISHED' || state?.status === 'SKIPPED';
      const checked = new Set(logged.map((item) => item.plan_item_index));
      const macroSummary = (items: Record<string, unknown>[]) => {
        const totals = sumMacros(items.map(normalizeMacros));
        return {
          protein_g: totals.total_protein_g,
          carbs_g: totals.total_carbs_g,
          fat_g: totals.total_fat_g,
          macros_complete: totals.macros_complete,
        };
      };
      const kcal = portions.map((item) => item.estimated_kcal ?? item.kcal);
      return {
        plan_id: planId,
        date: dto.date,
        meal_index: dto.meal_index,
        meal_type: meal.meal_type,
        status: terminal
          ? state.status
          : logged.length
            ? 'IN_PROGRESS'
            : 'NOT_STARTED',
        finished_at: state?.finished_at ?? null,
        summary: {
          planned_items: portions.length,
          checked_in_items: checked.size,
          not_eaten_items: terminal
            ? portions.filter((_, i) => !checked.has(i)).length
            : 0,
          pending_items: terminal
            ? 0
            : portions.filter((_, i) => !checked.has(i)).length,
        },
        planned: {
          kcal: kcal.every(
            (value) =>
              typeof value === 'number' && Number.isFinite(value) && value >= 0,
          )
            ? kcal.reduce<number>((sum, value) => sum + Number(value), 0)
            : null,
          ...macroSummary(portions),
        },
        actual: {
          kcal:
            Math.round(
              logged.reduce(
                (sum, item) => sum + Number(item.estimated_kcal),
                0,
              ) * 100,
            ) / 100,
          ...macroSummary(logged),
        },
        can_reopen: terminal && plan.status === PlanStatus.ACTIVE,
      };
    });
  }

  async checkIn(userId: string, planId: string, dto: CheckInPlanDto) {
    dateRange(dto.date, dto.date);
    if (dto.date > localDate())
      throw new BadRequestException('Không thể check-in ngày tương lai.');
    return this.plans.manager.transaction(async (manager) => {
      const plan = await manager.getRepository(NutritionPlan).findOne({
        where: { id: planId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!plan) throw new NotFoundException('Không tìm thấy kế hoạch.');
      if (plan.user_id !== userId)
        throw new ForbiddenException('Kế hoạch không thuộc người dùng.');
      if (plan.status !== PlanStatus.ACTIVE || plan.is_template)
        throw new BadRequestException('Chỉ check-in kế hoạch đang theo.');
      if (dto.date < plan.date_from || dto.date > plan.date_to)
        throw new BadRequestException('Ngày nằm ngoài kế hoạch.');
      const dayNumber =
        Math.round(
          (Date.parse(dto.date) - Date.parse(plan.date_from)) / 86400000,
        ) + 1;
      const days = plan.items as {
        day?: number;
        meals?: Record<string, unknown>[];
      }[];
      const day =
        days.find((entry) => entry.day === dayNumber) ?? days[dayNumber - 1];
      const meal = day?.meals?.[dto.meal_index];
      if (
        !meal ||
        !Object.values(MealType).includes(meal.meal_type as MealType)
      )
        throw new BadRequestException('Bữa không tồn tại.');
      const state = await manager.query<{ status: string }[]>(
        'SELECT status FROM plan_meal_states WHERE plan_id=$1 AND date=$2 AND meal_index=$3',
        [planId, dto.date, dto.meal_index],
      );
      if (state[0] && state[0].status !== 'OPEN')
        throw new ConflictException(
          'MEAL_CLOSED: Mở lại bữa trước khi check-in thêm.',
        );
      const itemIndex = dto.item_index ?? 0;
      if (!Array.isArray(meal.items) && itemIndex !== 0)
        throw new BadRequestException('Món không tồn tại.');
      const item = (
        Array.isArray(meal.items) ? meal.items[itemIndex] : meal
      ) as Record<string, unknown> | undefined;
      if (!item) throw new BadRequestException('Món không tồn tại.');
      const name = item.food_name_vi ?? item.suggestion;
      if (typeof name !== 'string' || !name.trim())
        throw new BadRequestException('Món không có tên.');
      const nutrition = scalePlanPortion(item, dto.weight_g);
      // Serialize daily total writes across check-ins from different plans.
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        `nutrition:${userId}:${dto.date}`,
      ]);
      const duplicates = await manager.query<{ id: string }[]>(
        'SELECT id FROM meal_items WHERE plan_id=$1 AND plan_date=$2 AND plan_meal_index=$3 AND plan_item_index=$4',
        [planId, dto.date, dto.meal_index, itemIndex],
      );
      if (duplicates.length)
        throw new ConflictException('Món này đã được check-in.');
      await manager.query(
        'INSERT INTO daily_nutritions(user_id,date,total_kcal) VALUES ($1,$2,0) ON CONFLICT (user_id,date) DO NOTHING',
        [userId, dto.date],
      );
      const daily = await manager.query<{ id: string }[]>(
        'SELECT id FROM daily_nutritions WHERE user_id=$1 AND date=$2 FOR UPDATE',
        [userId, dto.date],
      );
      const warnings = Array.isArray(item.warnings)
        ? item.warnings.filter((w): w is string => typeof w === 'string')
        : [];
      const safe =
        item.is_allergen !== true &&
        item.is_safe_for_user !== false &&
        warnings.length === 0;
      const rows = await manager.query<{ id: string }[]>(
        'INSERT INTO meals(daily_nutrition_id,meal_type,meal_kcal,is_safe) VALUES ($1,$2,$3,$4) RETURNING id',
        [daily[0].id, meal.meal_type, nutrition.estimated_kcal, safe],
      );
      await manager.query(
        `INSERT INTO meal_items(meal_id,food_name_vi,food_name_en,estimated_kcal,protein_g,carbs_g,fat_g,is_allergen,warnings,weight_g,plan_id,plan_date,plan_meal_index,plan_item_index)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,$14)`,
        [
          rows[0].id,
          name,
          typeof item.food_name_en === 'string' ? item.food_name_en : '',
          nutrition.estimated_kcal,
          nutrition.protein_g,
          nutrition.carbs_g,
          nutrition.fat_g,
          item.is_allergen === true,
          JSON.stringify(warnings),
          dto.weight_g,
          planId,
          dto.date,
          dto.meal_index,
          itemIndex,
        ],
      );
      await manager.query(
        'UPDATE daily_nutritions SET total_kcal=total_kcal+$2, updated_at=now() WHERE id=$1',
        [daily[0].id, nutrition.estimated_kcal],
      );
      return {
        checked_in: true,
        nutrition_source: 'PLAN_PORTION_ESTIMATE',
        meal: await manager
          .getRepository(Meal)
          .findOne({ where: { id: rows[0].id }, relations: { items: true } }),
      };
    });
  }
}
