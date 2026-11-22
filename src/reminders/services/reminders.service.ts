import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PushService } from '../../common/push/push.service';
import { NotificationsService } from '../../notifications/services/notifications.service';
import { NotificationType } from '../../notifications/entities/notification.entity';
import { LocalizationService } from '../../i18n/services/localization.service';
import type { TranslationKey } from '../../i18n/dictionaries/vi';
import type { AppLocale } from '../../i18n/utils/locale';
import { User } from '../../users/entities/user.entity';
import { UserSetting } from '../../users/entities/user-setting.entity';
import { CreateReminderDto, UpdateReminderDto } from '../dto/reminder.dto';
import { Reminder, ReminderType } from '../entities/reminder.entity';
import { APP_TIMEZONE, localDate } from '../../common/utils/local-date';

const DEFAULT_TITLE: Record<ReminderType, TranslationKey> = {
  [ReminderType.MEAL]: 'reminders.defaultMealTitle',
  [ReminderType.WATER]: 'reminders.defaultWaterTitle',
  [ReminderType.WORKOUT]: 'reminders.defaultWorkoutTitle',
  [ReminderType.WEIGHT]: 'reminders.defaultWeightTitle',
  [ReminderType.PROGRESS]: 'reminders.defaultProgressTitle',
};

const DEFAULT_BODY: Record<ReminderType, TranslationKey> = {
  [ReminderType.MEAL]: 'reminders.defaultMealBody',
  [ReminderType.WATER]: 'reminders.defaultWaterBody',
  [ReminderType.WORKOUT]: 'reminders.defaultWorkoutBody',
  [ReminderType.WEIGHT]: 'reminders.defaultWeightBody',
  [ReminderType.PROGRESS]: 'reminders.defaultProgressBody',
};

// Reminder loại WATER/MEAL tôn trọng công tắc trong settings.
function isGatedBySettings(
  type: ReminderType,
  setting: Pick<UserSetting, 'remind_water' | 'remind_meals'> | null,
): boolean {
  if (!setting) return true;
  if (type === ReminderType.WATER && setting.remind_water === false) {
    return false;
  }
  if (type === ReminderType.MEAL && setting.remind_meals === false) {
    return false;
  }
  return true;
}

@Injectable()
export class RemindersService {
  private readonly logger = new Logger(RemindersService.name);

  constructor(
    @InjectRepository(Reminder)
    private readonly reminderRepo: Repository<Reminder>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(UserSetting)
    private readonly settingRepo: Repository<UserSetting>,
    private readonly pushService: PushService,
    private readonly notifications: NotificationsService,
    private readonly i18n: LocalizationService,
  ) {}

  async list(userId: string) {
    return this.reminderRepo.find({
      where: { user_id: userId },
      order: { time: 'ASC', created_at: 'ASC' },
    });
  }

  async create(userId: string, dto: CreateReminderDto) {
    const reminder = this.reminderRepo.create({
      user_id: userId,
      type: dto.type,
      time: dto.time,
      days: dto.days ?? [],
      title: dto.title ?? null,
      body: dto.body ?? null,
      enabled: true,
    });
    const saved = await this.reminderRepo.save(reminder);
    return { message: this.i18n.t('reminders.created'), reminder: saved };
  }

  async update(userId: string, id: string, dto: UpdateReminderDto) {
    const reminder = await this.getOwned(userId, id);
    const patch: Partial<Reminder> = {};
    if (dto.time !== undefined) patch.time = dto.time;
    if (dto.days !== undefined) patch.days = dto.days;
    if (dto.title !== undefined) patch.title = dto.title;
    if (dto.body !== undefined) patch.body = dto.body;
    if (dto.enabled !== undefined) patch.enabled = dto.enabled;
    Object.assign(reminder, patch);
    const saved = await this.reminderRepo.save(reminder);
    return { message: this.i18n.t('reminders.updated'), reminder: saved };
  }

  async remove(userId: string, id: string) {
    const reminder = await this.getOwned(userId, id);
    await this.reminderRepo.remove(reminder);
    return { message: this.i18n.t('reminders.deleted') };
  }

  private async getOwned(userId: string, id: string) {
    const reminder = await this.reminderRepo.findOne({ where: { id } });
    if (!reminder) {
      throw new NotFoundException(this.i18n.t('reminders.notFound'));
    }
    if (reminder.user_id !== userId) {
      throw new ForbiddenException(this.i18n.t('reminders.forbidden'));
    }
    return reminder;
  }

  private async stampFired(ids: string[]) {
    await this.reminderRepo
      .createQueryBuilder()
      .update()
      .set({ last_sent_at: () => 'now()' })
      .where('id IN (:...ids)', { ids })
      .execute();
  }

  // Chạy mỗi phút: bắn reminder đến giờ (giờ UTC — FE tự đổi sang UTC).
  @Cron(CronExpression.EVERY_MINUTE)
  async sendDueReminders(now = new Date()) {
    const hh = String(now.getUTCHours()).padStart(2, '0');
    const mm = String(now.getUTCMinutes()).padStart(2, '0');
    const day = now.getUTCDay();
    const cutoff = new Date(now.getTime() - 90_000);

    const due = await this.reminderRepo
      .createQueryBuilder('r')
      .where('r.enabled = TRUE')
      .andWhere('r.time = :time', { time: `${hh}:${mm}` })
      .andWhere('(r.last_sent_at IS NULL OR r.last_sent_at < :cutoff)', {
        cutoff: cutoff.toISOString(),
      })
      .getMany();

    if (due.length === 0) return { sent: 0 };

    const messages: { to: string; title: string; body: string }[] = [];
    const fired: { user_id: string; title: string; body: string }[] = [];
    const firedIds: string[] = [];
    for (const r of due) {
      const days = r.days ?? [];
      if (days.length > 0 && !days.includes(day)) continue;
      const [user, setting] = await Promise.all([
        this.userRepo.findOne({ where: { id: r.user_id } }),
        this.settingRepo.findOne({ where: { user_id: r.user_id } }),
      ]);
      if (!isGatedBySettings(r.type, setting)) continue;
      if (r.type === ReminderType.WATER) {
        const time = new Intl.DateTimeFormat('en-GB', {
          timeZone: APP_TIMEZONE,
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        }).format(now);
        if (
          time < (setting?.water_start_time ?? '11:00') ||
          time > (setting?.water_end_time ?? '20:30')
        )
          continue;
        const rows = await this.userRepo.query<
          {
            daily_water_target: number | null;
            hydration_restricted: boolean;
            consumed: number;
          }[]
        >(
          `SELECT p.daily_water_target, p.hydration_restricted,
          COALESCE(l.water_consumed_ml, 0) AS consumed FROM user_profiles p
          LEFT JOIN daily_logs l ON l.user_id = p.user_id AND l.log_date = $2::date
          WHERE p.user_id = $1`,
          [r.user_id, localDate(now)],
        );
        const progress = rows[0];
        const threshold = time >= '19:00' ? 0.75 : time >= '14:00' ? 0.4 : 0.25;
        if (
          !progress ||
          progress.hydration_restricted ||
          !(Number(progress.daily_water_target) > 0) ||
          progress.consumed / Number(progress.daily_water_target) >= threshold
        )
          continue;
      }
      const lang: AppLocale =
        setting?.locale === 'en' || setting?.locale === 'vi'
          ? setting.locale
          : 'vi';
      const title = r.title ?? this.i18n.tIn(lang, DEFAULT_TITLE[r.type]);
      const body = r.body ?? this.i18n.tIn(lang, DEFAULT_BODY[r.type]);
      // Lưu in-app cho mọi lịch đến giờ (kể cả user không có push token).
      fired.push({ user_id: r.user_id, title, body });
      firedIds.push(r.id);
      const token = user?.device_token;
      if (!token || !this.pushService.isPushToken(token)) continue;
      messages.push({ to: token, title, body });
    }

    for (const f of fired) {
      await this.notifications
        .notify(f.user_id, {
          type: NotificationType.REMINDER,
          title: { vi: f.title, en: f.title },
          body: { vi: f.body, en: f.body },
          data: { route: '/reminders' },
          push: false,
        })
        .catch(() => undefined);
    }

    if (messages.length === 0) {
      if (firedIds.length > 0) {
        await this.stampFired(firedIds);
      }
      return { sent: 0 };
    }
    const { sent, invalidTokens } = await this.pushService.sendMany(messages);

    await this.stampFired(firedIds);

    if (invalidTokens.length > 0) {
      // Token chết (gỡ app) → xóa để lần sau khỏi gửi.
      await this.userRepo
        .createQueryBuilder()
        .update()
        .set({ device_token: null })
        .where('device_token IN (:...tokens)', { tokens: invalidTokens })
        .execute();
      this.logger.log(`Xóa ${invalidTokens.length} device token chết.`);
    }
    this.logger.log(`Đã bắn ${sent}/${messages.length} push nhắc nhở.`);
    return { sent };
  }
}
