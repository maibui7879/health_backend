import {
  Column,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { User } from './user.entity';

@Entity('user_settings')
export class UserSetting {
  @Column({ type: 'boolean', default: true })
  show_water!: boolean;

  @Column({ type: 'boolean', default: true })
  show_calories!: boolean;

  @Column({ type: 'boolean', default: true })
  show_workout!: boolean;

  @Column({ type: 'varchar', length: 5, default: '11:00' })
  water_start_time!: string;

  @Column({ type: 'varchar', length: 5, default: '20:30' })
  water_end_time!: string;

  @PrimaryColumn('uuid')
  user_id!: string;

  @OneToOne('User', 'setting', {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @Column({ type: 'boolean', default: true })
  remind_water!: boolean;

  @Column({ type: 'int', default: 120 })
  water_interval_mins!: number;

  @Column({ type: 'boolean', default: true })
  remind_meals!: boolean;

  @Column({ type: 'jsonb', nullable: true })
  meal_times!: any;

  @Column({ type: 'jsonb', nullable: true })
  schedule_preferences!: {
    wake_time?: string;
    sleep_time?: string;
    work_start_time?: string | null;
    work_end_time?: string | null;
    work_days?: number[];
    workout_preference?: 'AUTO' | 'BEFORE_WORK' | 'LUNCH' | 'AFTER_WORK' | 'EVENING';
  } | null;

  @Column({ type: 'varchar', length: 5, nullable: true, default: 'vi' })
  locale!: string | null;

  @UpdateDateColumn()
  updated_at!: Date;
}
