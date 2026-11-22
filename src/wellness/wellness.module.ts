import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../users/entities/user.entity';
import { UsersModule } from '../users/users.module';
import { WellnessController } from './controllers/wellness.controller';
import { WellnessService } from './services/wellness.service';

@Module({
  imports: [TypeOrmModule.forFeature([User]), UsersModule],
  controllers: [WellnessController],
  providers: [WellnessService],
})
export class WellnessModule {}
