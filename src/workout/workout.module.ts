import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DailyNutrition } from '../nutrition/entities/daily-nutrition.entity';
import { InsightsModule } from '../insights/insights.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { WorkoutController } from './controllers/workout.controller';
import { ExerciseTemplatesService } from './services/exercise-templates.service';
import { SuggestWorkoutService } from './services/suggest-workout.service';
import { WorkoutGoalsService } from './services/workout-goals.service';
import { WorkoutService } from './services/workout.service';
import { ExerciseTemplate } from './entities/exercise-template.entity';
import { WorkoutGoal } from './entities/workout-goal.entity';
import { Workout } from './entities/workout.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Workout,
      DailyNutrition,
      ExerciseTemplate,
      WorkoutGoal,
    ]),
    InsightsModule,
    NotificationsModule,
  ],
  controllers: [WorkoutController],
  providers: [
    WorkoutService,
    SuggestWorkoutService,
    ExerciseTemplatesService,
    WorkoutGoalsService,
  ],
})
export class WorkoutModule {}
