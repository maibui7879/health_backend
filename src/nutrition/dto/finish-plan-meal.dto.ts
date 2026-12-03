import { OmitType, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';
import { Type } from 'class-transformer';
import { CheckInPlanDto } from './check-in-plan.dto';

export class PlanMealKeyDto extends OmitType(CheckInPlanDto, [
  'item_index',
  'weight_g',
] as const) {
  @Type(() => Number)
  meal_index!: number;
}

export class FinishPlanMealDto extends PlanMealKeyDto {
  @ApiPropertyOptional({
    description: 'Explicitly skip an empty meal. Must not contain check-ins.',
  })
  @IsOptional()
  @IsBoolean()
  skip?: boolean;
}
