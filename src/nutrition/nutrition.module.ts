import { ReplanService } from './services/replan.service';
import { PlanCheckInService } from './services/plan-check-in.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NotificationsModule } from '../notifications/notifications.module';
import { UsersModule } from '../users/users.module';
import { DailyNutrition } from './entities/daily-nutrition.entity';
import { FavoriteFood } from './entities/favorite-food.entity';
import { Food } from './entities/food.entity';
import { Meal } from './entities/meal.entity';
import { MealItem } from './entities/meal-item.entity';
import { NutritionPlan } from './entities/nutrition-plan.entity';
import { DailyLog } from '../tracking/entities/daily-log.entity';
import { Workout } from '../workout/entities/workout.entity';
import { InsightsModule } from '../insights/insights.module';
import { SuggestService } from './services/suggest.service';
import { NutritionController } from './controllers/nutrition.controller';
import { NutritionService } from './services/nutrition.service';
import { NutritionPlansController } from './controllers/plans.controller';
import { NutritionPlansService } from './services/plans.service';
import { FoodsController } from './controllers/foods.controller';
import { FoodsService } from './services/foods.service';
import { FavoritesController } from './controllers/favorites.controller';
import { FavoritesService } from './services/favorites.service';
import { FoodSubmission } from './entities/food-submission.entity';
import { ModerationController } from './controllers/moderation.controller';
import { ModerationService } from './services/moderation.service';
import { UserFoodPreference } from '../users/entities/user-food-preference.entity';
import { PlanDailySummaryService } from './services/plan-daily-summary.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      DailyNutrition,
      Meal,
      MealItem,
      NutritionPlan,
      Workout,
      DailyLog,
      Food,
      FavoriteFood,
      FoodSubmission,
      UserFoodPreference,
    ]),
    UsersModule,
    InsightsModule,
    NotificationsModule,
  ],
  controllers: [
    NutritionController,
    NutritionPlansController,
    FoodsController,
    FavoritesController,
    ModerationController,
  ],
  providers: [
    NutritionService,
    NutritionPlansService,
    PlanCheckInService,
    ReplanService,
    FoodsService,
    FavoritesService,
    SuggestService,
    ModerationService,
    PlanDailySummaryService,
  ],
  exports: [NutritionService, NutritionPlansService],
})
export class NutritionModule {}
