import { BadRequestException } from '@nestjs/common';
import type { SuggestPlanRequestDto } from '../dto/suggest-plan-request.dto';

export function parseChatPlanCommand(
  message: string,
): SuggestPlanRequestDto | null {
  const match = message.trim().match(/^\/plan(?:\s+(.+))?$/i);
  if (!match) return null;

  const argument = match[1]?.trim().toLowerCase();
  if (!argument || argument === 'week') {
    return { period: 'WEEK' };
  }
  if (argument === 'month') {
    return { period: 'MONTH' };
  }

  const days = Number(argument);
  if (
    /^\d+$/.test(argument) &&
    Number.isInteger(days) &&
    days >= 1 &&
    days <= 31
  ) {
    return { duration_days: days };
  }
  throw new BadRequestException(
    'Cú pháp: /plan, /plan week, /plan month hoặc /plan 1 đến /plan 31.',
  );
}
