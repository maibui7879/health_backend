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
import { applyPlanSchedule } from '../utils/plan-schedule';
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

  async suggest(userId: string, dto: SuggestPlanRequestDto) {
    const user = await this.usersService.getMe(userId);
    const profile = (user.profile ?? {}) as Partial<UserProfile>;
    const userAllergies =
      user.allergies?.map((allergy) => allergy.allergen_name) ?? [];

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
        mealTimes: user.setting?.meal_times ?? null,
        schedulePreferences: user.setting?.schedule_preferences ?? null,
        tasteContext: [
          explicitFoodPreferenceContext(user.food_preferences),
          await this.insights.tasteContextBlock(userId),
        ]
          .filter(Boolean)
          .join('\n'),
      })
      .catch((): Record<string, unknown> =>
        fallbackPlan({
          dailyKcalTarget: Number(profile.daily_kcal_target ?? 1800),
          durationDays: calendar.duration_days,
          dietType: profile.diet_type ?? 'STANDARD',
          userAllergies,
        }),
      );
    const plan = await this.aiService.attachWorkoutTemplates(
      rawPlan,
      profile.goal_type ?? 'MAINTAIN',
    );
    const planDays = plan.days;
    if (!Array.isArray(planDays) || !planDays.every(isRecord)) {
      throw new Error('AI plan response has invalid days.');
    }
    const scheduledDays = applyPlanSchedule(planDays, {
      startDate: calendar.start_date,
      mealTimes: user.setting?.meal_times ?? null,
      preferences: user.setting?.schedule_preferences ?? null,
    }) as Record<string, unknown>[];
    const scheduledPlan = {
      ...plan,
      days: scheduledDays,
    };

    return {
      success: true,
      message: this.i18n.t('ai.planOk'),
      data: {
        ...scheduledPlan,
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
