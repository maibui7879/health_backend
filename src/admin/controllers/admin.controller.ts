import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { UserRole } from '../../users/entities/user.entity';
import { AdminService } from '../services/admin.service';
import { AdminAuditQueryDto, AdminFoodDto, AdminFoodPatchDto, AdminNotificationQueryDto, AdminUserQueryDto, AdminUserRoleDto, AdminUserStatusDto, AdminWorkoutTemplateDto, AdminWorkoutTemplatePatchDto } from '../dto/admin.dto';

@ApiTags('Admin')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt-access'), RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('dashboard')
  @ApiOperation({ summary: 'Admin dashboard counts' })
  dashboard() { return this.admin.dashboard(); }

  @Get('users')
  @ApiOperation({ summary: 'List users without password hashes' })
  users(@Query() query: AdminUserQueryDto) { return this.admin.listUsers(query); }

  @Get('users/:id')
  user(@Param('id') id: string) { return this.admin.getUser(id); }

  @Patch('users/:id/status')
  setUserStatus(@CurrentUser('sub') adminId: string, @Param('id') id: string, @Body() dto: AdminUserStatusDto) { return this.admin.setUserStatus(adminId, id, dto.status); }

  @Patch('users/:id/role')
  setUserRole(@CurrentUser('sub') adminId: string, @Param('id') id: string, @Body() dto: AdminUserRoleDto) { return this.admin.setUserRole(adminId, id, dto.role); }

  @Get('foods')
  foods(@Query('search') search?: string, @Query('offset') offset = '0', @Query('limit') limit = '50') { return this.admin.listFoods(search, Number(offset), Number(limit)); }

  @Post('foods')
  createFood(@CurrentUser('sub') adminId: string, @Body() dto: AdminFoodDto) { return this.admin.createFood(adminId, dto); }

  @Patch('foods/:id')
  updateFood(@CurrentUser('sub') adminId: string, @Param('id') id: string, @Body() dto: AdminFoodPatchDto) { return this.admin.updateFood(adminId, id, dto); }

  @Get('workout-templates')
  templates(@Query('activity_type') activityType?: string) { return this.admin.listTemplates(activityType); }

  @Post('workout-templates')
  createTemplate(@CurrentUser('sub') adminId: string, @Body() dto: AdminWorkoutTemplateDto) { return this.admin.createTemplate(adminId, dto); }

  @Patch('workout-templates/:id')
  updateTemplate(@CurrentUser('sub') adminId: string, @Param('id') id: string, @Body() dto: AdminWorkoutTemplatePatchDto) { return this.admin.updateTemplate(adminId, id, dto); }

  @Post('workout-templates/:id/deactivate')
  deactivateTemplate(@CurrentUser('sub') adminId: string, @Param('id') id: string) { return this.admin.deactivateTemplate(adminId, id); }

  @Get('audit-logs')
  auditLogs(@Query() query: AdminAuditQueryDto) { return this.admin.listAuditLogs(query); }

  @Get('notifications')
  notifications(@CurrentUser('sub') adminId: string, @Query() query: AdminNotificationQueryDto) {
    return this.admin.listNotifications(adminId, query);
  }

  @Get('notifications/unread-count')
  unreadNotifications(@CurrentUser('sub') adminId: string) {
    return this.admin.unreadNotificationCount(adminId);
  }

  @Patch('notifications/:id/read')
  markNotificationRead(@CurrentUser('sub') adminId: string, @Param('id') id: string) {
    return this.admin.markNotificationRead(adminId, id);
  }

  @Post('notifications/read-all')
  markAllNotificationsRead(@CurrentUser('sub') adminId: string) {
    return this.admin.markAllNotificationsRead(adminId);
  }
}
