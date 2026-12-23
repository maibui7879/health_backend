import { Test, TestingModule } from '@nestjs/testing';
import type { Response } from 'express';
import { localizationMockProvider } from '../../i18n/testing/localization.mock';
import { AiChatService } from '../services/ai-chat.service';
import { AiPlanSuggestionService } from '../services/ai-plan-suggestion.service';
import { AiChatController } from './ai-chat.controller';

describe('AiChatController stream plan preview', () => {
  let controller: AiChatController;
  const recordPlanPreview = jest.fn();
  const suggest = jest.fn();
  const getHistory = jest.fn();

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AiChatController],
      providers: [
        localizationMockProvider,
        {
          provide: AiChatService,
          useValue: { recordPlanPreview, getHistory },
        },
        {
          provide: AiPlanSuggestionService,
          useValue: { suggest },
        },
      ],
    }).compile();

    controller = module.get(AiChatController);
    suggest.mockResolvedValue({
      data: {
        start_date: '2026-12-23',
        end_date: '2026-12-29',
        duration_days: 7,
        goal_summary: 'Eat balanced meals',
        days: [{ day: 1, date: '2026-12-23', meals: [] }],
      },
    });
    recordPlanPreview.mockResolvedValue({
      conversation_id: 'conversation-1',
      reply: 'This is a plan preview.',
      suggested_questions: [],
    });
    getHistory.mockResolvedValue([]);
  });

  it('streams the structured preview without persisting it as a plan', async () => {
    const chunks: string[] = [];
    const response = {
      writableEnded: false,
      destroyed: false,
      setHeader: jest.fn(),
      flushHeaders: jest.fn(),
      write: jest.fn((chunk: string) => {
        chunks.push(chunk);
        return true;
      }),
      end: jest.fn(),
    } as Response;

    await controller.stream(
      'user-1',
      {
        message: '/plan tôi muốn tăng cơ, ăn chay bắt đầu từ 1/1/2027',
      },
      response,
    );

    const events = chunks
      .filter((chunk) => chunk !== 'data: [DONE]\n\n')
      .map(
        (chunk) =>
          JSON.parse(chunk.replace(/^data:\s*/, '').trim()) as Record<
            string,
            unknown
          >,
      );
    expect(suggest).toHaveBeenCalledWith(
      'user-1',
      { period: 'WEEK', start_date: '2027-01-01' },
      'tôi muốn tăng cơ, ăn chay bắt đầu từ 1/1/2027',
    );
    expect(recordPlanPreview).toHaveBeenCalledWith('user-1', {
      message: '/plan tôi muốn tăng cơ, ăn chay bắt đầu từ 1/1/2027',
    });
    expect(events).toContainEqual(
      expect.objectContaining({
        token: `__BHP_PLAN_PREVIEW__${JSON.stringify({
          start_date: '2026-12-23',
          end_date: '2026-12-29',
          duration_days: 7,
          goal_summary: 'Eat balanced meals',
          days: [{ day: 1, date: '2026-12-23', meals: [] }],
        })}`,
      }),
    );
    expect(chunks[chunks.length - 1]).toBe('data: [DONE]\n\n');
  });

  it('regenerates a previous plan when the user says làm lại', async () => {
    getHistory.mockResolvedValue([
      { role: 'user', content: '/plan tăng cơ bắt đầu từ 2027-01-02' },
    ]);
    const response = {
      writableEnded: false,
      destroyed: false,
      setHeader: jest.fn(),
      flushHeaders: jest.fn(),
      write: jest.fn(() => true),
      end: jest.fn(),
    } as unknown as Response;

    await controller.stream(
      'user-1',
      { message: 'làm lại', conversation_id: 'conversation-1' },
      response,
    );

    expect(getHistory).toHaveBeenCalledWith('user-1', 'conversation-1', 100);
    expect(suggest).toHaveBeenCalledWith(
      'user-1',
      { period: 'WEEK', start_date: '2027-01-02' },
      expect.stringContaining('Tạo một phương án khác'),
    );
    expect(recordPlanPreview).toHaveBeenCalledWith('user-1', {
      message: 'làm lại',
      conversation_id: 'conversation-1',
    });
  });
});
