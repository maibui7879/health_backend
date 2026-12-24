import { BadRequestException } from '@nestjs/common';
import { dateRange } from '../../common/utils/local-date';
import type { SuggestPlanRequestDto } from '../dto/suggest-plan-request.dto';

export function parseChatPlanCommand(
  message: string,
): SuggestPlanRequestDto | null {
  const match = message.trim().match(/^\/plan(?:\s+(.+))?$/i);
  if (!match) return null;

  const request = match[1]?.trim().toLowerCase() ?? '';
  const input: SuggestPlanRequestDto = {
    // `/plan` defaults to a one-day preview; explicit duration/period below overrides it.
    duration_days: 1,
    ...extractStartDate(request),
  };

  if (/\b(?:tháng|thang|month)\b/i.test(request)) {
    input.period = 'MONTH';
    return input;
  }

  const weeks = request.match(/\b(\d{1,2})\s*(?:tuần|tuan|weeks?)\b/i);
  if (weeks) {
    const days = Number(weeks[1]) * 7;
    if (days < 1 || days > 31) {
      throw new BadRequestException('Thời lượng kế hoạch tối đa là 31 ngày.');
    }
    input.duration_days = days;
    delete input.period;
    return input;
  }
  if (/\b(?:tuần|tuan|week)\b/i.test(request)) return input;

  const dayCount =
    request.match(/^\d{1,2}$/) ??
    request.match(/\b(\d{1,2})\s*(?:ngày|ngay|days?|d)\b/i);
  if (dayCount) {
    const days = Number(dayCount[1] ?? dayCount[0]);
    if (days < 1 || days > 31) {
      throw new BadRequestException(
        'Thời lượng kế hoạch phải từ 1 đến 31 ngày.',
      );
    }
    input.duration_days = days;
    delete input.period;
  }
  return input;
}

function extractStartDate(
  request: string,
): Pick<SuggestPlanRequestDto, 'start_date'> {
  const isoDate = request.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  const localDate = request.match(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/);
  if (!isoDate && !localDate) return {};

  const year = isoDate?.[1] ?? localDate?.[3];
  const month = isoDate?.[2] ?? localDate?.[2];
  const day = isoDate?.[3] ?? localDate?.[1];
  const startDate = `${year}-${month?.padStart(2, '0')}-${day?.padStart(2, '0')}`;
  dateRange(startDate, startDate);
  return { start_date: startDate };
}
