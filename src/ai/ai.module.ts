import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { InsightsModule } from '../insights/insights.module';
import { NutritionModule } from '../nutrition/nutrition.module';
import { DailyLog } from '../tracking/entities/daily-log.entity';
import { UsersModule } from '../users/users.module';
import { Workout } from '../workout/entities/workout.entity';
import { ExerciseTemplate } from '../workout/entities/exercise-template.entity';
import { AiChatController } from './controllers/ai-chat.controller';
import { AiChatService } from './services/ai-chat.service';
import { AiController } from './controllers/ai.controller';
import { AiService } from './services/ai.service';
import { AiPlanSuggestionService } from './services/ai-plan-suggestion.service';
import { AiConversation } from './entities/ai-conversation.entity';
import { AiMessage } from './entities/ai-message.entity';

@Module({
  imports: [
    ConfigModule,
    UsersModule,
    NutritionModule,
    InsightsModule,
    TypeOrmModule.forFeature([
      AiConversation,
      AiMessage,
      DailyLog,
      Workout,
      ExerciseTemplate,
    ]),
  ],
  controllers: [AiController, AiChatController],
  providers: [AiService, AiChatService, AiPlanSuggestionService],
  exports: [AiService, AiChatService],
})
export class AiModule {}
