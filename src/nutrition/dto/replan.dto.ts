import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { Transform } from 'class-transformer';

export class ReplanPreviewDto {
  @ApiProperty({ example: '2026-12-06' })
  @IsDateString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date!: string;

  @ApiProperty({ description: 'Zero-based first meal to adjust.' })
  @IsInt()
  @Min(0)
  from_meal_index!: number;

  @ApiProperty({ enum: ['KEEP_DAILY_TARGET', 'MILD_ADJUSTMENT', 'EXTEND'] })
  @IsIn(['KEEP_DAILY_TARGET', 'MILD_ADJUSTMENT', 'EXTEND'])
  strategy!: 'KEEP_DAILY_TARGET' | 'MILD_ADJUSTMENT' | 'EXTEND';

  @ApiPropertyOptional({ description: 'Required for EXTEND, 1–14 extra days.' })
  @ValidateIf(
    (dto: ReplanPreviewDto) =>
      dto.strategy === 'EXTEND' || dto.extend_days !== undefined,
  )
  @IsInt()
  @Min(1)
  @Max(14)
  extend_days?: number;

  @ApiPropertyOptional({
    default: false,
    description:
      'Cho phép điều chỉnh giờ/bài tập workout trong các ngày chưa hoàn thành. Mặc định giữ nguyên workout.',
  })
  @Transform(({ value }) => value === true || value === 'true')
  replan_workout?: boolean;
}

export class ApplyReplanDto {
  @ApiProperty()
  @IsUUID()
  preview_id!: string;
}
