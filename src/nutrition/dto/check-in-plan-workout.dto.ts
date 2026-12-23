import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  Matches,
  Max,
  Min,
} from 'class-validator';

export class CheckInPlanWorkoutDto {
  @ApiProperty({ example: '2026-12-14' })
  @IsDateString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date!: string;

  @ApiProperty({
    example: 0,
    description: 'Zero-based workout index in the plan day.',
  })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  workout_index!: number;

  @ApiPropertyOptional({
    example: 30,
    description: 'Actual duration. Defaults to the planned duration.',
  })
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(1440)
  duration_minutes?: number;

  @ApiPropertyOptional({
    example: 250,
    description:
      'Actual burned calories. Defaults to the planned/estimated value.',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(10000)
  burned_kcal?: number;
}
