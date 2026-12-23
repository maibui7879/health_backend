import { Injectable } from '@nestjs/common';
import { shiftDate } from '../../common/utils/local-date';
import { LocalizationService } from '../../i18n/services/localization.service';
import { InsightsService } from '../../insights/services/insights.service';
import { NutritionService } from '../../nutrition/services/nutrition.service';
import { fallbackPlan } from '../../nutrition/utils/menu-fallback';
import type { UserProfile } from '../../users/entities/user-profile.entity';
import { UsersService } from '../../users/services/users.service';
import { SuggestPlanRequestDto } from '../dto/suggest-plan-request.dto';
import { AiService } from './ai.service';
import {
  applyPlanSchedule,
  type SchedulePreferences,
} from '../utils/plan-schedule';
import { planCalendar } from '../utils/menu-calendar';
import { explicitFoodPreferenceContext } from '../utils/food-preferences';

@Injectable()
export class AiPlanSuggestionService {
  constructor(
    private readonly aiService: AiService,
    private readonly usersService: UsersService,
    private readonly nutritionService: NutritionService,
    private readonly i18n: LocalizationService,
    private readonly insights: InsightsService,
  ) {}

  async suggest(
    userId: string,
    dto: SuggestPlanRequestDto,
    userRequest?: string,
  ) {
    const user = await this.usersService.getMe(userId);
    const profile = (user.profile ?? {}) as Partial<UserProfile>;
    const userAllergies =
      user.allergies?.map((allergy) => allergy.allergen_name) ?? [];
    const mealTimes = toMealTimes(user.setting?.meal_times);
    const schedulePreferences = toSchedulePreferences(
      user.setting?.schedule_preferences,
    );

    let macroProtein: number | undefined;
    let macroCarbs: number | undefined;
    let macroFat: number | undefined;
    try {
      const targets = await this.nutritionService.getMacroTargets(userId);
      macroProtein = targets.target_protein_g || undefined;
      macroCarbs = targets.target_carbs_g || undefined;
      macroFat = targets.target_fat_g || undefined;
    } catch {
      // The profile may not contain enough information to calculate macro targets.
    }

    let age: number | undefined;
    if (profile.date_of_birth) {
      const dob = new Date(profile.date_of_birth);
      if (!Number.isNaN(dob.getTime())) {
        age = new Date().getFullYear() - dob.getFullYear();
      }
    }

    const calendar = planCalendar(dto);
    const rawPlan: Record<string, unknown> = await this.aiService
      .suggestPlan({
        userAllergies,
        dietType: profile.diet_type ?? 'STANDARD',
        goalType: profile.goal_type ?? 'MAINTAIN',
        age,
        gender: profile.gender,
        heightCm: Number(profile.height_cm) || undefined,
        weightKg: Number(profile.current_weight_kg) || undefined,
        activityLevel: profile.activity_level,
        dailyKcalTarget: Number(profile.daily_kcal_target ?? 1800) || 1800,
        macroProteinG: macroProtein,
        macroCarbsG: macroCarbs,
        macroFatG: macroFat,
        durationDays: calendar.duration_days,
        startDate: calendar.start_date,
        mealTimes,
        schedulePreferences,
        tasteContext: [
          explicitFoodPreferenceContext(user.food_preferences),
          await this.insights.tasteContextBlock(userId),
          userRequest?.trim()
            ? `Yêu cầu cụ thể của người dùng: ${JSON.stringify(userRequest.trim())}`
            : '',
        ]
          .filter(Boolean)
          .join('\n'),
      })
      .catch(
        () =>
          fallbackPlan({
            dailyKcalTarget: Number(profile.daily_kcal_target ?? 1800),
            durationDays: calendar.duration_days,
            dietType: profile.diet_type ?? 'STANDARD',
            userAllergies,
          }) as Record<string, unknown>,
      );
    const plan = await this.aiService.attachWorkoutTemplates(
      rawPlan,
      profile.goal_type ?? 'MAINTAIN',
    );
    const planDays = toRecordArray(plan.days);
    if (!planDays) {
      throw new Error('AI plan response has invalid days.');
    }
    const scheduledDays = toRecordArray(
      applyPlanSchedule(planDays, {
        startDate: calendar.start_date,
        mealTimes,
        preferences: schedulePreferences,
      }),
    );
    if (!scheduledDays) {
      throw new Error('AI plan schedule has invalid days.');
    }

    return {
      success: true,
      message: this.i18n.t('ai.planOk'),
      data: {
        ...plan,
        ...calendar,
        days: scheduledDays.map((day, index) => ({
          ...day,
          day: index + 1,
          date: shiftDate(calendar.start_date, index),
        })),
      },
    };
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function toRecordArray(value: unknown): Record<string, unknown>[] | null {
  if (!Array.isArray(value)) return null;
  const records: Record<string, unknown>[] = [];
  for (const item of value) {
    if (!isRecord(item)) return null;
    records.push(item);
  }
  return records;
}

function toMealTimes(value: unknown): Record<string, string> | null {
  if (!isRecord(value)) return null;
  const mealTimes: Record<string, string> = {};
  for (const [meal, time] of Object.entries(value)) {
    if (typeof time === 'string') mealTimes[meal] = time;
  }
  return mealTimes;
}

function toSchedulePreferences(value: unknown): SchedulePreferences | null {
  if (!isRecord(value)) return null;
  const preferences: SchedulePreferences = {};
  for (const key of ['wake_time', 'sleep_time'] as const) {
    if (typeof value[key] === 'string') preferences[key] = value[key];
  }
  for (const key of ['work_start_time', 'work_end_time'] as const) {
    if (typeof value[key] === 'string' || value[key] === null) {
      preferences[key] = value[key];
    }
  }
  if (Array.isArray(value.work_days)) {
    const workDays: number[] = [];
    let validWorkDays = true;
    for (const day of value.work_days) {
      if (typeof day !== 'number') {
        validWorkDays = false;
        break;
      }
      workDays.push(day);
    }
    if (validWorkDays) preferences.work_days = workDays;
  }
  const workoutPreference = value.workout_preference;
  if (
    workoutPreference === 'AUTO' ||
    workoutPreference === 'BEFORE_WORK' ||
    workoutPreference === 'LUNCH' ||
    workoutPreference === 'AFTER_WORK' ||
    workoutPreference === 'EVENING'
  ) {
    preferences.workout_preference = workoutPreference;
  }
  return preferences;
}
