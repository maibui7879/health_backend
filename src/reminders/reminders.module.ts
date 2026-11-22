import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PushService } from '../common/push/push.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { User } from '../users/entities/user.entity';
import { UserSetting } from '../users/entities/user-setting.entity';
import { Reminder } from './entities/reminder.entity';
import { RemindersController } from './controllers/reminders.controller';
import { RemindersService } from './services/reminders.service';
import { AutomaticRemindersService } from './services/automatic-reminders.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Reminder, User, UserSetting]),
    NotificationsModule,
  ],
  controllers: [RemindersController],
  providers: [RemindersService, AutomaticRemindersService, PushService],
  exports: [RemindersService],
})
export class RemindersModule {}
