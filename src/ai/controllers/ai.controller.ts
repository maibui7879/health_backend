import { localDate, dateRange, shiftDate } from '../../common/utils/local-date';
import { planCalendar, groupMenu } from '../utils/menu-calendar';
import {
  BadRequestException,
  Body,
  Controller,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { FileInterceptor } from '@nestjs/platform-express';
import type { FileFilterCallback } from 'multer';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import {
  LocalizationService,
  t,
} from '../../i18n/services/localization.service';
import { InsightsService } from '../../insights/services/insights.service';
import { NutritionPlansService } from '../../nutrition/services/plans.service';
import { UsersService } from '../../users/services/users.service';
import { NutritionService } from '../../nutrition/services/nutrition.service';
import { AnalyzeFoodRequestDto } from '../dto/analyze-food-request.dto';
import { AnalyzeFoodResponseDto } from '../dto/analyze-food-response.dto';
import { SuggestMenuRequestDto } from '../dto/suggest-menu-request.dto';
import { SuggestMenuResponseDto } from '../dto/suggest-menu-response.dto';
import { SuggestPlanRequestDto } from '../dto/suggest-plan-request.dto';
import { SuggestPlanResponseDto } from '../dto/suggest-plan-response.dto';
import { ReviewDayDto } from '../dto/review-day.dto';
import { AiService } from '../services/ai.service';
import {
  fallbackMenu,
  fallbackPlan,
} from '../../nutrition/utils/menu-fallback';
import { UserProfile } from '../../users/entities/user-profile.entity';
import { applyPlanSchedule } from '../utils/plan-schedule';

function explicitFoodPreferenceContext(
  preferences: Array<{ food_name_vi?: string | null; preference?: string }> = [],
): string {
  const liked = preferences
    .filter((item) => item.preference === 'LIKE' && item.food_name_vi?.trim())
    .map((item) => item.food_name_vi!.trim())
    .slice(0, 20);
  const disliked = preferences
    .filter((item) => item.preference === 'DISLIKE' && item.food_name_vi?.trim())
    .map((item) => item.food_name_vi!.trim())
    .slice(0, 20);
  const parts = [
    liked.length ? `Explicitly liked foods: ${liked.join(', ')}.` : '',
    disliked.length
      ? `Explicitly disliked foods: ${disliked.join(', ')}.`
      : '',
  ].filter(Boolean);
  return parts.length
    ? `Explicit profile food preferences (soft signal only; never override allergies; use at most one liked-food reference per day and prioritize variety): ${parts.join(' ')}`
    : '';
}

@ApiTags('AI')
@ApiBearerAuth()
@Controller('ai')
export class AiController {
  constructor(
    private readonly aiService: AiService,
    private readonly usersService: UsersService,
    private readonly nutritionService: NutritionService,
    private readonly plansService: NutritionPlansService,
    private readonly i18n: LocalizationService,
    private readonly insights: InsightsService,
  ) {}

  @Post('analyze-food')
  @UseGuards(AuthGuard('jwt-access'))
  @ApiOperation({ summary: 'Phân tích món ăn từ hình ảnh (AI Groq)' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: AnalyzeFoodRequestDto })
  @ApiResponse({
    status: 200,
    description: 'Thành công',
    type: AnalyzeFoodResponseDto,
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 },
      fileFilter: (
        _request: Express.Request,
        file: Express.Multer.File,
        callback: FileFilterCallback,
      ) => {
        if (!file.mimetype.match(/\/(jpg|jpeg|png|webp)$/i)) {
          return callback(new Error(t('ai.imageTypeOnly')));
        }
        callback(null, true);
      },
    }),
  )
  async analyzeFood(
    @CurrentUser('sub') userId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: AnalyzeFoodRequestDto,
  ) {
    if (!file) {
      throw new BadRequestException(this.i18n.t('ai.imageRequired'));
    }

    const user = await this.usersService.getMe(userId);
    const userAllergies =
      user.allergies?.map((allergy) => allergy.allergen_name) ?? [];
    const dietType = user.profile?.diet_type ?? 'STANDARD';

    const aiResult = await this.aiService.analyzeFoodImage(
      file.buffer,
      file.mimetype,
      userAllergies,
      dietType,
      body.weight_g,
      body.additional_info,
    );

    return {
      success: true,
      message: this.i18n.t('ai.analyzeOk'),
      data: aiResult,
    };
  }

  @Post('suggest-menu')
  @UseGuards(AuthGuard('jwt-access'))
  @ApiOperation({ summary: 'Gợi ý thực đơn bằng AI theo hồ sơ người dùng' })
  @ApiBody({ type: SuggestMenuRequestDto })
  @ApiResponse({
    status: 201,
    description: 'Thành công',
    type: SuggestMenuResponseDto,
  })
  async suggestMenu(
    @CurrentUser('sub') userId: string,
    @Body() dto: SuggestMenuRequestDto,
  ) {
    const user = await this.usersService.getMe(userId);
    const userAllergies =
      user.allergies?.map((allergy) => allergy.allergen_name) ?? [];
    const profile = user.profile ?? ({} as Record<string, any>);
    const dietType = profile.diet_type ?? 'STANDARD';
    const dailyTarget = Number(profile.daily_kcal_target ?? 1800) || 1800;

    const today = dto.date ?? localDate();
    dateRange(today, today);
    const dashboard = await this.nutritionService
      .getDailyDashboard(userId, today)
      .catch(() => null);
    const consumedKcal = Number(dashboard?.total_kcal ?? 0) || 0;

    let macroProtein: number | undefined;
    let macroCarbs: number | undefined;
    let macroFat: number | undefined;
    try {
      const targets = (await this.nutritionService.getMacroTargets(
        userId,
      )) as Record<string, any>;
      macroProtein = Number(targets.target_protein_g) || undefined;
      macroCarbs = Number(targets.target_carbs_g) || undefined;
      macroFat = Number(targets.target_fat_g) || undefined;
    } catch {
      // hồ sơ chưa đủ để tính macro — AI gợi ý theo kcal
    }

    let age: number | undefined;
    if (profile.date_of_birth) {
      const dob = new Date(profile.date_of_birth);
      if (!Number.isNaN(dob.getTime())) {
        age = new Date().getFullYear() - dob.getFullYear();
      }
    }

    const remainingKcal = Math.max(0, dailyTarget - consumedKcal);
    const kcalTarget =
      dto.kcal_target ??
      (dto.meal_type ? Math.round(dailyTarget / 3) : dailyTarget);

    const menu = await this.aiService
      .suggestMenu({
        userAllergies,
        dietType,
        kcalTarget,
        mealType: dto.meal_type,
        goalType: profile.goal_type ?? 'MAINTAIN',
        age,
        gender: profile.gender,
        weightKg: Number(profile.current_weight_kg) || undefined,
        consumedKcal,
        consumedMacros: dashboard
          ? {
              protein_g: dashboard.total_protein_g,
              carbs_g: dashboard.total_carbs_g,
              fat_g: dashboard.total_fat_g,
            }
          : undefined,
        remainingKcal,
        macroProteinG: macroProtein,
        macroCarbsG: macroCarbs,
        macroFatG: macroFat,
        note: dto.note,
        tasteContext: [
          explicitFoodPreferenceContext(user.food_preferences),
          await this.insights.tasteContextBlock(userId),
        ].filter(Boolean).join('\n'),
      })
      .catch(() =>
        fallbackMenu({
          kcalTarget,
          mealType: dto.meal_type,
          dietType,
          userAllergies,
        }),
      );

    return {
      success: true,
      message: this.i18n.t('ai.menuOk'),
      data: {
        ...menu,
        date: today,
        meal_type: dto.meal_type ?? null,
        meals: groupMenu(
          menu.items as Record<string, unknown>[],
          dto.meal_type,
        ),
      },
    };
  }

  @Post('suggest-plan')
  @UseGuards(AuthGuard('jwt-access'))
  @ApiOperation({ summary: 'Gợi ý kế hoạch ăn uống + luyện tập theo ngày' })
  @ApiBody({ type: SuggestPlanRequestDto })
  @ApiResponse({
    status: 201,
    description: 'Thành công',
    type: SuggestPlanResponseDto,
  })
  async suggestPlan(
    @CurrentUser('sub') userId: string,
    @Body() dto: SuggestPlanRequestDto,
  ) {
    const user = await this.usersService.getMe(userId);
    const profile = (user.profile ?? {}) as Partial<UserProfile>;
    const userAllergies =
      user.allergies?.map((allergy) => allergy.allergen_name) ?? [];

    let macroProtein: number | undefined;
    let macroCarbs: number | undefined;
    let macroFat: number | undefined;
    try {
      const targets = (await this.nutritionService.getMacroTargets(
        userId,
      )) as Record<string, any>;
      macroProtein = Number(targets.target_protein_g) || undefined;
      macroCarbs = Number(targets.target_carbs_g) || undefined;
      macroFat = Number(targets.target_fat_g) || undefined;
    } catch {
      // hồ sơ chưa đủ để tính macro
    }

    let age: number | undefined;
    if (profile.date_of_birth) {
      const dob = new Date(profile.date_of_birth);
      if (!Number.isNaN(dob.getTime())) {
        age = new Date().getFullYear() - dob.getFullYear();
      }
    }

    const calendar = planCalendar(dto);
    const rawPlan = await this.aiService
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
        ].filter(Boolean).join('\n'),
      })
      .catch(() =>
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
    const scheduledPlan = {
      ...plan,
      days: applyPlanSchedule(plan.days as Record<string, any>[], {
        startDate: calendar.start_date,
        mealTimes: user.setting?.meal_times ?? null,
        preferences: user.setting?.schedule_preferences ?? null,
      }),
    };

    return {
      success: true,
      message: this.i18n.t('ai.planOk'),
      data: {
        ...scheduledPlan,
        ...calendar,
        days: (scheduledPlan.days as Record<string, unknown>[]).map((day, index) => ({
          ...day,
          day: index + 1,
          date: shiftDate(calendar.start_date, index),
        })),
      },
    };
  }

  @Post('review-day')
  @UseGuards(AuthGuard('jwt-access'))
  @ApiOperation({ summary: 'AI nhận xét ngày ăn/tập thực tế so với plan' })
  @ApiBody({ type: ReviewDayDto })
  @ApiResponse({ status: 201, description: 'Thành công' })
  async reviewDay(
    @CurrentUser('sub') userId: string,
    @Body() dto: ReviewDayDto,
  ) {
    const adherence = await this.plansService.adherence(
      userId,
      dto.date,
      dto.plan_id,
    );
    const user = await this.usersService.getMe(userId);
    const profile = (user.profile ?? {}) as unknown as Record<string, unknown>;
    const userAllergies =
      user.allergies?.map((allergy) => allergy.allergen_name) ?? [];
    const lang = this.i18n.lang();

    const review = await this.aiService.reviewDay({
      userName:
        (profile.full_name as string | undefined) ?? user.email ?? 'bạn',
      allergies: userAllergies,
      dietType: (profile.diet_type as string | undefined) ?? 'STANDARD',
      goalType: (profile.goal_type as string | undefined) ?? 'MAINTAIN',
      adherence,
      lang: lang === 'en' ? 'en' : 'vi',
    });

    return {
      success: true,
      message: this.i18n.t('ai.reviewOk'),
      data: { adherence, review },
    };
  }
}
