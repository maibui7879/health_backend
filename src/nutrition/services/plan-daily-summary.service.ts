import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Cron } from '@nestjs/schedule';
import { Repository } from 'typeorm';
import { localDate, shiftDate } from '../../common/utils/local-date';
import { NutritionPlan, PlanStatus } from '../entities/nutrition-plan.entity';

type PlanDay = {
  day?: number;
  meals?: unknown[];
  workout?: unknown | unknown[] | null;
};

@Injectable()
export class PlanDailySummaryService {
  private readonly logger = new Logger(PlanDailySummaryService.name);

  constructor(
    @InjectRepository(NutritionPlan)
    private readonly plans: Repository<NutritionPlan>,
  ) {}

  /** Finalize yesterday after the local day has ended. Safe to run repeatedly. */
  @Cron('10 0 * * *', { timeZone: 'Asia/Ho_Chi_Minh' })
  async finalizeYesterday() {
    return this.finalizeDate(shiftDate(localDate(), -1));
  }

  async finalizeDate(date: string) {
    const plans = await this.plans.find({
      where: { is_template: false },
      order: { created_at: 'DESC' },
    });
    let finalized = 0;
    for (const plan of plans) {
      if (date < plan.date_from || date > plan.date_to) continue;
      await this.finalizePlanDate(plan, date);
      finalized += 1;
    }
    return { date, finalized };
  }

  async getSummary(userId: string, planId: string, date: string) {
    const rows = await this.plans.manager.query(
      `SELECT s.* FROM plan_daily_summaries s
       JOIN nutrition_plans p ON p.id=s.plan_id
       WHERE s.plan_id=$1 AND p.user_id=$2 AND s.date=$3`,
      [planId, userId, date],
    );
    return rows[0] ?? null;
  }

  private async finalizePlanDate(plan: NutritionPlan, date: string) {
    const manager = this.plans.manager;
    const day = this.planDay(plan, date);
    if (!day) return;

    await manager.transaction(async (tx) => {
      const existing = await tx.query(
        'SELECT id FROM plan_daily_summaries WHERE plan_id=$1 AND date=$2 FOR UPDATE',
        [plan.id, date],
      );
      if (existing[0]) return;

      const meals = Array.isArray(day.meals) ? day.meals : [];
      let finishedMeals = 0;
      let skippedMeals = 0;
      let inProgressMeals = 0;

      for (let mealIndex = 0; mealIndex < meals.length; mealIndex += 1) {
        const stateRows = await tx.query<{ status: string }[]>(
          'SELECT status FROM plan_meal_states WHERE plan_id=$1 AND date=$2 AND meal_index=$3 FOR UPDATE',
          [plan.id, date, mealIndex],
        );
        if (stateRows[0]?.status === 'FINISHED') {
          finishedMeals += 1;
          continue;
        }
        if (stateRows[0]?.status === 'SKIPPED') {
          skippedMeals += 1;
          continue;
        }

        const logged = await tx.query(
          'SELECT 1 FROM meal_items WHERE plan_id=$1 AND plan_date=$2 AND plan_meal_index=$3 LIMIT 1',
          [plan.id, date, mealIndex],
        );
        const status = logged.length ? 'FINISHED' : 'SKIPPED';
        await tx.query(
          `INSERT INTO plan_meal_states(plan_id,date,meal_index,status,finished_at)
           VALUES ($1,$2,$3,$4,now())
           ON CONFLICT(plan_id,date,meal_index) DO UPDATE SET status=EXCLUDED.status,finished_at=EXCLUDED.finished_at,updated_at=now()`,
          [plan.id, date, mealIndex, status],
        );
        if (status === 'FINISHED') finishedMeals += 1;
        else skippedMeals += 1;
      }

      const workouts = this.workouts(day.workout);
      let completedWorkouts = 0;
      let skippedWorkouts = 0;
      for (let workoutIndex = 0; workoutIndex < workouts.length; workoutIndex += 1) {
        const stateRows = await tx.query<{ status: string }[]>(
          'SELECT status FROM plan_workout_states WHERE plan_id=$1 AND date=$2 AND workout_index=$3 FOR UPDATE',
          [plan.id, date, workoutIndex],
        );
        const status = stateRows[0]?.status;
        if (status === 'COMPLETED') completedWorkouts += 1;
        else if (status === 'SKIPPED') skippedWorkouts += 1;
        else {
          await tx.query(
            `INSERT INTO plan_workout_states(plan_id,date,workout_index,status,skipped_at)
             VALUES ($1,$2,$3,'SKIPPED',now())
             ON CONFLICT(plan_id,date,workout_index) DO UPDATE SET status='SKIPPED',skipped_at=now(),updated_at=now()`,
            [plan.id, date, workoutIndex],
          );
          skippedWorkouts += 1;
        }
      }

      const nutritionRows = await tx.query<{
        total_kcal: number;
        total_burned_kcal: number;
        total_protein: number;
        total_carbs: number;
        total_fat: number;
      }[]>(
        `SELECT total_kcal,total_burned_kcal,total_protein,total_carbs,total_fat
         FROM daily_nutritions WHERE user_id=$1 AND date=$2`,
        [plan.user_id, date],
      );
      const nutrition = nutritionRows[0] ?? {
        total_kcal: 0,
        total_burned_kcal: 0,
        total_protein: 0,
        total_carbs: 0,
        total_fat: 0,
      };
      const plannedKcal = meals.reduce<number>((sum, meal) => sum + this.number((meal as Record<string, unknown>)?.kcal), 0);
      const mealCompletion = meals.length ? Math.round(((finishedMeals + skippedMeals) / meals.length) * 100) : 100;
      const workoutCompletion = workouts.length ? Math.round((completedWorkouts / workouts.length) * 100) : 100;

      await tx.query(
        `INSERT INTO plan_daily_summaries
          (plan_id,date,meal_summary,workout_summary,nutrition_summary)
         VALUES ($1,$2,$3::jsonb,$4::jsonb,$5::jsonb)
         ON CONFLICT(plan_id,date) DO NOTHING`,
        [
          plan.id,
          date,
          JSON.stringify({ planned: meals.length, finished: finishedMeals, skipped: skippedMeals, in_progress: inProgressMeals, completion_percent: mealCompletion }),
          JSON.stringify({ planned: workouts.length, completed: completedWorkouts, skipped: skippedWorkouts, completion_percent: workoutCompletion }),
          JSON.stringify({ planned_kcal: plannedKcal, actual_kcal: this.number(nutrition.total_kcal), burned_kcal: this.number(nutrition.total_burned_kcal), protein_g: this.number(nutrition.total_protein), carbs_g: this.number(nutrition.total_carbs), fat_g: this.number(nutrition.total_fat) }),
        ],
      );
    });
  }

  private planDay(plan: NutritionPlan, date: string) {
    const index = Math.round((Date.parse(date) - Date.parse(plan.date_from)) / 86400000);
    const days = Array.isArray(plan.items) ? (plan.items as PlanDay[]) : [];
    return days.find((entry) => entry.day === index + 1) ?? days[index];
  }

  private workouts(value: unknown) {
    if (!value) return [];
    return Array.isArray(value) ? value : [value];
  }

  private number(value: unknown) {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  }
}
