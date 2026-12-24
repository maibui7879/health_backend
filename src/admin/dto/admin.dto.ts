import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';
import { ExerciseDifficulty } from '../../workout/entities/exercise-template.entity';
import { ActivityType } from '../../workout/entities/workout.entity';
import { UserRole } from '../../users/entities/user.entity';

export class AdminUserQueryDto {
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsIn(['ACTIVE', 'BANNED']) status?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) offset = 0;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
}

export class AdminUserStatusDto {
  @IsIn(['ACTIVE', 'BANNED']) status!: string;
}

export class AdminUserRoleDto {
  @IsEnum(UserRole) role!: UserRole;
}

export class AdminFoodDto {
  @IsString() food_name_vi!: string;
  @IsOptional() @IsString() food_name_en?: string;
  @IsOptional() @IsString() code?: string;
  @IsOptional() @IsString() display_name_vi?: string;
  @Type(() => Number) @IsNumber() @Min(0) kcal_100g!: number;
  @Type(() => Number) @IsNumber() @Min(0) protein_100g!: number;
  @Type(() => Number) @IsNumber() @Min(0) carbs_100g!: number;
  @Type(() => Number) @IsNumber() @Min(0) fat_100g!: number;
  @IsOptional() @IsString() source?: string;
  @IsOptional() @IsString() image_url?: string;
  @IsOptional() @IsString() image_credit?: string;
}

export class AdminFoodPatchDto {
  @IsOptional() @IsString() food_name_vi?: string;
  @IsOptional() @IsString() food_name_en?: string;
  @IsOptional() @IsString() display_name_vi?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) kcal_100g?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) protein_100g?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) carbs_100g?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) fat_100g?: number;
  @IsOptional() @IsString() source?: string;
  @IsOptional() @IsString() image_url?: string;
  @IsOptional() @IsString() image_credit?: string;
}

export class AdminWorkoutTemplateDto {
  @IsString() code!: string;
  @IsEnum(ActivityType) activity_type!: ActivityType;
  @IsString() name_vi!: string;
  @IsOptional() @IsString() name_en?: string;
  @IsOptional() @IsString({ each: true }) muscle_groups?: string[];
  @IsEnum(ExerciseDifficulty) difficulty!: ExerciseDifficulty;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) default_duration_minutes?: number;
  @IsOptional() @IsString() demo_video_url?: string;
  @IsOptional() @IsString() cover_emoji?: string;
  @IsOptional() @IsBoolean() is_active?: boolean;
}

export class AdminWorkoutTemplatePatchDto {
  @IsOptional() @IsString() code?: string;
  @IsOptional() @IsEnum(ActivityType) activity_type?: ActivityType;
  @IsOptional() @IsString() name_vi?: string;
  @IsOptional() @IsString() name_en?: string | null;
  @IsOptional() @IsString({ each: true }) muscle_groups?: string[];
  @IsOptional() @IsEnum(ExerciseDifficulty) difficulty?: ExerciseDifficulty;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) default_duration_minutes?: number | null;
  @IsOptional() @IsString() demo_video_url?: string | null;
  @IsOptional() @IsString() cover_emoji?: string | null;
  @IsOptional() @IsBoolean() is_active?: boolean;
}

export class AdminAuditQueryDto {
  @IsOptional() @IsString() action?: string;
  @IsOptional() @IsString() target_type?: string;
  @IsOptional() @IsUUID() admin_id?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) offset = 0;
  @IsOptional() @Type(() => Number) @IsInt() @Max(100) @Min(1) limit = 50;
}

export class AdminNotificationQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) offset = 0;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit = 20;
  @IsOptional() @IsIn(['true', 'false']) unread?: string;
}
