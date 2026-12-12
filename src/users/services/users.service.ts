import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { unlink } from 'fs/promises';
import { join } from 'path';
import { Repository } from 'typeorm';
import { User } from '../entities/user.entity';
import { UserProfile } from '../entities/user-profile.entity';
import { UserAllergy } from '../entities/user-allergy.entity';
import { UserSetting } from '../entities/user-setting.entity';
import {
  FoodPreferenceKind,
  UserFoodPreference,
} from '../entities/user-food-preference.entity';
import { Food } from '../../nutrition/entities/food.entity';
import {
  FoodPreferenceInputDto,
  UpdateFoodPreferencesDto,
} from '../dto/update-food-preferences.dto';
import { UpdateProfileDto } from '../dto/update-profile.dto';
import { UpdateSettingDto } from '../dto/update-setting.dto';
import { LocalizationService } from '../../i18n/services/localization.service';
import { bmiCategory, calcBmi } from '../utils/bmi';
import { healthMetrics } from '../utils/health-metrics';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private userRepo: Repository<User>,
    @InjectRepository(UserProfile) private profileRepo: Repository<UserProfile>,
    @InjectRepository(UserAllergy) private allergyRepo: Repository<UserAllergy>,
    @InjectRepository(UserSetting)
    private settingRepo: Repository<UserSetting>,
    @InjectRepository(UserFoodPreference)
    private foodPreferenceRepo: Repository<UserFoodPreference>,
    @InjectRepository(Food)
    private foodRepo: Repository<Food>,
    private readonly i18n: LocalizationService,
  ) {}

  async getMe(userId: string) {
    const user = await this.userRepo.findOne({
      where: { id: userId },
      relations: {
        profile: true,
        setting: true,
        allergies: true,
        food_preferences: true,
      },
    });

    if (!user) {
      throw new NotFoundException(this.i18n.t('users.notFound'));
    }

    // Không bao giờ trả password_hash ra API
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { password_hash, ...safeUser } = user;
    // BMI tính lúc đọc (không lưu DB): chỉ gắn khi đủ số liệu để
    // không đổi shape response của user chưa nhập chiều cao/cân nặng.
    const bmi = calcBmi(
      user.profile?.height_cm,
      user.profile?.current_weight_kg,
    );
    if (bmi === null || !user.profile) {
      return safeUser;
    }
    return {
      ...safeUser,
      profile: {
        ...user.profile,
        ...healthMetrics(user.profile),
        bmi,
        bmi_category: bmiCategory(bmi),
      },
    };
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const profile = await this.profileRepo.findOne({
      where: { user_id: userId },
    });

    if (!profile) {
      throw new NotFoundException(this.i18n.t('users.profileNotFound'));
    }

    // Bỏ key undefined (class-transformer tạo đủ props) để partial update
    // không ghi đè các field khác thành null.
    for (const key of Object.keys(dto) as (keyof UpdateProfileDto)[]) {
      if (dto[key] === undefined) delete dto[key];
    }
    Object.assign(profile, dto);
    if (profile.date_of_birth && new Date(profile.date_of_birth) > new Date()) {
      throw new BadRequestException('Ngày sinh không được ở tương lai.');
    }
    const metrics = healthMetrics(profile);
    profile.bmr = metrics.bmr;
    profile.tdee = metrics.tdee;
    profile.daily_kcal_target = metrics.daily_kcal_target as number;
    profile.daily_water_target = metrics.daily_water_target as number;

    return this.profileRepo.save(profile);
  }

  async updateAvatar(userId: string, filename: string) {
    const profile = await this.profileRepo.findOne({
      where: { user_id: userId },
    });

    if (!profile) {
      throw new NotFoundException(this.i18n.t('users.profileNotFound'));
    }

    // Xóa file avatar local cũ (nếu có) để khỏi rác disk.
    const oldUrl = profile.avatar_url ?? '';
    if (oldUrl.startsWith('/uploads/')) {
      const uploadDir =
        process.env.UPLOAD_DIR ?? join(process.cwd(), 'uploads');
      await unlink(join(uploadDir, oldUrl.replace('/uploads/', ''))).catch(
        () => undefined,
      );
    }

    profile.avatar_url = `/uploads/avatars/${filename}`;
    return this.profileRepo.save(profile);
  }

  async updateAllergies(userId: string, allergies: string[]) {
    await this.allergyRepo.delete({ user_id: userId });

    const newAllergies = allergies.map((name) => {
      const allergy = new UserAllergy();
      allergy.user_id = userId;
      allergy.allergen_name = name;
      return allergy;
    });

    if (newAllergies.length > 0) {
      await this.allergyRepo.save(newAllergies);
    }

    return { message: this.i18n.t('users.allergiesUpdated') };
  }

  async getFoodPreferences(userId: string) {
    return this.foodPreferenceRepo.find({
      where: { user_id: userId },
      order: { created_at: 'DESC' },
    });
  }

  async updateFoodPreferences(
    userId: string,
    dto: UpdateFoodPreferencesDto,
  ) {
    const isLegacyDislikeUpdate = dto.food_preferences === undefined;
    const items: FoodPreferenceInputDto[] = dto.food_preferences ??
      (dto.disliked_foods ?? []).map((item) => ({
        ...item,
        preference: FoodPreferenceKind.DISLIKE,
      }));
    const prepared: Array<Partial<UserFoodPreference>> = [];
    const seen = new Set<string>();

    for (const item of items) {
      let foodId: string | null = null;
      let foodNameVi = item.food_name_vi?.trim() ?? '';
      let foodNameEn: string | null = null;
      let nutrition = {
        kcal_100g: 0,
        protein_100g: 0,
        carbs_100g: 0,
        fat_100g: 0,
      };

      if (item.food_id) {
        const food = await this.foodRepo.findOne({ where: { id: item.food_id } });
        if (!food) {
          throw new NotFoundException(this.i18n.t('foods.notFound'));
        }
        foodId = food.id;
        foodNameVi = (food.display_name_vi || food.food_name_vi).trim();
        foodNameEn = food.food_name_en?.trim() || null;
        nutrition = {
          kcal_100g: food.kcal_100g,
          protein_100g: food.protein_100g,
          carbs_100g: food.carbs_100g,
          fat_100g: food.fat_100g,
        };
      }

      if (!foodNameVi) {
        throw new BadRequestException('food_name_vi hoặc food_id là bắt buộc.');
      }

      const nameKey = foodNameVi.toLocaleLowerCase().replace(/\s+/g, ' ');
      if (seen.has(nameKey)) continue;
      seen.add(nameKey);
      prepared.push({
        user_id: userId,
        food_id: foodId,
        food_name_vi: foodNameVi,
        food_name_en: foodNameEn,
        name_key: nameKey,
        preference: item.preference,
        ...nutrition,
        note: null,
      });
    }

    await this.foodPreferenceRepo.delete(
      isLegacyDislikeUpdate
        ? { user_id: userId, preference: FoodPreferenceKind.DISLIKE }
        : { user_id: userId },
    );
    if (prepared.length > 0) {
      await this.foodPreferenceRepo.save(
        prepared.map(item => this.foodPreferenceRepo.create(item)),
      );
    }
    return this.getFoodPreferences(userId);
  }

  async updateSettings(userId: string, dto: UpdateSettingDto) {
    let setting = await this.settingRepo.findOne({
      where: { user_id: userId },
    });

    if (!setting) {
      setting = this.settingRepo.create({ user_id: userId, ...dto });
    } else {
      for (const key of Object.keys(dto) as (keyof UpdateSettingDto)[]) {
        if (dto[key] === undefined) delete dto[key];
      }
      Object.assign(setting, dto);
    }

    if (
      (setting.water_start_time ?? '11:00') >=
      (setting.water_end_time ?? '20:30')
    ) {
      throw new BadRequestException('Giờ bắt đầu phải trước giờ kết thúc.');
    }
    if (
      dto.meal_times &&
      Object.entries(dto.meal_times).some(
        ([key, value]) =>
          !['breakfast', 'lunch', 'dinner'].includes(key) ||
          !/^([01]\d|2[0-3]):[0-5]\d$/.test(value),
      )
    ) {
      throw new BadRequestException('Giờ ăn không hợp lệ.');
    }

    if (dto.schedule_preferences) {
      const schedule = dto.schedule_preferences;
      const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
      const timeKeys = ['wake_time', 'sleep_time', 'work_start_time', 'work_end_time'] as const;
      if (timeKeys.some((key) => schedule[key] != null && !timePattern.test(String(schedule[key])))) {
        throw new BadRequestException('Khung giờ sinh hoạt không hợp lệ.');
      }
      if (schedule.work_days && (
        !Array.isArray(schedule.work_days) ||
        schedule.work_days.some((day) => !Number.isInteger(day) || day < 1 || day > 7)
      )) {
        throw new BadRequestException('Ngày làm việc không hợp lệ.');
      }
      const preferences = ['AUTO', 'BEFORE_WORK', 'LUNCH', 'AFTER_WORK', 'EVENING'];
      if (schedule.workout_preference && !preferences.includes(schedule.workout_preference)) {
        throw new BadRequestException('Ưu tiên giờ tập không hợp lệ.');
      }
    }

    return this.settingRepo.save(setting);
  }

  async getSettings(userId: string) {
    const setting = await this.settingRepo.findOne({
      where: { user_id: userId },
    });

    // Chưa từng lưu settings → trả defaults khớp entity, không 404
    // để mobile luôn có locale dùng ngay.
    return (
      setting ?? {
        user_id: userId,
        remind_water: true,
        water_interval_mins: 120,
        remind_meals: true,
        meal_times: null,
        locale: 'vi',
        show_water: true,
        show_calories: true,
        show_workout: true,
        water_start_time: '11:00',
        water_end_time: '20:30',
        schedule_preferences: {
          wake_time: '06:30',
          sleep_time: '23:00',
          work_start_time: null,
          work_end_time: null,
          work_days: [1, 2, 3, 4, 5],
          workout_preference: 'AUTO',
        },
      }
    );
  }

  async updateLocale(userId: string, locale: string) {
    return this.updateSettings(userId, { locale });
  }

  async updateDeviceToken(userId: string, deviceToken: string) {
    await this.userRepo.update(userId, { device_token: deviceToken });
    return { message: this.i18n.t('users.deviceTokenUpdated') };
  }

  async deleteAccount(userId: string) {
    await this.userRepo.delete(userId);
    return { message: this.i18n.t('users.accountDeleted') };
  }
}
