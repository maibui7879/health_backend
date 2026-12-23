import { ConfigService } from '@nestjs/config';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Test, TestingModule } from '@nestjs/testing';
import { NutritionService } from '../../nutrition/services/nutrition.service';
import { DailyLog } from '../../tracking/entities/daily-log.entity';
import { UsersService } from '../../users/services/users.service';
import { Workout } from '../../workout/entities/workout.entity';
import { AiChatService } from './ai-chat.service';
import {
  buildSuggestedQuestions,
  buildSystemPrompt,
  CHAT_HISTORY_LIMIT,
} from '../prompts/ai-chat.system';
import { AiConversation } from '../entities/ai-conversation.entity';
import { AiMessage } from '../entities/ai-message.entity';
import { localizationMockProvider } from '../../i18n/testing/localization.mock';
import { insightsMock, insightsMockProvider } from '../../insights/testing/insights.mock';

describe('AiChatService', () => {
  let service: AiChatService;
  const msgFind = jest.fn();
  const msgExists = jest.fn().mockResolvedValue(false);
  const msgCreate = jest.fn((v: unknown) => v);
  const msgSave = jest.fn((v: unknown) => Promise.resolve({ id: 'm1', ...v }));
  const convCreate = jest.fn((v: unknown) => v);
  const convSave = jest.fn((v) => Promise.resolve({ id: 'c1', ...v }));

  const groqCreate = jest.fn();

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiChatService,
        localizationMockProvider,
        {
          provide: ConfigService,
          useValue: { get: jest.fn().mockReturnValue('test-key') },
        },
        {
          provide: getRepositoryToken(AiConversation),
          useValue: {
            create: convCreate,
            save: convSave,
            findOne: jest.fn().mockResolvedValue(null),
            findAndCount: jest.fn().mockResolvedValue([[], 0]),
            update: jest.fn().mockResolvedValue({}),
            remove: jest.fn().mockResolvedValue({}),
          },
        },
        {
          provide: getRepositoryToken(AiMessage),
          useValue: {
            create: msgCreate,
            save: msgSave,
            find: msgFind.mockResolvedValue([]),
            exists: msgExists,
            query: jest.fn().mockResolvedValue([]),
          },
        },
        {
          provide: getRepositoryToken(DailyLog),
          useValue: { find: jest.fn().mockResolvedValue([]) },
        },
        {
          provide: getRepositoryToken(Workout),
          useValue: { find: jest.fn().mockResolvedValue([]) },
        },
        {
          provide: UsersService,
          useValue: {
            getMe: jest.fn().mockResolvedValue({
              profile: {
                full_name: 'Test',
                goal_type: 'LOSE_WEIGHT',
                diet_type: 'STANDARD',
                daily_kcal_target: 1800,
              },
              allergies: [],
            }),
          },
        },
        {
          provide: NutritionService,
          useValue: {
            getDailyDashboard: jest.fn().mockResolvedValue({ total_kcal: 500 }),
            getMacroTargets: jest.fn().mockRejectedValue(new Error('no')),
          },
        },
        insightsMockProvider,
      ],
    }).compile();

    service = module.get<AiChatService>(AiChatService);
    (service as unknown as { groq: unknown }).groq = {
      chat: { completions: { create: groqCreate } },
    };
    groqCreate.mockResolvedValue({
      choices: [
        {
          message: {
            content: 'Ăn ức gà + rau luộc nhé',
            tool_calls: undefined,
          },
        },
      ],
      usage: { total_tokens: 42 },
    });
  });

  it('service được khởi tạo', () => {
    expect(service).toBeDefined();
  });

  it('system prompt chứa chuỗi cảnh báo y tế cứng', () => {
    const prompt = buildSystemPrompt({
      displayName: 'An',
      profileLine: '25 tuổi',
      allergyLine: 'Không dị ứng.',
      kcalLine: 'Còn 500 kcal.',
      macroLine: '',
      goalType: 'MAINTAIN',
      today: '2026-09-26',
    });
    expect(prompt).toContain('[CẢNH BÁO Y TẾ]');
  });

  it('sliding window giới hạn 6 tin nhắn', () => {
    expect(CHAT_HISTORY_LIMIT).toBe(6);
  });

  it('gợi ý 3 câu hỏi', () => {
    expect(buildSuggestedQuestions('reply', 'LOSE_WEIGHT')).toHaveLength(3);
  });

  it('chat tạo hội thoại mới và trả reply', async () => {
    const result = await service.chat('u1', { message: 'Tối nay ăn gì?' });
    expect(result.conversation_id).toBe('c1');
    expect(result.reply).toContain('ức gà');
    expect(result.suggested_questions).toHaveLength(3);
    expect(groqCreate).toHaveBeenCalledTimes(1);
    expect(msgSave).toHaveBeenCalledTimes(2); // user + assistant
  });

  it('stores a plan command and preview message without asking chat AI to generate prose', async () => {
    const result = await service.recordPlanPreview('u1', { message: '/plan' });

    expect(result.conversation_id).toBe('c1');
    expect(result.reply).toContain('bản xem trước kế hoạch');
    expect(result.suggested_questions).toEqual([]);
    expect(groqCreate).not.toHaveBeenCalled();
    expect(msgSave).toHaveBeenCalledTimes(2);
  });

  it('tin user được khai thác taste ngầm (7E)', async () => {
    await service.chat('u1', { message: 'Tối nay ăn phở bò nhé' });
    expect(insightsMock.recordChatMention).toHaveBeenCalledWith(
      'u1',
      'Tối nay ăn phở bò nhé',
    );
  });

  it('summarizeChats tóm tắt tuần và lưu chat_summary (Phase 8)', async () => {
    const msgRepo = (
      service as unknown as {
        msgRepo: { query: jest.Mock; find: jest.Mock };
      }
    ).msgRepo;
    msgRepo.query.mockResolvedValue([{ user_id: 'u9' }]);
    msgRepo.find.mockResolvedValue([
      { content: 'Tôi thích ăn ức gà luộc' },
      { content: 'Sáng hay chạy bộ' },
    ]);
    groqCreate.mockResolvedValue({
      choices: [{ message: { content: 'Thích ức gà, chạy bộ sáng.' } }],
    });

    const res = await service.summarizeChats();

    expect(res).toEqual({ summarized: 1 });
    expect(insightsMock.saveChatSummary).toHaveBeenCalledWith(
      'u9',
      'Thích ức gà, chạy bộ sáng.',
    );
  });

  it('summarizeChats bỏ qua khi AI trả NONE', async () => {
    const msgRepo = (
      service as unknown as {
        msgRepo: { query: jest.Mock; find: jest.Mock };
      }
    ).msgRepo;
    msgRepo.query.mockResolvedValue([{ user_id: 'u9' }]);
    msgRepo.find.mockResolvedValue([{ content: 'xin chào' }]);
    groqCreate.mockResolvedValue({
      choices: [{ message: { content: 'NONE' } }],
    });

    const callsBefore = insightsMock.saveChatSummary.mock.calls.length;
    const res = await service.summarizeChats();

    expect(res).toEqual({ summarized: 0 });
    expect(insightsMock.saveChatSummary.mock.calls.length).toBe(callsBefore);
  });

  it('429 được ném thành 429 retryable', async () => {
    groqCreate.mockRejectedValue({ status: 429 });
    await expect(service.chat('u1', { message: 'hi' })).rejects.toMatchObject({
      status: 429,
    });
    // user msg vẫn được lưu dù AI lỗi
    expect(msgSave).toHaveBeenCalledTimes(1);
  });
});
