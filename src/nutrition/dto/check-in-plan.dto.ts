import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  Matches,
  Min,
  Max,
} from 'class-validator';

export class CheckInPlanDto {
  @ApiProperty({ example: '2026-12-03' })
  @IsDateString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date!: string;

  @ApiProperty({ example: 1, description: 'Zero-based index in days[].meals.' })
  @IsInt()
  @Min(0)
  meal_index!: number;

  @ApiPropertyOptional({
    example: 0,
    description:
      'Index in meal.items; omit for a plan meal represented by suggestion.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  item_index?: number;

  @ApiProperty({
    example: 250,
    description: 'Actual consumed weight in grams.',
  })
  @IsNumber()
  @Min(0.01)
  @Max(10000)
  weight_g!: number;
}
