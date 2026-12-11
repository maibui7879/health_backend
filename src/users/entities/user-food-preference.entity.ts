import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { Food } from '../../nutrition/entities/food.entity';
import type { User } from './user.entity';

export enum FoodPreferenceKind {
  LIKE = 'LIKE',
  DISLIKE = 'DISLIKE',
}

@Entity('user_food_preferences')
@Index(['user_id', 'name_key'], { unique: true })
@Index(['user_id'])
export class UserFoodPreference {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column('uuid')
  user_id!: string;

  @ManyToOne('User', 'food_preferences', { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @Column({ type: 'uuid', nullable: true })
  food_id!: string | null;

  @ManyToOne('Food', { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'food_id' })
  food!: Food | null;

  // Snapshot tên để custom food vẫn hiển thị nếu catalog bị thay đổi/xóa.
  @Column({ type: 'varchar', length: 255 })
  food_name_vi!: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  food_name_en!: string | null;

  @Column({ type: 'varchar', length: 10, default: FoodPreferenceKind.DISLIKE })
  preference!: FoodPreferenceKind;

  // Key đã trim/lowercase để chống duplicate giữa catalog và món tự nhập.
  @Column({ type: 'varchar', length: 255 })
  name_key!: string;

  @Column({ type: 'float', default: 0 })
  kcal_100g!: number;

  @Column({ type: 'float', default: 0 })
  protein_100g!: number;

  @Column({ type: 'float', default: 0 })
  carbs_100g!: number;

  @Column({ type: 'float', default: 0 })
  fat_100g!: number;

  @Column({ type: 'varchar', length: 255, nullable: true })
  note!: string | null;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;
}
