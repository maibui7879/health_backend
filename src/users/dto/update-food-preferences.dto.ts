import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { FoodPreferenceKind } from '../entities/user-food-preference.entity';

export class FoodPreferenceInputDto {
  @ApiPropertyOptional({ description: 'ID món trong catalog; bỏ trống nếu tự nhập.' })
  @IsOptional()
  @IsUUID()
  food_id?: string;

  @ApiPropertyOptional({ example: 'Món tự nhập' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  food_name_vi?: string;

  @ApiProperty({ enum: FoodPreferenceKind, example: FoodPreferenceKind.LIKE })
  @IsEnum(FoodPreferenceKind)
  preference!: FoodPreferenceKind;
}

export class UpdateFoodPreferencesDto {
  @ApiProperty({ type: [FoodPreferenceInputDto], required: false })
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => FoodPreferenceInputDto)
  food_preferences?: FoodPreferenceInputDto[];

  // Compatibility with the first dislike-only API.
  @ApiPropertyOptional({ type: [FoodPreferenceInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => FoodPreferenceInputDto)
  disliked_foods?: Array<Omit<FoodPreferenceInputDto, 'preference'>>;
}
