import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Meal } from './meal.entity';

@Entity('meal_items')
export class MealItem {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column('uuid')
  meal_id!: string;

  @ManyToOne('Meal', 'items', {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'meal_id' })
  meal!: Meal;

  @Column({ type: 'varchar', length: 255 })
  food_name_vi!: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  food_name_en!: string;

  @Column({ type: 'float', default: 0 })
  estimated_kcal!: number;

  @Column({ type: 'float', nullable: true })
  protein_g!: number | null;

  @Column({ type: 'float', nullable: true })
  carbs_g!: number | null;

  @Column({ type: 'float', nullable: true })
  fat_g!: number | null;

  @Column({ type: 'float', nullable: true })
  weight_g!: number | null;

  @Column({ type: 'varchar', length: 16, nullable: true })
  amount_unit!: string | null;

  @Column({ type: 'float', nullable: true })
  serving_count!: number | null;

  @Column({ type: 'float', nullable: true })
  serving_size!: number | null;

  @Column({ type: 'float', nullable: true })
  package_size!: number | null;

  @Column({ type: 'varchar', length: 16, nullable: true })
  package_unit!: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  kcal_scope!: string | null;

  @Column({ type: 'uuid', nullable: true })
  plan_id!: string | null;

  @Column({ type: 'date', nullable: true })
  plan_date!: string | null;

  @Column({ type: 'int', nullable: true })
  plan_meal_index!: number | null;

  @Column({ type: 'int', nullable: true })
  plan_item_index!: number | null;

  @Column({ type: 'boolean', default: false })
  is_allergen!: boolean;

  @Column({ type: 'jsonb', nullable: true })
  warnings!: string[];
}
