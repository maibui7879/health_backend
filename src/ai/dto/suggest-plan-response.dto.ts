import { MacrosDto, MacroTotalsDto } from './macros.dto';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class PlanMealDto extends MacrosDto {
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Estimated reference portion in grams; required to check in by weight.',
  })
  weight_g!: number | null;

  @ApiProperty({ example: 'BREAKFAST' })
  meal_type!: string;

  @ApiProperty({ example: 'Yến mạch sữa chua Hy Lạp + chuối' })
  suggestion!: string;

  @ApiProperty({ example: 380 })
  kcal!: number;

  @ApiPropertyOptional({ example: '07:30' })
  scheduled_time?: string;
}

export class PlanExerciseDto {
  @ApiProperty({ example: 'Squat với tạ đơn' })
  name!: string;

  @ApiProperty({ example: 3 })
  sets!: number;

  @ApiProperty({ example: '12 reps' })
  reps!: string;

  @ApiPropertyOptional({ example: 60 })
  rest_seconds?: number;
}

export class PlanWorkoutDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'ID bài tập trong exercise_templates; null nếu là workout custom.',
  })
  template_id?: string | null;

  @ApiPropertyOptional({
    example: 'RUN-EASY-01',
    description: 'Mã ổn định của workout template trong catalog.',
  })
  template_code?: string | null;

  @ApiPropertyOptional({ example: 'RUNNING' })
  activity_type?: string | null;

  @ApiPropertyOptional({ example: 'Chạy nhẹ' })
  activity?: string | null;

  @ApiPropertyOptional({ example: 'Chạy nhẹ' })
  name?: string | null;

  @ApiProperty({ example: 'Tập thân dưới' })
  focus!: string;

  @ApiProperty({ example: 'Vừa' })
  intensity!: string;

  @ApiProperty({ example: 45 })
  duration_minutes!: number;

  @ApiPropertyOptional({ example: 220 })
  estimated_kcal_burn?: number;

  @ApiPropertyOptional({ example: 220 })
  estimated_burned_kcal?: number;

  @ApiProperty({ example: 'Xoay khớp + đi bộ nhanh 5 phút' })
  warmup!: string;

  @ApiProperty({ type: [PlanExerciseDto] })
  exercises!: PlanExerciseDto[];

  @ApiProperty({ example: 'Giãn cơ đùi, bắp chân 5 phút' })
  cooldown!: string;

  @ApiPropertyOptional({ example: 'Uống nước giữa các hiệp' })
  note?: string;

  @ApiPropertyOptional({ example: '18:00' })
  scheduled_time?: string;

  @ApiPropertyOptional({ example: '18:00' })
  start_time?: string;

  @ApiPropertyOptional({ example: '18:45' })
  end_time?: string;

  @ApiPropertyOptional({ example: 'Ngoài giờ làm' })
  schedule_reason?: string;

  @ApiPropertyOptional({ nullable: true, example: 'https://example.com/run.mp4' })
  demo_video_url?: string | null;

  @ApiPropertyOptional({ nullable: true, example: '🏃' })
  cover_emoji?: string | null;

  @ApiPropertyOptional({ type: [String], example: ['LEGS', 'CARDIO'] })
  muscle_groups?: string[];

  @ApiPropertyOptional({ example: 'EASY' })
  difficulty?: string | null;
}

export class PlanScheduleEntryDto {
  @ApiProperty({ enum: ['MEAL', 'WORKOUT'] })
  type!: 'MEAL' | 'WORKOUT';

  @ApiProperty()
  key!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ example: '18:00' })
  start_time!: string;

  @ApiProperty({ example: '18:45' })
  end_time!: string;
}

export class PlanDayDto extends MacroTotalsDto {
  @ApiProperty({ example: '2026-12-03' })
  date!: string;
  @ApiProperty()
  total_kcal!: number;

  @ApiProperty({ example: 1 })
  day!: number;

  @ApiProperty({ type: [PlanMealDto] })
  meals!: PlanMealDto[];

  @ApiPropertyOptional({ type: PlanWorkoutDto })
  workout?: PlanWorkoutDto;

  @ApiPropertyOptional({ example: 'Ngủ đủ 7 tiếng để phục hồi cơ' })
  tip?: string;

  @ApiPropertyOptional()
  is_workday?: boolean;

  @ApiPropertyOptional({ type: [PlanScheduleEntryDto] })
  schedule?: PlanScheduleEntryDto[];
}

export class SuggestPlanDataDto {
  @ApiProperty({ example: '2026-12-03' })
  start_date!: string;
  @ApiProperty({ example: '2026-12-09' })
  end_date!: string;

  @ApiProperty({ example: 7 })
  duration_days!: number;

  @ApiProperty({ example: 'Giảm ~0.5kg/tuần với thâm hụt 500 kcal/ngày' })
  goal_summary!: string;

  @ApiPropertyOptional({
    example: 8,
    description: 'Số tuần ước tính để đạt mục tiêu (nếu tính được)',
  })
  estimated_weeks?: number;

  @ApiProperty({ type: [PlanDayDto] })
  days!: PlanDayDto[];
}

export class SuggestPlanResponseDto {
  @ApiProperty({ example: true })
  success!: boolean;

  @ApiProperty({ example: 'Gợi ý kế hoạch thành công' })
  message!: string;

  @ApiProperty({ type: SuggestPlanDataDto })
  data!: SuggestPlanDataDto;
}
