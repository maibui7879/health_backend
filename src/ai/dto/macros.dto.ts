import { ApiProperty } from '@nestjs/swagger';

export class MacrosDto {
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Protein in grams for this portion; null if unknown.',
  })
  protein_g!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  carbs_g!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  fat_g!: number | null;
}

export class MacroTotalsDto {
  @ApiProperty({ type: Number, nullable: true })
  total_protein_g!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  total_carbs_g!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  total_fat_g!: number | null;

  @ApiProperty({ description: 'False if any portion has unknown macros.' })
  macros_complete!: boolean;
}
