import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Food } from '../../nutrition/entities/food.entity';
import { ExerciseTemplate } from '../../workout/entities/exercise-template.entity';
import { User, UserRole } from '../../users/entities/user.entity';
import { ReportCase, ReportStatus } from '../../moderation/entities/report-case.entity';
import { FoodSubmission, SubmissionStatus } from '../../nutrition/entities/food-submission.entity';
import { AdminAuditLog } from '../entities/admin-audit-log.entity';
import { AdminAuditQueryDto, AdminFoodDto, AdminFoodPatchDto, AdminUserQueryDto, AdminWorkoutTemplateDto, AdminWorkoutTemplatePatchDto } from '../dto/admin.dto';
import { AdminNotificationQueryDto } from '../dto/admin.dto';
import { NotificationsService } from '../../notifications/services/notifications.service';

@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Food) private readonly foods: Repository<Food>,
    @InjectRepository(ExerciseTemplate) private readonly templates: Repository<ExerciseTemplate>,
    @InjectRepository(ReportCase) private readonly reports: Repository<ReportCase>,
    @InjectRepository(FoodSubmission) private readonly submissions: Repository<FoodSubmission>,
    @InjectRepository(AdminAuditLog) private readonly audit: Repository<AdminAuditLog>,
    private readonly notifications: NotificationsService,
  ) {}

  private async log(adminId: string, action: string, targetType: string, targetId: string | null, metadata?: Record<string, unknown>) {
    await this.audit.save(this.audit.create({ admin_id: adminId, action, target_type: targetType, target_id: targetId, metadata: metadata ?? null }));
  }

  async listUsers(query: AdminUserQueryDto) {
    const qb = this.users.createQueryBuilder('u').select(['u.id', 'u.email', 'u.auth_provider', 'u.status', 'u.role', 'u.created_at', 'u.updated_at']);
    if (query.status) qb.andWhere('u.status = :status', { status: query.status });
    if (query.search?.trim()) qb.andWhere('(u.email ILIKE :search OR u.id::text = :exact)', { search: `%${query.search.trim()}%`, exact: query.search.trim() });
    const [items, total] = await qb.orderBy('u.created_at', 'DESC').skip(query.offset).take(query.limit).getManyAndCount();
    return { items, total, offset: query.offset, limit: query.limit };
  }

  async getUser(id: string) {
    const user = await this.users.findOne({ where: { id }, relations: { profile: true, setting: true, allergies: true, food_preferences: true } });
    if (!user) throw new NotFoundException('User not found');
    const { password_hash: _passwordHash, ...safe } = user;
    return safe;
  }

  async setUserStatus(adminId: string, id: string, status: string) {
    if (adminId === id) throw new ForbiddenException('Admin cannot change own status');
    const user = await this.users.findOne({ where: { id } });
    if (!user) throw new NotFoundException('User not found');
    user.status = status;
    const saved = await this.users.save(user);
    await this.log(adminId, `USER_${status}`, 'USER', id);
    return { id: saved.id, status: saved.status };
  }

  async setUserRole(adminId: string, id: string, role: UserRole) {
    if (adminId === id) throw new ForbiddenException('Admin cannot change own role');
    const user = await this.users.findOne({ where: { id } });
    if (!user) throw new NotFoundException('User not found');
    user.role = role;
    await this.users.save(user);
    await this.log(adminId, 'USER_ROLE_CHANGED', 'USER', id, { role });
    return { id: user.id, role: user.role };
  }

  async listFoods(search?: string, offset = 0, limit = 50) {
    const qb = this.foods.createQueryBuilder('food');
    if (search?.trim()) qb.where('(food.food_name_vi ILIKE :search OR food.food_name_en ILIKE :search OR food.code ILIKE :search)', { search: `%${search.trim()}%` });
    const [items, total] = await qb.orderBy('food.updated_at', 'DESC').skip(offset).take(limit).getManyAndCount();
    return { items, total, offset, limit };
  }

  async createFood(adminId: string, dto: AdminFoodDto) {
    const food = this.foods.create({ ...dto, food_name_vi: dto.food_name_vi.trim(), code: dto.code?.trim() || `ADMIN-${Date.now()}`, source: dto.source ?? 'admin' });
    const saved = await this.foods.save(food);
    await this.log(adminId, 'FOOD_CREATED', 'FOOD', saved.id, { food_name_vi: saved.food_name_vi });
    return saved;
  }

  async updateFood(adminId: string, id: string, dto: AdminFoodPatchDto) {
    const food = await this.foods.findOne({ where: { id } });
    if (!food) throw new NotFoundException('Food not found');
    Object.assign(food, dto);
    const saved = await this.foods.save(food);
    await this.log(adminId, 'FOOD_UPDATED', 'FOOD', id, { fields: Object.keys(dto) });
    return saved;
  }

  async listTemplates(activityType?: string) {
    return this.templates.find({ where: activityType ? { activity_type: activityType as never } : {}, order: { code: 'ASC' } });
  }

  async createTemplate(adminId: string, dto: AdminWorkoutTemplateDto) {
    const code = dto.code.trim();
    const existing = await this.templates.findOne({ where: { code } });
    if (existing) throw new ConflictException('Workout template code already exists');
    const template = await this.templates.save(this.templates.create({ ...dto, code, name_vi: dto.name_vi.trim(), is_active: dto.is_active ?? true }));
    await this.log(adminId, 'WORKOUT_TEMPLATE_CREATED', 'WORKOUT_TEMPLATE', template.id, { code: template.code });
    return template;
  }

  async updateTemplate(adminId: string, id: string, dto: AdminWorkoutTemplatePatchDto) {
    const template = await this.templates.findOne({ where: { id } });
    if (!template) throw new NotFoundException('Workout template not found');
    const patch: AdminWorkoutTemplatePatchDto = { ...dto };
    if (patch.code !== undefined) patch.code = patch.code.trim();
    if (patch.name_vi !== undefined) patch.name_vi = patch.name_vi.trim();
    if (patch.code && patch.code !== template.code) {
      const duplicate = await this.templates.findOne({ where: { code: patch.code } });
      if (duplicate) throw new ConflictException('Workout template code already exists');
    }
    Object.assign(template, patch);
    const saved = await this.templates.save(template);
    await this.log(adminId, 'WORKOUT_TEMPLATE_UPDATED', 'WORKOUT_TEMPLATE', id, { fields: Object.keys(dto) });
    return saved;
  }

  async deactivateTemplate(adminId: string, id: string) {
    return this.updateTemplate(adminId, id, { is_active: false } as AdminWorkoutTemplatePatchDto);
  }

  async dashboard() {
    const [users, activeUsers, foods, templates, pendingReports, pendingFoodSubmissions] = await Promise.all([
      this.users.count(), this.users.count({ where: { status: 'ACTIVE' } }), this.foods.count(), this.templates.count({ where: { is_active: true } }), this.reports.count({ where: { status: ReportStatus.PENDING } }), this.submissions.count({ where: { status: SubmissionStatus.PENDING } }),
    ]);
    return { users, active_users: activeUsers, foods, active_workout_templates: templates, pending_reports: pendingReports, pending_food_submissions: pendingFoodSubmissions };
  }

  listAuditLogs(query: AdminAuditQueryDto) {
    return this.audit.findAndCount({ where: { ...(query.action ? { action: query.action } : {}), ...(query.target_type ? { target_type: query.target_type } : {}), ...(query.admin_id ? { admin_id: query.admin_id } : {}) }, order: { created_at: 'DESC' }, skip: query.offset, take: query.limit }).then(([items, total]) => ({ items, total, offset: query.offset, limit: query.limit }));
  }

  listNotifications(adminId: string, query: AdminNotificationQueryDto) {
    return this.notifications.list(
      adminId,
      query.limit,
      query.offset,
      query.unread === 'true',
    );
  }

  unreadNotificationCount(adminId: string) {
    return this.notifications.unreadCount(adminId);
  }

  markNotificationRead(adminId: string, id: string) {
    return this.notifications.markRead(adminId, id);
  }

  markAllNotificationsRead(adminId: string) {
    return this.notifications.markAllRead(adminId);
  }
}
