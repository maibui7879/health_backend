import { Module } from '@nestjs/common';
import { LegalController } from './controllers/legal.controller';

@Module({
  controllers: [LegalController],
})
export class LegalModule {}
