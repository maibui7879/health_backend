import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import {
  AcceptConsentDto,
  AddWaterDto,
  HistoryRangeDto,
} from '../dto/wellness.dto';
import { WellnessService } from '../services/wellness.service';

@Controller('wellness')
@ApiTags('Wellness')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt-access'))
export class WellnessController {
  constructor(private readonly service: WellnessService) {}

  @Get('menu-templates')
  @ApiOperation({ summary: 'Lấy mẫu thực đơn phù hợp với hồ sơ người dùng' })
  @ApiResponse({ status: 200, description: 'Danh sách mẫu thực đơn.' })
  templates(@CurrentUser('sub') id: string) {
    return this.service.menuTemplates(id);
  }

  @Get('onboarding')
  @ApiOperation({ summary: 'Lấy trạng thái onboarding của người dùng' })
  @ApiResponse({ status: 200, description: 'Thông tin hoàn tất onboarding.' })
  onboarding(@CurrentUser('sub') id: string) {
    return this.service.onboarding(id);
  }

  @Get('home')
  @ApiOperation({ summary: 'Lấy dữ liệu tổng quan sức khỏe trong ngày' })
  @ApiQuery({
    name: 'date',
    required: false,
    example: '2026-11-22',
    description: 'Ngày cần xem theo định dạng YYYY-MM-DD; mặc định là hôm nay.',
  })
  @ApiResponse({ status: 200, description: 'Dữ liệu tổng quan wellness.' })
  home(@CurrentUser('sub') id: string, @Query('date') date?: string) {
    return this.service.home(id, date);
  }

  @Get('measurements')
  @ApiOperation({ summary: 'Lấy lịch sử số đo sức khỏe' })
  @ApiQuery({ type: HistoryRangeDto })
  @ApiResponse({ status: 200, description: 'Lịch sử số đo trong khoảng ngày.' })
  history(@CurrentUser('sub') id: string, @Query() query: HistoryRangeDto) {
    return this.service.history(id, query);
  }

  @Get('stats')
  @ApiOperation({ summary: 'Lấy thống kê sức khỏe theo khoảng ngày' })
  @ApiQuery({ type: HistoryRangeDto })
  @ApiResponse({ status: 200, description: 'Thống kê sức khỏe.' })
  stats(@CurrentUser('sub') id: string, @Query() query: HistoryRangeDto) {
    return this.service.statistics(id, query);
  }

  @Get('water/streak')
  @ApiOperation({ summary: 'Lấy chuỗi ngày duy trì mục tiêu uống nước' })
  @ApiResponse({ status: 200, description: 'Thông tin streak uống nước.' })
  streak(@CurrentUser('sub') id: string) {
    return this.service.waterStreak(id);
  }

  @Get('water')
  @ApiOperation({ summary: 'Lấy nhật ký uống nước theo ngày' })
  @ApiQuery({
    name: 'date',
    required: false,
    example: '2026-11-22',
    description: 'Ngày cần lấy theo định dạng YYYY-MM-DD; mặc định là hôm nay.',
  })
  @ApiResponse({
    status: 200,
    description: 'Danh sách lần ghi nhận uống nước.',
  })
  water(@CurrentUser('sub') id: string, @Query('date') date?: string) {
    return this.service.waterEntries(id, date);
  }

  @Post('water')
  @ApiOperation({ summary: 'Ghi nhận lượng nước hoặc đồ uống đã dùng' })
  @ApiBody({ type: AddWaterDto })
  @ApiResponse({ status: 201, description: 'Đã lưu nhật ký đồ uống.' })
  addWater(@CurrentUser('sub') id: string, @Body() body: AddWaterDto) {
    return this.service.addWater(id, body);
  }

  @Delete('water/:id')
  @ApiOperation({ summary: 'Xóa một lần ghi nhận uống nước' })
  @ApiResponse({ status: 200, description: 'Đã xóa bản ghi uống nước.' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy bản ghi.' })
  deleteWater(
    @CurrentUser('sub') user: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.deleteWater(user, id);
  }

  @Get('consent')
  @ApiOperation({ summary: 'Lấy trạng thái đồng ý điều khoản sức khỏe' })
  @ApiResponse({ status: 200, description: 'Trạng thái đồng ý hiện tại.' })
  consent(@CurrentUser('sub') id: string) {
    return this.service.consent(id);
  }

  @Post('consent')
  @ApiOperation({ summary: 'Ghi nhận đồng ý điều khoản sức khỏe' })
  @ApiBody({ type: AcceptConsentDto })
  @ApiResponse({ status: 201, description: 'Đã ghi nhận trạng thái đồng ý.' })
  accept(@CurrentUser('sub') id: string, @Body() body: AcceptConsentDto) {
    return this.service.acceptConsent(id, body.version);
  }
}
