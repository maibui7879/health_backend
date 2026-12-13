import { MacrosDto } from './macros.dto';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class IngredientAnalysisDto {
  @ApiProperty({ example: 'Đậu phộng' })
  name: string;

  @ApiProperty({
    example: true,
    description: 'True nếu vi phạm dị ứng của user',
  })
  is_allergen: boolean;
}

export class AnalyzeFoodItemDto extends MacrosDto {
  @ApiProperty({ example: 'Cơm trắng' })
  food_name_vi: string;

  @ApiProperty({ example: 200, nullable: true })
  estimated_weight_g: number | null;

  @ApiProperty({ example: 260 })
  estimated_kcal: number;

  @ApiProperty({ example: 'PORTION', enum: ['PORTION', 'PER_SERVING', 'PER_PACKAGE', 'PER_100G', 'PER_100ML'] })
  kcal_scope: string;

  @ApiProperty({ example: 0.9, nullable: true })
  confidence: number | null;

  @ApiProperty({ type: [IngredientAnalysisDto] })
  ingredients: IngredientAnalysisDto[];

  @ApiProperty({ type: [String] })
  warnings: string[];

  @ApiProperty()
  is_safe_for_user: boolean;
}

export class AnalyzeFoodDataDto extends MacrosDto {
  @ApiProperty({ example: 'Phở Bò' })
  food_name_vi: string;

  @ApiProperty({ example: 'Beef Noodle Soup' })
  food_name_en: string;

  @ApiProperty({ example: 450 })
  estimated_kcal: number;

  @ApiProperty({ example: false })
  is_safe_for_user: boolean;

  @ApiProperty({ example: ['Món ăn có chứa đậu phộng'], type: [String] })
  warnings: string[];

  @ApiProperty({ type: [IngredientAnalysisDto] })
  ingredients: IngredientAnalysisDto[];

  @ApiProperty({ type: [AnalyzeFoodItemDto] })
  items: AnalyzeFoodItemDto[];

  @ApiPropertyOptional({ nullable: true, example: 180 })
  package_size?: number | null;

  @ApiPropertyOptional({ nullable: true, example: 'ml' })
  package_unit?: string | null;

  @ApiPropertyOptional({ nullable: true, example: 1 })
  servings_per_package?: number | null;

  @ApiPropertyOptional({ nullable: true, example: 'PER_PACKAGE' })
  kcal_scope?: string | null;
}

export class AnalyzeFoodResponseDto {
  @ApiProperty({ example: true })
  success: boolean;

  @ApiProperty({ example: 'Phân tích món ăn thành công' })
  message: string;

  @ApiProperty({ type: AnalyzeFoodDataDto })
  data: AnalyzeFoodDataDto;
}
