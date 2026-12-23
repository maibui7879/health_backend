import { BadRequestException } from '@nestjs/common';
import { parseChatPlanCommand } from './chat-plan-command';

describe('parseChatPlanCommand', () => {
  it('supports week, month, and 1-31 day plan requests', () => {
    expect(parseChatPlanCommand('/plan')).toEqual({ period: 'WEEK' });
    expect(parseChatPlanCommand('/plan month')).toEqual({ period: 'MONTH' });
    expect(parseChatPlanCommand('/plan tuần')).toEqual({ period: 'WEEK' });
    expect(parseChatPlanCommand('/plan tháng')).toEqual({ period: 'MONTH' });
    expect(parseChatPlanCommand('/plan 14')).toEqual({ duration_days: 14 });
    expect(parseChatPlanCommand('/plan 7 ngày')).toEqual({
      duration_days: 7,
    });
    expect(
      parseChatPlanCommand('/plan cho tôi kế hoạch bắt đầu từ 1/1/2027'),
    ).toEqual({
      period: 'WEEK',
      start_date: '2027-01-01',
    });
    expect(parseChatPlanCommand('/plan 14 ngày bắt đầu từ 2027-02-03')).toEqual(
      {
        duration_days: 14,
        start_date: '2027-02-03',
      },
    );
    expect(parseChatPlanCommand('please /plan')).toBeNull();
  });

  it('rejects impossible duration and start date values', () => {
    expect(() => parseChatPlanCommand('/plan 32')).toThrow(BadRequestException);
    expect(() =>
      parseChatPlanCommand('/plan 7 ngày bắt đầu từ 31/2/2027'),
    ).toThrow(BadRequestException);
  });
});
