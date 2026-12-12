import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AuthProvider, UserRole } from '../entities/user.entity';
import type { BmiCategory } from '../utils/bmi';

export class UserProfileResponseDto {
  @ApiProperty({ example: 'd97ae99a-373c-4f97-8db3-834fb83e0f6e' })
  user_id!: string;

  @ApiPropertyOptional({ example: 'O+', nullable: true })
  blood_type!: string | null;

  @ApiPropertyOptional({ example: 'Nhân viên văn phòng', nullable: true })
  occupation!: string | null;

  @ApiPropertyOptional({ example: 'Đi bộ 30 phút mỗi ngày', nullable: true })
  activity_habits!: string | null;

  @ApiProperty({ type: [String], example: ['Huyết áp cao'] })
  medical_conditions!: string[];

  @ApiProperty({ example: false })
  hydration_restricted!: boolean;

  @ApiProperty({ type: [String], example: ['nutrition', 'water', 'workout'] })
  enabled_modules!: string[];

  @ApiProperty({ example: 'MIFFLIN_ST_JEOR' })
  bmr_formula!: string;

  @ApiPropertyOptional({ example: 1450, nullable: true })
  bmr!: number | null;

  @ApiPropertyOptional({ example: 2248, nullable: true })
  tdee!: number | null;

  @ApiProperty({ example: 'Nguyễn An' })
  full_name!: string;

  @ApiPropertyOptional({ example: 'FEMALE', nullable: true })
  gender!: string | null;

  @ApiPropertyOptional({ example: '1995-03-20', nullable: true })
  date_of_birth!: string | null;

  @ApiPropertyOptional({ example: 165, nullable: true })
  height_cm!: number | null;

  @ApiPropertyOptional({ example: 62, nullable: true })
  current_weight_kg!: number | null;

  @ApiPropertyOptional({
    example: '/uploads/avatars/user-123.webp',
    nullable: true,
  })
  avatar_url!: string | null;

  @ApiPropertyOptional({ example: 'MAINTAIN', nullable: true })
  goal_type!: string | null;

  @ApiPropertyOptional({ example: 'MODERATE', nullable: true })
  activity_level!: string | null;

  @ApiProperty({ example: 'STANDARD' })
  diet_type!: string;

  @ApiPropertyOptional({ example: 2000, nullable: true })
  daily_kcal_target!: number | null;

  @ApiPropertyOptional({ example: 2170, nullable: true })
  daily_water_target!: number | null;

  @ApiProperty({ example: '2026-11-20T08:30:00.000Z', format: 'date-time' })
  created_at!: Date;

  @ApiProperty({ example: '2026-11-22T10:15:00.000Z', format: 'date-time' })
  updated_at!: Date;

  @ApiPropertyOptional({ example: 31, nullable: true })
  age?: number | null;

  @ApiPropertyOptional({ example: 22.8, nullable: true })
  bmi?: number | null;

  @ApiPropertyOptional({
    enum: ['UNDERWEIGHT', 'NORMAL', 'OVERWEIGHT', 'OBESE'],
    nullable: true,
    example: 'NORMAL',
  })
  bmi_category?: BmiCategory | null;

  @ApiPropertyOptional({ example: false })
  hydration_requires_professional_advice?: boolean;
}

export class UserSettingResponseDto {
  @ApiProperty({ example: 'd97ae99a-373c-4f97-8db3-834fb83e0f6e' })
  user_id!: string;

  @ApiProperty({ example: true })
  show_water!: boolean;

  @ApiProperty({ example: true })
  show_calories!: boolean;

  @ApiProperty({ example: true })
  show_workout!: boolean;

  @ApiProperty({ example: '11:00' })
  water_start_time!: string;

  @ApiProperty({ example: '20:30' })
  water_end_time!: string;

  @ApiProperty({ example: true })
  remind_water!: boolean;

  @ApiProperty({ example: 120 })
  water_interval_mins!: number;

  @ApiProperty({ example: true })
  remind_meals!: boolean;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: { type: 'string' },
    nullable: true,
    example: { breakfast: '07:30', lunch: '12:00', dinner: '18:30' },
  })
  meal_times!: Record<string, string> | null;

  @ApiPropertyOptional({ nullable: true })
  schedule_preferences!: {
    wake_time?: string;
    sleep_time?: string;
    work_start_time?: string | null;
    work_end_time?: string | null;
    work_days?: number[];
    workout_preference?: string;
  } | null;

  @ApiPropertyOptional({ example: 'vi', nullable: true })
  locale!: string | null;

  @ApiProperty({ example: '2026-11-22T10:15:00.000Z', format: 'date-time' })
  updated_at!: Date;
}

export class UserAllergyResponseDto {
  @ApiProperty({ example: 'c2fbf38a-e7c3-478e-a61b-4bc94b06a60d' })
  id!: string;

  @ApiProperty({ example: 'd97ae99a-373c-4f97-8db3-834fb83e0f6e' })
  user_id!: string;

  @ApiProperty({ example: 'Đậu phộng' })
  allergen_name!: string;

  @ApiProperty({ example: '2026-11-20T08:30:00.000Z', format: 'date-time' })
  created_at!: Date;
}

export class UserFoodPreferenceResponseDto {
  @ApiProperty({ example: 'e7c6c5f8-1de1-4e3f-b8b7-0e1a1b2c3d4e' })
  id!: string;

  @ApiPropertyOptional({ nullable: true })
  food_id!: string | null;

  @ApiProperty({ example: 'Mắm tôm' })
  food_name_vi!: string;

  @ApiPropertyOptional({ nullable: true })
  food_name_en!: string | null;

  @ApiProperty({ example: 'DISLIKE' })
  preference!: 'LIKE' | 'DISLIKE';

  @ApiProperty({ example: '2026-12-11T10:15:00.000Z', format: 'date-time' })
  created_at!: Date;
}

export class UserMeResponseDto {
  @ApiProperty({ example: 0 })
  token_version!: number;

  @ApiProperty({ example: 'd97ae99a-373c-4f97-8db3-834fb83e0f6e' })
  id!: string;

  @ApiProperty({ example: 'an@example.com', format: 'email' })
  email!: string;

  @ApiProperty({ enum: AuthProvider, example: AuthProvider.LOCAL })
  auth_provider!: AuthProvider;

  @ApiPropertyOptional({ example: null, nullable: true })
  device_token!: string | null;

  @ApiProperty({ example: 'ACTIVE' })
  status!: string;

  @ApiProperty({ enum: UserRole, example: UserRole.USER })
  role!: UserRole;

  @ApiProperty({ type: UserProfileResponseDto, nullable: true })
  profile!: UserProfileResponseDto | null;

  @ApiProperty({ type: UserSettingResponseDto, nullable: true })
  setting!: UserSettingResponseDto | null;

  @ApiProperty({ type: [UserAllergyResponseDto] })
  allergies!: UserAllergyResponseDto[];

  @ApiProperty({ type: [UserFoodPreferenceResponseDto] })
  food_preferences!: UserFoodPreferenceResponseDto[];

  @ApiProperty({ example: '2026-11-20T08:30:00.000Z', format: 'date-time' })
  created_at!: Date;

  @ApiProperty({ example: '2026-11-22T10:15:00.000Z', format: 'date-time' })
  updated_at!: Date;
}
