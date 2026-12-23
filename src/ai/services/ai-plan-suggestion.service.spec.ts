import { Test, TestingModule } from '@nestjs/testing';
import { localizationMockProvider } from '../../i18n/testing/localization.mock';
import { InsightsService } from '../../insights/services/insights.service';
import { NutritionService } from '../../nutrition/services/nutrition.service';
import { UsersService } from '../../users/services/users.service';
import { AiService } from './ai.service';
import { AiPlanSuggestionService } from './ai-plan-suggestion.service';

describe('AiPlanSuggestionService', () => {
  let service: AiPlanSuggestionService;
  const plan = {
    goal_summary: 'Eat a balanced diet',
    days: [
      {
        day: 1,
        meals: [{ meal_type: 'BREAKFAST', suggestion: 'Oats', kcal: 350 }],
      },
    ],
  };
  const suggestPlan = jest.fn().mockResolvedValue(plan);

  beforeEach(async () => {
    suggestPlan.mockClear();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiPlanSuggestionService,
        localizationMockProvider,
        {
          provide: AiService,
          useValue: {
            suggestPlan,
            attachWorkoutTemplates: jest.fn(
              (value: Record<string, unknown>) => value,
            ),
          },
        },
        {
          provide: UsersService,
          useValue: {
            getMe: jest.fn().mockResolvedValue({
              profile: { daily_kcal_target: 1800, goal_type: 'MAINTAIN' },
              allergies: [],
              setting: {},
            }),
          },
        },
        {
          provide: NutritionService,
          useValue: { getMacroTargets: jest.fn().mockResolvedValue({}) },
        },
        {
          provide: InsightsService,
          useValue: { tasteContextBlock: jest.fn().mockResolvedValue('') },
        },
      ],
    }).compile();

    service = module.get(AiPlanSuggestionService);
  });

  it('preserves the suggest-plan response envelope and normalizes its calendar', async () => {
    const result = await service.suggest('user-1', {
      start_date: '2026-12-23',
      duration_days: 1,
    });

    expect(result.success).toBe(true);
    expect(result.message).toBe('ai.planOk');
    expect(result.data).toMatchObject({
      start_date: '2026-12-23',
      end_date: '2026-12-23',
      duration_days: 1,
      goal_summary: 'Eat a balanced diet',
      days: [{ day: 1, date: '2026-12-23' }],
    });
    expect(suggestPlan).toHaveBeenCalledWith(
      expect.objectContaining({
        durationDays: 1,
        startDate: '2026-12-23',
      }),
    );
  });

  it('passes the user request into plan-generation context', async () => {
    await service.suggest(
      'user-1',
      { duration_days: 7 },
      'Tôi muốn tăng cơ và ăn chay',
    );

    expect(JSON.stringify(suggestPlan.mock.calls)).toContain(
      'Yêu cầu cụ thể của người dùng: \\"Tôi muốn tăng cơ và ăn chay\\"',
    );
  });
});
