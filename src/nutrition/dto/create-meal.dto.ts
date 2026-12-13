import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNumber,
  IsString,
  IsOptional,
  Min,
  ArrayMinSize,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MealType } from '../entities/meal.entity';

export class MealItemDto {
  @ApiPropertyOptional({ example: 200, nullable: true, description: 'Khối lượng thực tế của riêng món này.' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  weight_g?: number | null;

  @ApiPropertyOptional({ example: 'g', description: 'Đơn vị khẩu phần: g, ml, serving, box, bottle...' })
  @IsOptional()
  @IsString()
  amount_unit?: string;

  @ApiPropertyOptional({ example: 1, nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(0)
  serving_count?: number | null;

  @ApiPropertyOptional({ example: 180, nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(0)
  serving_size?: number | null;

  @ApiPropertyOptional({ example: 180, nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(0)
  package_size?: number | null;

  @ApiPropertyOptional({ example: 'ml' })
  @IsOptional()
  @IsString()
  package_unit?: string;

  @ApiPropertyOptional({ example: 'PER_PACKAGE' })
  @IsOptional()
  @IsString()
  kcal_scope?: string;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Grams per consumed portion; null if unknown.',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  protein_g?: number | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Grams per consumed portion; null if unknown.',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  carbs_g?: number | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Grams per consumed portion; null if unknown.',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  fat_g?: number | null;

  @ApiProperty({ example: 'Tôm hùm nướng' })
  @IsString()
  food_name_vi!: string;

  @ApiPropertyOptional({ example: 'Grilled Lobster' })
  @IsOptional()
  @IsString()
  food_name_en?: string;

  @ApiProperty({ example: 550 })
  @IsNumber()
  @Min(0)
  estimated_kcal!: number;

  @ApiProperty({ example: true })
  @IsBoolean()
  is_allergen!: boolean;

  @ApiPropertyOptional({ example: ['Món ăn chứa hải sản'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  warnings?: string[];
}

export class CreateMealDto {
  @ApiProperty({ example: '2026-09-12' })
  @IsDateString()
  date!: string;

  @ApiProperty({
    enum: MealType,
    example: MealType.PRE_WORKOUT,
    description: 'Loại bữa ăn: Sáng, Trưa, Tối, Ăn vặt, Pre/ Post Workout',
  })
  @IsEnum(MealType)
  meal_type!: MealType;

  @ApiProperty({ type: [MealItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => MealItemDto)
  items!: MealItemDto[];
}
