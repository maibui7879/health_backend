import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsOptional,
  Max,
  Min,
  IsIn,
  IsDateString,
  Matches,
} from 'class-validator';

export class SuggestPlanRequestDto {
  @ApiPropertyOptional({
    example: '2026-12-03',
    description: 'Ngày bắt đầu; mặc định hôm nay.',
  })
  @IsOptional()
  @IsDateString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  start_date?: string;

  @ApiPropertyOptional({
    enum: ['WEEK', 'MONTH'],
    description:
      'WEEK=7 ngày; MONTH=đến trước cùng ngày tháng sau (chặn ở cuối tháng). duration_days ưu tiên nếu có.',
  })
  @IsOptional()
  @IsIn(['WEEK', 'MONTH'])
  period?: 'WEEK' | 'MONTH';

  @ApiPropertyOptional({
    example: 7,
    description: 'Số ngày của kế hoạch (1–31). Mặc định 7 ngày.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  duration_days?: number;
}
