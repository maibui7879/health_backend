import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException } from '@nestjs/common';
import { UsersService } from './users.service';
import { User } from '../entities/user.entity';
import { UserProfile } from '../entities/user-profile.entity';
import { UserAllergy } from '../entities/user-allergy.entity';
import { UserSetting } from '../entities/user-setting.entity';
import { UserFoodPreference } from '../entities/user-food-preference.entity';
import { Food } from '../../nutrition/entities/food.entity';
import {
  ActivityLevel,
  GoalType,
  UpdateProfileDto,
} from '../dto/update-profile.dto';
import { localizationMockProvider } from '../../i18n/testing/localization.mock';

describe('UsersService', () => {
  let service: UsersService;

  const mockUserRepo = {
    findOne: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const mockProfileRepo = { findOne: jest.fn(), save: jest.fn() };
  const mockAllergyRepo = { delete: jest.fn(), save: jest.fn() };
  const mockSettingRepo = {
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
  };
  const mockFoodPreferenceRepo = {
    find: jest.fn(),
    delete: jest.fn(),
    save: jest.fn(),
    create: jest.fn((value: unknown) => value),
  };
  const mockFoodRepo = { findOne: jest.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        localizationMockProvider,
        { provide: getRepositoryToken(User), useValue: mockUserRepo },
        { provide: getRepositoryToken(UserProfile), useValue: mockProfileRepo },
        { provide: getRepositoryToken(UserAllergy), useValue: mockAllergyRepo },
        { provide: getRepositoryToken(UserSetting), useValue: mockSettingRepo },
        {
          provide: getRepositoryToken(UserFoodPreference),
          useValue: mockFoodPreferenceRepo,
        },
        { provide: getRepositoryToken(Food), useValue: mockFoodRepo },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getMe', () => {
    it('should return user with relations if found', async () => {
      const mockUser = { id: 'user-id', email: 'test@example.com' };
      mockUserRepo.findOne.mockResolvedValue(mockUser);

      const result = await service.getMe('user-id');

      expect(mockUserRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'user-id' },
        relations: {
          profile: true,
          setting: true,
          allergies: true,
          food_preferences: true,
        },
      });
      expect(result).toEqual(mockUser);
    });

    it('should throw NotFoundException if user not found', async () => {
      mockUserRepo.findOne.mockResolvedValue(null);
      await expect(service.getMe('user-id')).rejects.toThrow(NotFoundException);
    });

    it('should attach bmi when height and weight present', async () => {
      mockUserRepo.findOne.mockResolvedValue({
        id: 'user-id',
        email: 'test@example.com',
        profile: { height_cm: 170, current_weight_kg: 70 },
      });
      const result = await service.getMe('user-id');
      const profile = (result as { profile: Record<string, unknown> }).profile;
      expect(profile.bmi).toBe(24.2);
      expect(profile.bmi_category).toBe('NORMAL');
    });

    it('should not attach bmi when metrics missing', async () => {
      const mockUser = { id: 'user-id', email: 'test@example.com' };
      mockUserRepo.findOne.mockResolvedValue(mockUser);
      const result = await service.getMe('user-id');
      expect(result).toEqual(mockUser);
    });
  });

  describe('updateProfile', () => {
    it('should throw NotFoundException if profile not found', async () => {
      mockProfileRepo.findOne.mockResolvedValue(null);
      await expect(service.updateProfile('user-id', {})).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should update profile and calculate TDEE/Water correctly if all metrics provided', async () => {
      const mockProfile = { user_id: 'user-id' };
      const updateDto: UpdateProfileDto = {
        height_cm: 170,
        current_weight_kg: 70,
        date_of_birth: '1995-01-01',
        gender: 'MALE',
        activity_level: ActivityLevel.MODERATE,
        goal_type: GoalType.LOSE_WEIGHT,
      };

      mockProfileRepo.findOne.mockResolvedValue(mockProfile);
      mockProfileRepo.save.mockImplementation(
        (profile: Record<string, unknown>) => Promise.resolve(profile),
      );

      const result = await service.updateProfile('user-id', updateDto);

      expect(result.height_cm).toEqual(170);
      expect(result.daily_water_target).toEqual(2664);
      expect(result.daily_kcal_target).toBeDefined();
      expect(mockProfileRepo.save).toHaveBeenCalled();
    });

    it('should just update without calculations if metrics are missing', async () => {
      const mockProfile = { user_id: 'user-id' };
      const updateDto: UpdateProfileDto = { height_cm: 170 }; // missing weight/gender/dob

      mockProfileRepo.findOne.mockResolvedValue(mockProfile);
      mockProfileRepo.save.mockImplementation(
        (profile: Record<string, unknown>) => Promise.resolve(profile),
      );

      const result = await service.updateProfile('user-id', updateDto);

      expect(result.height_cm).toEqual(170);
      expect(result.daily_kcal_target).toBeNull();
      expect(mockProfileRepo.save).toHaveBeenCalled();
    });
  });

  describe('updateAllergies', () => {
    it('should clear old allergies and save new ones', async () => {
      const allergies = ['sữa', 'đậu phộng'];
      mockAllergyRepo.delete.mockResolvedValue({ affected: 2 });
      mockAllergyRepo.save.mockResolvedValue([]);

      const result = await service.updateAllergies('user-id', allergies);

      expect(mockAllergyRepo.delete).toHaveBeenCalledWith({
        user_id: 'user-id',
      });
      expect(mockAllergyRepo.save).toHaveBeenCalledTimes(1);
      expect(result).toHaveProperty('message');
    });

    it('should clear old allergies and not save if array is empty', async () => {
      mockAllergyRepo.delete.mockResolvedValue({ affected: 1 });

      const result = await service.updateAllergies('user-id', []);

      expect(mockAllergyRepo.delete).toHaveBeenCalledWith({
        user_id: 'user-id',
      });
      expect(mockAllergyRepo.save).not.toHaveBeenCalled();
      expect(result).toHaveProperty('message');
    });
  });

  describe('getSettings', () => {
    it('should return saved settings if present', async () => {
      const saved = { user_id: 'user-id', locale: 'en' };
      mockSettingRepo.findOne.mockResolvedValue(saved);

      await expect(service.getSettings('user-id')).resolves.toBe(saved);
    });

    it('should return vi defaults if never saved', async () => {
      mockSettingRepo.findOne.mockResolvedValue(null);

      const result = (await service.getSettings('user-id')) as Record<
        string,
        unknown
      >;
      expect(result.locale).toBe('vi');
      expect(result.user_id).toBe('user-id');
    });
  });

  describe('updateAvatar', () => {
    it('should throw NotFoundException if profile not found', async () => {
      mockProfileRepo.findOne.mockResolvedValue(null);
      await expect(service.updateAvatar('user-id', 'f.jpg')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should save avatar url without touching disk for external urls', async () => {
      const existing = {
        user_id: 'user-id',
        avatar_url: 'https://cdn.example.com/a.jpg',
      };
      mockProfileRepo.findOne.mockResolvedValue(existing);
      mockProfileRepo.save.mockImplementation((p: Record<string, unknown>) =>
        Promise.resolve(p),
      );

      const result = (await service.updateAvatar(
        'user-id',
        'user-id-123.jpg',
      )) as Record<string, unknown>;
      expect(result.avatar_url).toBe('/uploads/avatars/user-id-123.jpg');
      expect(mockProfileRepo.save).toHaveBeenCalled();
    });
  });

  describe('updateLocale', () => {
    it('should save locale on existing settings', async () => {
      const existing = { user_id: 'user-id', locale: 'vi' };
      mockSettingRepo.findOne.mockResolvedValue(existing);
      mockSettingRepo.save.mockImplementation((s: Record<string, unknown>) =>
        Promise.resolve(s),
      );

      const result = (await service.updateLocale('user-id', 'en')) as Record<
        string,
        unknown
      >;
      expect(result.locale).toBe('en');
      expect(mockSettingRepo.save).toHaveBeenCalled();
    });
  });
});
