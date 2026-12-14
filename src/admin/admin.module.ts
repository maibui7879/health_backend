import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminController } from './controllers/admin.controller';
import { AdminAuditLog } from './entities/admin-audit-log.entity';
import { AdminService } from './services/admin.service';
import { User } from '../users/entities/user.entity';
import { Food } from '../nutrition/entities/food.entity';
import { ExerciseTemplate } from '../workout/entities/exercise-template.entity';
import { ReportCase } from '../moderation/entities/report-case.entity';
import { FoodSubmission } from '../nutrition/entities/food-submission.entity';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([AdminAuditLog, User, Food, ExerciseTemplate, ReportCase, FoodSubmission]),
    NotificationsModule,
  ],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
