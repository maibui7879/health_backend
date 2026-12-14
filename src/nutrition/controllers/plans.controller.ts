import { ReplanService } from '../services/replan.service';
import { ApplyReplanDto, ReplanPreviewDto } from '../dto/replan.dto';
import { FinishPlanMealDto, PlanMealKeyDto } from '../dto/finish-plan-meal.dto';
import { PlanCheckInService } from '../services/plan-check-in.service';
import { CheckInPlanDto } from '../dto/check-in-plan.dto';
import { CheckInPlanWorkoutDto } from '../dto/check-in-plan-workout.dto';
import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import {
  AdherenceQueryDto,
  CloneTemplateDto,
  CreatePlanDto,
  PlanQueryDto,
  PublishTemplateDto,
  TemplateQueryDto,
  UpdatePlanDto,
} from '../dto/plan.dto';
import { NutritionPlansService } from '../services/plans.service';
import { PlanDailySummaryService } from '../services/plan-daily-summary.service';

@ApiTags('Nutrition')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt-access'))
@Controller('nutrition')
export class NutritionPlansController {
  constructor(
    private readonly plansService: NutritionPlansService,
    private readonly checkIns: PlanCheckInService,
    private readonly replans: ReplanService,
    private readonly dailySummaries: PlanDailySummaryService,
  ) {}

  @Post('plans/:id/replan-preview')
  @ApiOperation({ summary: 'Xem trước điều chỉnh khẩu phần các bữa chưa ăn' })
  replanPreview(
    @CurrentUser('sub') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReplanPreviewDto,
  ) {
    return this.replans.preview(userId, id, dto);
  }

  @Post('plans/:id/replan-apply')
  @ApiOperation({ summary: 'Áp dụng bản điều chỉnh; giữ lịch sử và cùng plan' })
  replanApply(
    @CurrentUser('sub') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApplyReplanDto,
  ) {
    return this.replans.apply(userId, id, dto.preview_id);
  }

  @Post('plans/:id/meals/finish')
  @ApiOperation({ summary: 'Kết thúc bữa, không tự ghi thêm món chưa ăn' })
  finishMeal(
    @CurrentUser('sub') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: FinishPlanMealDto,
  ) {
    return this.checkIns.mealState(userId, id, dto, 'finish');
  }

  @Post('plans/:id/meals/reopen')
  @ApiOperation({ summary: 'Mở lại bữa để ghi thêm món' })
  reopenMeal(
    @CurrentUser('sub') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PlanMealKeyDto,
  ) {
    return this.checkIns.mealState(userId, id, dto, 'reopen');
  }

  @Get('plans/:id/meals/state')
  @ApiOperation({ summary: 'Trạng thái bữa và đối chiếu thực ăn với kế hoạch' })
  mealState(
    @CurrentUser('sub') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() dto: PlanMealKeyDto,
  ) {
    return this.checkIns.mealState(userId, id, dto, 'read');
  }

  @Post('plans/:id/check-ins')
  @ApiOperation({
    summary: 'Check-in món trong plan theo khối lượng đã ăn (gram)',
  })
  @ApiResponse({ status: 409, description: 'Món đã được check-in.' })
  checkIn(
    @CurrentUser('sub') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CheckInPlanDto,
  ) {
    return this.checkIns.checkIn(userId, id, dto);
  }

  @Post('plans/:id/workouts/check-in')
  @ApiOperation({ summary: 'Hoàn thành workout item trong plan và tính vào streak' })
  checkInWorkout(
    @CurrentUser('sub') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CheckInPlanWorkoutDto,
  ) {
    return this.checkIns.checkInWorkout(userId, id, dto);
  }

  @Post('plans/:id/workouts/reopen')
  @ApiOperation({ summary: 'Mở lại workout item đã check-in để cập nhật trạng thái' })
  reopenWorkout(
    @CurrentUser('sub') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CheckInPlanWorkoutDto,
  ) {
    return this.checkIns.reopenWorkout(userId, id, dto);
  }

  @Get('plans/:id/workouts/state')
  @ApiOperation({ summary: 'Lấy trạng thái workout item trong plan' })
  workoutState(
    @CurrentUser('sub') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() dto: CheckInPlanWorkoutDto,
  ) {
    return this.checkIns.workoutState(userId, id, dto);
  }

  @Post('plans')
  @ApiOperation({
    summary: 'Lưu plan đang theo (từ output suggest-plan)',
  })
  @ApiBody({ type: CreatePlanDto })
  @ApiResponse({ status: 201, description: 'Lưu plan thành công.' })
  @ApiResponse({ status: 400, description: 'Khoảng ngày không hợp lệ.' })
  create(@CurrentUser('sub') userId: string, @Body() dto: CreatePlanDto) {
    return this.plansService.create(userId, dto);
  }

  @Get('plans')
  @ApiOperation({ summary: 'Danh sách plan (mặc định chỉ ACTIVE)' })
  list(@CurrentUser('sub') userId: string, @Query() query: PlanQueryDto) {
    return this.plansService.list(userId, query);
  }

  @Get('plans/templates')
  @ApiOperation({ summary: 'Gallery mẫu plan cộng đồng' })
  templates(@Query() query: TemplateQueryDto) {
    return this.plansService.listTemplates(query);
  }

  @Post('plans/templates/:id/clone')
  @ApiOperation({ summary: 'Bê mẫu về thành plan của mình' })
  @ApiResponse({ status: 201, description: 'Bê mẫu thành công.' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy mẫu.' })
  clone(
    @CurrentUser('sub') userId: string,
    @Param('id') id: string,
    @Body() dto: CloneTemplateDto,
  ) {
    return this.plansService.clone(userId, id, dto);
  }

  @Post('plans/:id/publish')
  @ApiOperation({ summary: 'Đăng plan COMPLETED thành mẫu chia sẻ' })
  @ApiResponse({ status: 201, description: 'Đăng mẫu thành công.' })
  @ApiResponse({
    status: 400,
    description: 'Chưa hoàn thành / điểm tuân thủ thấp.',
  })
  publish(
    @CurrentUser('sub') userId: string,
    @Param('id') id: string,
    @Body() dto: PublishTemplateDto,
  ) {
    return this.plansService.publish(userId, id, dto);
  }

  @Get('plans/active/adherence')
  @ApiOperation({ summary: 'So plan ACTIVE vs thực tế trong 1 ngày' })
  activeAdherence(
    @CurrentUser('sub') userId: string,
    @Query() query: AdherenceQueryDto,
  ) {
    return this.plansService.adherence(userId, query.date);
  }

  @Get('plans/:id/adherence')
  @ApiOperation({ summary: 'So plan vs thực tế trong 1 ngày + chấm điểm' })
  @ApiResponse({ status: 404, description: 'Không có plan / ngày ngoài plan.' })
  adherence(
    @CurrentUser('sub') userId: string,
    @Param('id') id: string,
    @Query() query: AdherenceQueryDto,
  ) {
    return this.plansService.adherence(userId, query.date, id);
  }

  @Get('plans/:id')
  @ApiOperation({ summary: 'Chi tiết 1 plan' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy kế hoạch.' })
  getOne(@CurrentUser('sub') userId: string, @Param('id') id: string) {
    return this.plansService.getOne(userId, id);
  }

  @Get('plans/:id/daily-summary')
  @ApiOperation({ summary: 'Tổng kết plan của một ngày đã chốt' })
  dailySummary(
    @CurrentUser('sub') userId: string,
    @Param('id') id: string,
    @Query('date') date: string,
  ) {
    return this.dailySummaries.getSummary(userId, id, date);
  }

  @Patch('plans/:id')
  @ApiOperation({ summary: 'Hoàn thành / bỏ / kích hoạt lại plan' })
  update(
    @CurrentUser('sub') userId: string,
    @Param('id') id: string,
    @Body() dto: UpdatePlanDto,
  ) {
    return this.plansService.update(userId, id, dto);
  }
}
