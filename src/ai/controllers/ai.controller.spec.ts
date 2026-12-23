import { Test, TestingModule } from '@nestjs/testing';
import { AiController } from './ai.controller';
import { AiService } from '../services/ai.service';
import { InsightsService } from '../../insights/services/insights.service';
import { UsersService } from '../../users/services/users.service';
import { NutritionService } from '../../nutrition/services/nutrition.service';
import { NutritionPlansService } from '../../nutrition/services/plans.service';
import { localizationMockProvider } from '../../i18n/testing/localization.mock';
import { AiPlanSuggestionService } from '../services/ai-plan-suggestion.service';

describe('AiController', () => {
  let controller: AiController;

  beforeEach(async () => {
    const aiServiceMock: Partial<AiService> = {
      analyzeFoodImage: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AiController],
      providers: [
        localizationMockProvider,
        {
          provide: AiService,
          useValue: aiServiceMock,
        },
        {
          provide: UsersService,
          useValue: {
            getMe: jest.fn(),
          },
        },
        {
          provide: NutritionService,
          useValue: {
            getDailyDashboard: jest.fn(),
            getMacroTargets: jest.fn(),
          },
        },
        {
          provide: NutritionPlansService,
          useValue: {
            adherence: jest.fn(),
          },
        },
        {
          provide: InsightsService,
          useValue: { tasteContextBlock: jest.fn(() => Promise.resolve('')) },
        },
        {
          provide: AiPlanSuggestionService,
          useValue: { suggest: jest.fn() },
        },
      ],
    }).compile();

    controller = module.get<AiController>(AiController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
