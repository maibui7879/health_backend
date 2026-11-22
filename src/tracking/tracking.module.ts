import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersModule } from '../users/users.module';
import { TrackingController } from './controllers/tracking.controller';
import { TrackingService } from './services/tracking.service';
import { DailyLog } from './entities/daily-log.entity';

@Module({
  imports: [TypeOrmModule.forFeature([DailyLog]), UsersModule],
  controllers: [TrackingController],
  providers: [TrackingService],
})
export class TrackingModule {}
