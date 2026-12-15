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
import { CheckInPlanWorkoutDto } from '../dto/check-in-plan-workout.dto';
import { NutritionPlan, PlanStatus } from '../entities/nutrition-plan.entity';
import { Meal, MealType } from '../entities/meal.entity';
import { FinishPlanMealDto, PlanMealKeyDto } from '../dto/finish-plan-meal.dto';
import { normalizeMacros, sumMacros } from '../utils/macros';
import { Cron } from '@nestjs/schedule';
import { ActivityType } from '../../workout/entities/workout.entity';
import { shiftDate } from '../../common/utils/local-date';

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

  async checkInWorkout(userId: string, planId: string, dto: CheckInPlanWorkoutDto) {
    return this.updateWorkoutState(userId, planId, dto, 'complete');
  }

  async reopenWorkout(userId: string, planId: string, dto: CheckInPlanWorkoutDto) {
    return this.updateWorkoutState(userId, planId, dto, 'reopen');
  }

  async workoutState(userId: string, planId: string, dto: CheckInPlanWorkoutDto) {
    dateRange(dto.date, dto.date);
    return this.plans.manager.transaction(async (manager) => {
      const { plan, workout } = await this.getPlanWorkout(manager, userId, planId, dto);
      let rows = await manager.query<{ status: string; workout_id: string | null; completed_at: Date | null; skipped_at: Date | null }[]>(
        'SELECT status,workout_id,completed_at,skipped_at FROM plan_workout_states WHERE plan_id=$1 AND date=$2 AND workout_index=$3',
        [planId, dto.date, dto.workout_index],
      );
      if (!rows[0] && dto.date < localDate()) {
        await manager.query(
          `INSERT INTO plan_workout_states(plan_id,date,workout_index,status,skipped_at)
           VALUES ($1,$2,$3,'SKIPPED',now()) ON CONFLICT DO NOTHING`,
          [planId, dto.date, dto.workout_index],
        );
        rows = await manager.query(
          'SELECT status,workout_id,completed_at,skipped_at FROM plan_workout_states WHERE plan_id=$1 AND date=$2 AND workout_index=$3',
          [planId, dto.date, dto.workout_index],
        );
      }
      return {
        plan_id: plan.id,
        date: dto.date,
        workout_index: dto.workout_index,
        workout,
        status: rows[0]?.status ?? 'PLANNED',
        workout_id: rows[0]?.workout_id ?? null,
        completed_at: rows[0]?.completed_at ?? null,
        skipped_at: rows[0]?.skipped_at ?? null,
      };
    });
  }

  private async updateWorkoutState(
    userId: string,
    planId: string,
    dto: CheckInPlanWorkoutDto,
    action: 'complete' | 'reopen',
  ) {
    dateRange(dto.date, dto.date);
    if (dto.date > localDate())
      throw new BadRequestException('Không thể cập nhật workout trong ngày tương lai.');
    return this.plans.manager.transaction(async (manager) => {
      const { plan, workout } = await this.getPlanWorkout(manager, userId, planId, dto);
      if (plan.status !== PlanStatus.ACTIVE || plan.is_template)
        throw new BadRequestException('Chỉ cập nhật workout trong kế hoạch đang theo.');
      const key = [planId, dto.date, dto.workout_index];
      const states = await manager.query<{ status: string; workout_id: string | null }[]>(
        'SELECT status,workout_id FROM plan_workout_states WHERE plan_id=$1 AND date=$2 AND workout_index=$3 FOR UPDATE',
        key,
      );
      let state = states[0];
      if (!state && dto.date < localDate()) {
        await manager.query(
          `INSERT INTO plan_workout_states(plan_id,date,workout_index,status,skipped_at)
           VALUES ($1,$2,$3,'SKIPPED',now()) ON CONFLICT DO NOTHING`,
          key,
        );
        state = (await manager.query<{ status: string; workout_id: string | null }[]>(
          'SELECT status,workout_id FROM plan_workout_states WHERE plan_id=$1 AND date=$2 AND workout_index=$3',
          key,
        ))[0];
      }
      if (action === 'reopen') {
        if (!state || state.status === 'PLANNED') return { plan_id: planId, date: dto.date, workout_index: dto.workout_index, status: 'PLANNED', workout_id: null };
        if (state.workout_id) {
          await this.removeWorkoutLog(manager, userId, state.workout_id);
        }
        const rows = await manager.query<{ status: string; workout_id: string | null }[]>(
          `INSERT INTO plan_workout_states(plan_id,date,workout_index,status,workout_id,completed_at,skipped_at)
           VALUES ($1,$2,$3,'PLANNED',NULL,NULL,NULL)
           ON CONFLICT(plan_id,date,workout_index) DO UPDATE SET status='PLANNED',workout_id=NULL,completed_at=NULL,skipped_at=NULL,updated_at=now()
           RETURNING status,workout_id`,
          key,
        );
        return { plan_id: planId, date: dto.date, workout_index: dto.workout_index, status: rows[0].status, workout_id: null };
      }
      if (state?.status === 'COMPLETED')
        return { plan_id: planId, date: dto.date, workout_index: dto.workout_index, status: state.status, workout_id: state.workout_id };
      if (state?.status === 'SKIPPED')
        throw new ConflictException('WORKOUT_CLOSED: Mở lại workout trước khi check-in lại.');

      const duration = dto.duration_minutes ?? this.number(workout.duration_minutes, 30);
      const burned = dto.burned_kcal ?? this.number(workout.burned_kcal ?? workout.estimated_burned_kcal, Math.round(duration * 5));
      const activityType = this.activityType(workout.activity_type ?? workout.activity);
      const templateId =
        typeof workout.template_id === 'string' && workout.template_id.trim()
          ? workout.template_id
          : null;
      await manager.query('INSERT INTO daily_nutritions(user_id,date,total_kcal,total_burned_kcal) VALUES ($1,$2,0,0) ON CONFLICT (user_id,date) DO NOTHING', [userId, dto.date]);
      const rows = await manager.query<{ id: string }[]>(
        `INSERT INTO workouts(user_id,activity_type,duration_minutes,burned_kcal,date,media_url,media_type,media_viewed_at,template_id)
         VALUES ($1,$2,$3,$4,$5,NULL,NULL,NULL,$6) RETURNING id`,
        [userId, activityType, duration, burned, dto.date, templateId],
      );
      await manager.query('UPDATE daily_nutritions SET total_burned_kcal=total_burned_kcal+$2,updated_at=now() WHERE user_id=$1 AND date=$3', [userId, burned, dto.date]);
      const stateRows = await manager.query<{ status: string; workout_id: string }[]>(
        `INSERT INTO plan_workout_states(plan_id,date,workout_index,status,workout_id,completed_at)
         VALUES ($1,$2,$3,'COMPLETED',$4,now())
         ON CONFLICT(plan_id,date,workout_index) DO UPDATE SET status='COMPLETED',workout_id=EXCLUDED.workout_id,completed_at=now(),skipped_at=NULL,updated_at=now()
         RETURNING status,workout_id`,
        [...key, rows[0].id],
      );
      return { plan_id: planId, date: dto.date, workout_index: dto.workout_index, status: stateRows[0].status, workout_id: stateRows[0].workout_id, duration_minutes: duration, burned_kcal: burned, activity_type: activityType, template_id: templateId };
    });
  }

  private async getPlanWorkout(manager: any, userId: string, planId: string, dto: CheckInPlanWorkoutDto) {
    const plan = await manager.getRepository(NutritionPlan).findOne({ where: { id: planId }, lock: { mode: 'pessimistic_write' } });
    if (!plan) throw new NotFoundException('Không tìm thấy kế hoạch.');
    if (plan.user_id !== userId) throw new ForbiddenException('Kế hoạch không thuộc người dùng.');
    if (dto.date < plan.date_from || dto.date > plan.date_to) throw new BadRequestException('Ngày nằm ngoài kế hoạch.');
    const dayNumber = Math.round((Date.parse(dto.date) - Date.parse(plan.date_from)) / 86400000) + 1;
    const days = plan.items as { day?: number; workout?: Record<string, unknown> | Record<string, unknown>[] | null }[];
    const day = days.find((entry) => entry.day === dayNumber) ?? days[dayNumber - 1];
    const workoutValue = day?.workout;
    const workout = Array.isArray(workoutValue) ? workoutValue[dto.workout_index] : dto.workout_index === 0 ? workoutValue : undefined;
    if (!workout) throw new BadRequestException('Workout không tồn tại trong ngày này.');
    return { plan, workout };
  }

  @Cron('5 0 * * *', { timeZone: 'Asia/Ho_Chi_Minh' })
  async settleOverdueWorkoutCheckIns() {
    const today = localDate();
    const plans = await this.plans.find({ where: { status: PlanStatus.ACTIVE, is_template: false } });
    let skipped = 0;
    for (const plan of plans) {
      const days = plan.items as { day?: number; workout?: unknown }[];
      for (let index = 0; index < days.length; index += 1) {
        const workoutValue = days[index].workout;
        if (!workoutValue) continue;
        const date = shiftDate(plan.date_from, (days[index].day ?? index + 1) - 1);
        if (date >= today) continue;
        const count = Array.isArray(workoutValue) ? workoutValue.length : 1;
        for (let workoutIndex = 0; workoutIndex < count; workoutIndex += 1) {
          const result = await this.plans.manager.query(
            `INSERT INTO plan_workout_states(plan_id,date,workout_index,status,skipped_at)
             VALUES ($1,$2,$3,'SKIPPED',now())
             ON CONFLICT(plan_id,date,workout_index) DO NOTHING`,
            [plan.id, date, workoutIndex],
          );
          skipped += result.rowCount ?? 0;
        }
      }
    }
    return { skipped };
  }

  private number(value: unknown, fallback: number) {
    const result = Number(value);
    return Number.isFinite(result) && result >= 0 ? result : fallback;
  }

  private activityType(value: unknown): ActivityType {
    const text = String(value ?? '').toUpperCase();
    if (Object.values(ActivityType).includes(text as ActivityType)) return text as ActivityType;
    if (text.includes('RUN') || text.includes('CHẠY')) return ActivityType.RUNNING;
    if (text.includes('CYCL') || text.includes('ĐẠP')) return ActivityType.CYCLING;
    if (text.includes('WEIGHT') || text.includes('STRENGTH') || text.includes('TẠ')) return ActivityType.WEIGHT_LIFTING;
    if (text.includes('YOGA')) return ActivityType.YOGA;
    if (text.includes('SWIM') || text.includes('BƠI')) return ActivityType.SWIMMING;
    return ActivityType.CARDIO;
  }

  private async removeWorkoutLog(manager: any, userId: string, workoutId: string) {
    const rows = await manager.query('DELETE FROM workouts WHERE id=$1 AND user_id=$2 RETURNING burned_kcal,date', [workoutId, userId]) as { burned_kcal: number; date: string }[];
    if (rows.length) await manager.query('UPDATE daily_nutritions SET total_burned_kcal=GREATEST(0,total_burned_kcal-$1),updated_at=now() WHERE user_id=$2 AND date=$3', [rows[0].burned_kcal, userId, rows[0].date]);
  }
}
