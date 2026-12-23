import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { createHash } from 'crypto';
import { dateRange, localDate } from '../../common/utils/local-date';
import { UsersService } from '../../users/services/users.service';
import { ReplanPreviewDto } from '../dto/replan.dto';
import { NutritionPlan, PlanStatus } from '../entities/nutrition-plan.entity';
import {
  adjustRemaining,
  ReplanDay,
  ReplanState,
  ReplanWorkoutActual,
} from '../utils/replan';

@Injectable()
export class ReplanService {
  constructor(
    @InjectRepository(NutritionPlan)
    private readonly plans: Repository<NutritionPlan>,
    private readonly users: UsersService,
  ) {}

  private async context(manager: EntityManager, userId: string, id: string) {
    const plan = await manager
      .getRepository(NutritionPlan)
      .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!plan) throw new NotFoundException('Không tìm thấy kế hoạch.');
    if (plan.user_id !== userId)
      throw new ForbiddenException('Kế hoạch không thuộc người dùng.');
    if (plan.is_template || plan.status !== PlanStatus.ACTIVE)
      throw new BadRequestException('Chỉ điều chỉnh kế hoạch đang theo.');
    const diary = await manager.query<
      {
        id: string;
        date: string;
        meal_type: string;
        kcal: number;
        items: unknown;
      }[]
    >(
      `SELECT m.id,to_char(d.date,'YYYY-MM-DD') AS date,m.meal_type,m.meal_kcal AS kcal,
      COALESCE((SELECT jsonb_agg(to_jsonb(i) ORDER BY i.id) FROM meal_items i WHERE i.meal_id=m.id),'[]'::jsonb) AS items
      FROM meals m JOIN daily_nutritions d ON d.id=m.daily_nutrition_id
      WHERE d.user_id=$1 AND d.date BETWEEN $2 AND $3 ORDER BY d.date,m.id`,
      [userId, plan.date_from, plan.date_to],
    );
    const states = await manager.query<ReplanState[]>(
      `SELECT to_char(date,'YYYY-MM-DD') AS date,meal_index,status FROM plan_meal_states WHERE plan_id=$1 ORDER BY date,meal_index`,
      [id],
    );
    const workoutActual = await manager.query<ReplanWorkoutActual[]>(
      `SELECT date::text AS date, COALESCE(SUM(burned_kcal), 0)::float AS burned_kcal
       FROM workouts
       WHERE user_id=$1 AND date BETWEEN $2 AND $3
       GROUP BY date
       ORDER BY date`,
      [userId, plan.date_from, plan.date_to],
    );
    const me = await this.users.getMe(userId);
    const target = Number(me.profile?.daily_kcal_target);
    const schedulePreferences = me.setting?.schedule_preferences ?? null;
    const fingerprint = createHash('sha256')
      .update(
        JSON.stringify({
          plan,
          diary,
          states,
          target,
          schedulePreferences,
          today: localDate(),
        }),
      )
      .digest('hex');
    return {
      plan,
      diary,
      states,
      target,
      workoutActual,
      schedulePreferences,
      fingerprint,
    };
  }

  async preview(userId: string, id: string, dto: ReplanPreviewDto) {
    dateRange(dto.date, dto.date);
    if (dto.date < localDate())
      throw new BadRequestException('Chỉ điều chỉnh từ hôm nay trở đi.');
    return this.plans.manager.transaction('SERIALIZABLE', async (manager) => {
      const {
        plan,
        diary,
        states,
        target,
        workoutActual,
        schedulePreferences,
        fingerprint,
      } = await this.context(manager, userId, id);
      if (dto.date < plan.date_from || dto.date > plan.date_to)
        throw new BadRequestException('Ngày bắt đầu nằm ngoài kế hoạch.');
      const result = adjustRemaining(
        plan.items as ReplanDay[],
        plan.date_from,
        dto,
        diary,
        states,
        target,
        workoutActual,
        schedulePreferences,
      );
      const after = {
        ...result,
        goal_snapshot: {
          ...(plan.goal_snapshot ?? {}),
          daily_kcal_target: target,
        },
      };
      const rows = await manager.query<{ id: string; expires_at: Date }[]>(
        `INSERT INTO nutrition_plan_revisions(plan_id,user_id,input,fingerprint,before_plan,after_plan) VALUES ($1,$2,$3::jsonb,$4,$5::jsonb,$6::jsonb) RETURNING id,expires_at`,
        [
          id,
          userId,
          JSON.stringify(dto),
          fingerprint,
          JSON.stringify(plan),
          JSON.stringify(after),
        ],
      );
      return {
        preview_id: rows[0].id,
        expires_at: rows[0].expires_at,
        plan_id: id,
        applied: false,
        ...after,
      };
    });
  }

  async apply(userId: string, id: string, previewId: string) {
    return this.plans.manager.transaction('SERIALIZABLE', async (manager) => {
      const context = await this.context(manager, userId, id);
      const rows = await manager.query<
        {
          after_plan: {
            items: unknown[];
            date_to: string;
            goal_snapshot: Record<string, unknown>;
          };
          fingerprint: string;
          applied_at: Date | null;
          expired: boolean;
        }[]
      >(
        `SELECT after_plan,fingerprint,applied_at,(expires_at < now()) AS expired FROM nutrition_plan_revisions WHERE id=$1 AND plan_id=$2 AND user_id=$3 FOR UPDATE`,
        [previewId, id, userId],
      );
      const revision = rows[0];
      if (!revision)
        throw new NotFoundException('Không tìm thấy bản xem trước.');
      if (revision.applied_at)
        return {
          applied: true,
          already_applied: true,
          plan_id: id,
          preview_id: previewId,
        };
      if (revision.expired || context.fingerprint !== revision.fingerprint)
        throw new ConflictException(
          'STALE_PREVIEW: Nhật ký, trạng thái bữa, mục tiêu hoặc kế hoạch đã thay đổi; hãy tạo lại bản xem trước.',
        );
      const after = revision.after_plan;
      const overlapping = await manager.query<{ id: string }[]>(
        `SELECT id FROM nutrition_plans
         WHERE user_id=$1 AND status=$2 AND is_template=false AND id<>$3
           AND date_from <= $4 AND date_to >= $5
         LIMIT 1`,
        [userId, PlanStatus.ACTIVE, id, after.date_to, context.plan.date_from],
      );
      if (overlapping.length > 0) {
        throw new BadRequestException(
          'Khoảng ngày của kế hoạch bị trùng với kế hoạch đang theo',
        );
      }
      await manager.query(
        'UPDATE nutrition_plans SET items=$2::jsonb,date_to=$3,goal_snapshot=$4::jsonb,updated_at=now() WHERE id=$1',
        [
          id,
          JSON.stringify(after.items),
          after.date_to,
          JSON.stringify(after.goal_snapshot),
        ],
      );
      await manager.query(
        'UPDATE nutrition_plan_revisions SET applied_at=now() WHERE id=$1',
        [previewId],
      );
      return {
        applied: true,
        plan_id: id,
        preview_id: previewId,
        items: after.items,
        date_to: after.date_to,
      };
    });
  }
}
