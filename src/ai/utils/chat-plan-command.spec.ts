import { BadRequestException } from '@nestjs/common';
import { parseChatPlanCommand } from './chat-plan-command';

describe('parseChatPlanCommand', () => {
  it('supports week, month, and 1-31 day plan requests', () => {
    expect(parseChatPlanCommand('/plan')).toEqual({ period: 'WEEK' });
    expect(parseChatPlanCommand('/plan month')).toEqual({ period: 'MONTH' });
    expect(parseChatPlanCommand('/plan 14')).toEqual({ duration_days: 14 });
    expect(parseChatPlanCommand('please /plan')).toBeNull();
  });

  it('rejects invalid plan command arguments', () => {
    expect(() => parseChatPlanCommand('/plan 32')).toThrow(BadRequestException);
    expect(() => parseChatPlanCommand('/plan fortnight')).toThrow(
      BadRequestException,
    );
  });
});
