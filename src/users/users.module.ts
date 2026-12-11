import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersController } from './controllers/users.controller';
import { UsersService } from './services/users.service';
import { UserAllergy } from './entities/user-allergy.entity';
import { UserProfile } from './entities/user-profile.entity';
import { UserSetting } from './entities/user-setting.entity';
import { User } from './entities/user.entity';
import { UserFoodPreference } from './entities/user-food-preference.entity';
import { Food } from '../nutrition/entities/food.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      UserProfile,
      UserSetting,
      UserAllergy,
      UserFoodPreference,
      Food,
    ]),
  ],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
