import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AppService } from './app.service';

@Controller()
@ApiTags('System')
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  @ApiOperation({ summary: 'Kiểm tra API đang hoạt động' })
  @ApiResponse({ status: 200, description: 'API đang hoạt động.' })
  getHello(): string {
    return this.appService.getHello();
  }
}
