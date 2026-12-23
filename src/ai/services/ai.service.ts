import { groupMenu } from '../utils/menu-calendar';
import { normalizeMacros, sumMacros } from '../../nutrition/utils/macros';
import {
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Groq from 'groq-sdk';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LocalizationService } from '../../i18n/services/localization.service';
import { aiLanguageLine } from '../prompts/ai-chat.system';
import { ExerciseTemplate } from '../../workout/entities/exercise-template.entity';
import { ActivityType } from '../../workout/entities/workout.entity';
import { applyPlanSchedule, SchedulePreferences } from '../utils/plan-schedule';

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private groq: Groq;
  private readonly planCache = new Map<
    string,
    { expiresAt: number; value: Record<string, unknown> }
  >();
  private readonly planCacheTtlMs = 10 * 60 * 1000;

  constructor(
    private configService: ConfigService,
    private readonly i18n: LocalizationService,
    @InjectRepository(ExerciseTemplate)
    private readonly exerciseTemplateRepo: Repository<ExerciseTemplate>,
  ) {
    this.groq = new Groq({
      apiKey: this.configService.get<string>('GROQ_API_KEY'),
    });
  }

  private async activeExerciseTemplates() {
    return this.exerciseTemplateRepo.find({
      where: { is_active: true },
      order: { code: 'ASC' },
    });
  }

  private pickExerciseTemplate(
    workout: Record<string, unknown> | undefined,
    templates: ExerciseTemplate[],
    goalType: string,
    dayIndex: number,
  ) {
    if (!templates.length) return null;
    const requestedCode = String(workout?.template_code ?? workout?.code ?? '')
      .trim()
      .toLowerCase();
    const requestedActivity = String(
      workout?.activity_type ?? workout?.activity ?? '',
    )
      .trim()
      .toUpperCase();
    const byCode = templates.find(
      (template) => template.code.toLowerCase() === requestedCode,
    );
    if (byCode) return byCode;
    const byActivity = templates.filter(
      (template) => template.activity_type === requestedActivity,
    );
    if (byActivity.length) return byActivity[dayIndex % byActivity.length];
    const preferred =
      goalType === 'GAIN_MUSCLE'
        ? ActivityType.WEIGHT_LIFTING
        : goalType === 'LOSE_WEIGHT'
          ? ActivityType.CARDIO
          : ActivityType.YOGA;
    const byGoal = templates.filter(
      (template) => template.activity_type === preferred,
    );
    return (byGoal.length ? byGoal : templates)[
      dayIndex % (byGoal.length || templates.length)
    ];
  }

  private normalizePlanWorkout(
    workout: Record<string, unknown> | undefined,
    template: ExerciseTemplate | null,
  ) {
    if (!template) return workout;
    const duration = Number(workout?.duration_minutes);
    return {
      ...(workout ?? {}),
      template_id: template.id,
      template_code: template.code,
      activity_type: template.activity_type,
      activity: template.name_vi,
      name: template.name_vi,
      duration_minutes:
        Number.isFinite(duration) && duration > 0
          ? Math.round(duration)
          : (template.default_duration_minutes ?? 30),
      demo_video_url: template.demo_video_url,
      cover_emoji: template.cover_emoji,
      muscle_groups: template.muscle_groups,
      difficulty: template.difficulty,
    };
  }

  async attachWorkoutTemplates(
    plan: Record<string, unknown>,
    goalType = 'MAINTAIN',
  ) {
    const templates = await this.activeExerciseTemplates();
    if (!templates.length || !Array.isArray(plan.days)) return plan;
    return {
      ...plan,
      days: (plan.days as Record<string, unknown>[]).map((day, index) => {
        const workout =
          day.workout && typeof day.workout === 'object'
            ? (day.workout as Record<string, unknown>)
            : undefined;
        const template = this.pickExerciseTemplate(
          workout,
          templates,
          goalType,
          index,
        );
        return {
          ...day,
          workout: this.normalizePlanWorkout(workout, template),
        };
      }),
    };
  }

  async analyzeFoodImage(
    imageBuffer: Buffer,
    mimeType: string,
    userAllergies: string[] = [],
    dietType: string = 'STANDARD',
    weight_g?: number,
    additional_info?: string,
  ): Promise<Record<string, unknown>> {
    const langLine = aiLanguageLine(this.i18n.lang());
    try {
      const base64Image = imageBuffer.toString('base64');
      const dataUrl = `data:${mimeType};base64,${base64Image}`;

      let allergyContext = '';
      if (userAllergies.length > 0) {
        allergyContext = `
				CẢNH BÁO Y TẾ NGHIÊM TRỌNG: Người dùng đang bị dị ứng với các thành phần sau: ${userAllergies.join(', ')}.
				Hãy phân tích cực kỳ cẩn thận các nguyên liệu ẩn, phụ gia (E-number) có thể liên quan đến các chất dị ứng này.
				`;
      } else {
        allergyContext = 'Người dùng hiện tại không có tiền sử dị ứng nào.';
      }

      let extraContext = '';
      if (weight_g) {
        extraContext += `- Khối lượng thực tế: ${weight_g} gram.\n`;
      }
      if (additional_info) {
        extraContext += `- Ghi chú của người dùng: "${additional_info}".\n`;
      }

      let dietContext = '';
      if (dietType !== 'STANDARD') {
        dietContext = `CẢNH BÁO CHẾ ĐỘ ĂN: Người dùng đang theo chế độ ăn ${dietType}. Hãy kiểm tra nghiêm ngặt xem món ăn này có vi phạm quy tắc của chế độ ${dietType} hay không.`;
      }

      const prompt = `
				Bạn là một chuyên gia dinh dưỡng và an toàn thực phẩm. Hãy phân tích món ăn trong ảnh.
				${allergyContext}
				${dietContext}
				${extraContext}

				Nhiệm vụ:
				1. Nhận diện món ăn và liệt kê chi tiết các nguyên liệu (bao gồm cả gia vị, phụ gia có thể có).
				2. Ước tính Kcal và protein_g, carbs_g, fat_g (gram) cho khẩu phần trong ảnh. Nếu có weight_g, tính tất cả theo khối lượng đó; nếu không, ước tính khẩu phần trong ảnh. Không trả giá trị trên 100g trừ khi khẩu phần là 100g. Macro phải là số không âm; không xác định được thì null, không dùng 0 thay cho chưa biết.
				3. Đối chiếu nguyên liệu với danh sách dị ứng và chế độ ăn của người dùng để đưa ra kết luận an toàn.
				4. Nếu món ăn chứa chất dị ứng HOẶC vi phạm chế độ ăn ${dietType}, hãy đánh dấu is_safe_for_user = false và giải thích rõ trong warnings.

				BẮT BUỘC trả về định dạng JSON chính xác như sau, không kèm bất kỳ văn bản nào khác:
				{
				  "food_name_vi": "Tên món ăn",
				  "food_name_en": "English name",
				  "weight_g": 0,
                      "estimated_kcal": 0,
                  "protein_g": 0, "carbs_g": 0, "fat_g": 0,
				  "is_safe_for_user": true/false,
				  "warnings": ["Liệt kê các cảnh báo nguy hiểm nếu is_safe_for_user là false, ví dụ: 'Món ăn có chứa đậu phộng'"],
				  "ingredients": [
				    {
				      "name": "Tên nguyên liệu (Tiếng Việt)",
				      "is_allergen": true/false
				    }
				  ]
				}
				IMPORTANT OUTPUT RULE: If the image contains more than one distinct food or packaged product, return every candidate in an items array. Each item must include food_name_vi, food_name_en, estimated_weight_g, estimated_kcal, protein_g, carbs_g, fat_g, kcal_scope, confidence, is_safe_for_user, warnings, and ingredients. For packaged products, distinguish PER_PACKAGE, PER_SERVING, PER_100G, and PER_100ML; never silently treat a whole box or carton as one serving. Keep the legacy top-level fields populated from the first item for backward compatibility.
				${langLine}
			`;

      const completion = await this.groq.chat.completions.create({
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: dataUrl } },
            ],
          },
        ],
        model: 'qwen/qwen3.8-27b',
        temperature: 0.1,
        max_tokens: 800,
        response_format: { type: 'json_object' },
      });

      const responseContent = completion.choices[0]?.message?.content;
      if (!responseContent) throw new Error('Kết quả trả về rỗng');

      const parsed = JSON.parse(responseContent) as Record<string, unknown>;
      const rawItems = Array.isArray(parsed.items)
        ? parsed.items.filter((item): item is Record<string, unknown> =>
            Boolean(item && typeof item === 'object'),
          )
        : [parsed];
      const items = rawItems.map((item) => ({
        ...item,
        ...normalizeMacros(item),
        estimated_weight_g: item.estimated_weight_g ?? item.weight_g ?? null,
        kcal_scope: item.kcal_scope ?? 'PORTION',
        confidence:
          typeof item.confidence === 'number' ? item.confidence : null,
        warnings: Array.isArray(item.warnings) ? item.warnings : [],
        ingredients: Array.isArray(item.ingredients) ? item.ingredients : [],
        is_safe_for_user: item.is_safe_for_user !== false,
      })) as Record<string, unknown>[];
      const first = items[0] ?? {};
      const totalKcal = items.reduce(
        (sum, item) => sum + Number(item.estimated_kcal ?? 0),
        0,
      );
      return {
        ...parsed,
        ...first,
        ...normalizeMacros(first),
        items,
        total_kcal: totalKcal,
        warnings: Array.from(new Set(items.flatMap((item) => item.warnings))),
        is_safe_for_user: items.every(
          (item) => item.is_safe_for_user !== false,
        ),
        ingredients: items.flatMap((item) => item.ingredients),
      };
    } catch (error) {
      this.logger.error('Lỗi khi gọi Groq AI:', error);
      throw new InternalServerErrorException(this.i18n.t('ai.analyzeFailed'));
    }
  }

  async suggestMenu(args: {
    userAllergies?: string[];
    dietType?: string;
    kcalTarget: number;
    mealType?: string;
    goalType?: string;
    age?: number;
    gender?: string;
    weightKg?: number;
    consumedKcal?: number;
    remainingKcal?: number;
    consumedMacros?: {
      protein_g: number | null;
      carbs_g: number | null;
      fat_g: number | null;
    };
    macroProteinG?: number;
    macroCarbsG?: number;
    macroFatG?: number;
    note?: string;
    tasteContext?: string;
  }): Promise<Record<string, unknown>> {
    const {
      userAllergies = [],
      dietType = 'STANDARD',
      kcalTarget,
      mealType,
      goalType = 'MAINTAIN',
      age,
      gender,
      weightKg,
      consumedKcal = 0,
      remainingKcal,
      macroProteinG,
      macroCarbsG,
      macroFatG,
      note,
      tasteContext = '',
    } = args;
    const langLine = aiLanguageLine(this.i18n.lang());
    try {
      const allergyContext =
        userAllergies.length > 0
          ? `TUYỆT ĐỐI KHÔNG dùng các thành phần: ${userAllergies.join(', ')}.`
          : 'Người dùng không có dị ứng.';
      const scope = mealType
        ? `Gợi ý 2-3 món cho bữa ${mealType}`
        : 'Gợi ý thực đơn cả ngày gồm 3 bữa chính (sáng, trưa, tối)';

      const goalGuide: Record<string, string> = {
        LOSE_WEIGHT:
          'giảm cân: thâm hụt calo, ưu tiên đạm nạc, rau xanh, hạn chế dầu mỡ và đường',
        GAIN_MUSCLE:
          'tăng cơ: giàu đạm (thịt, cá, trứng, đậu), đủ tinh bột tốt, đặc biệt quanh buổi tập',
        MAINTAIN: 'giữ dáng: cân bằng đạm – tinh bột – chất béo',
      };
      const who = [
        age ? `${age} tuổi` : '',
        gender ? `giới tính ${gender}` : '',
        weightKg ? `nặng ${weightKg}kg` : '',
        `mục tiêu ${goalGuide[goalType] ?? goalGuide.MAINTAIN}`,
      ]
        .filter(Boolean)
        .join(', ');
      const budget =
        remainingKcal !== undefined
          ? `Hôm nay đã nạp ${consumedKcal} kcal, còn lại khoảng ${remainingKcal} kcal trong ngân sách.`
          : '';
      const macroLine =
        macroProteinG && macroCarbsG && macroFatG
          ? `Mục tiêu macro/ngày: đạm ${macroProteinG}g, tinh bột ${macroCarbsG}g, béo ${macroFatG}g.`
          : '';
      const noteLine = note?.trim()
        ? `Yêu cầu cụ thể của người dùng: "${note.trim()}".`
        : '';
      const consumedMacroLine = args.consumedMacros
        ? 'Macro đã ăn hôm nay (g; null nghĩa là thiếu dữ liệu, không suy đoán lượng còn lại): ' +
          JSON.stringify(args.consumedMacros)
        : '';
      const tasteLine = tasteContext.trim();

      const prompt = `
				Bạn là chuyên gia dinh dưỡng Việt Nam.
				Người dùng: ${who}.
				${allergyContext}
				Chế độ ăn: ${dietType}.
				${budget}
				${macroLine}
				${consumedMacroLine}
                ${noteLine}
				${tasteLine}
				${scope} với tổng khoảng ${kcalTarget} kcal, ưu tiên món Việt dễ nấu.
				Mỗi món phải có weight_g là số gram khẩu phần gốc ước tính, lớn hơn 0; kcal và macro ứng với đúng weight_g đó. Mỗi món bắt buộc có meal_type: BREAKFAST, LUNCH hoặc DINNER khi gợi ý cả ngày, đủ cả 3 bữa; nếu chọn bữa thì dùng đúng loại bữa được chọn. Mỗi món trả protein_g, carbs_g, fat_g theo gram của khẩu phần đề xuất (không phải trên 100g), số không âm hoặc null nếu không xác định. Kcal và macro phải tương ứng cùng khẩu phần. Mỗi món ghi rõ lý do ngắn gọn gắn với mục tiêu và macro của người dùng.

				BẮT BUỘC trả về JSON chính xác như sau, không kèm văn bản nào khác:
				{
				  "meal_type": ${mealType ? JSON.stringify(mealType) : 'null'},
				  "total_kcal": 0,
				  "items": [
				    {
				      "meal_type": "${mealType ?? 'BREAKFAST'}",
                      "food_name_vi": "Tên món",
				      "food_name_en": "English name",
				      "estimated_kcal": 0,
                  "protein_g": 0, "carbs_g": 0, "fat_g": 0,
				      "reason": "Lý do ngắn gọn"
				    }
				  ]
				}
				${langLine}
			`;

      const completion = await this.groq.chat.completions.create({
        messages: [{ role: 'user', content: prompt }],
        model: 'qwen/qwen3.8-27b',
        temperature: 0.3,
        max_tokens: 800,
        response_format: { type: 'json_object' },
      });

      const responseContent = completion.choices[0]?.message?.content;
      if (!responseContent) throw new Error('Kết quả trả về rỗng');

      const parsed = JSON.parse(responseContent) as Record<string, unknown>;
      if (!Array.isArray(parsed.items)) throw new Error('Invalid menu items');
      const items = parsed.items.map((item: Record<string, unknown>) => ({
        ...item,
        ...normalizeMacros(item),
      }));
      const meals = groupMenu(items, mealType);
      return {
        ...parsed,
        meal_type: mealType ?? null,
        items: meals.flatMap((meal) => meal.items),
        meals,
        total_kcal: meals.reduce((sum, meal) => sum + meal.total_kcal, 0),
        ...sumMacros(items),
      };
    } catch (error) {
      this.logger.error('Lỗi khi gợi ý món ăn:', error);
      throw new InternalServerErrorException(this.i18n.t('ai.menuFailed'));
    }
  }

  async suggestPlan(args: {
    userAllergies?: string[];
    dietType?: string;
    goalType?: string;
    age?: number;
    gender?: string;
    heightCm?: number;
    weightKg?: number;
    activityLevel?: string;
    dailyKcalTarget?: number;
    macroProteinG?: number;
    macroCarbsG?: number;
    macroFatG?: number;
    durationDays?: number;
    tasteContext?: string;
    startDate?: string;
    mealTimes?: Record<string, string> | null;
    schedulePreferences?: SchedulePreferences | null;
  }): Promise<Record<string, unknown>> {
    const {
      userAllergies = [],
      dietType = 'STANDARD',
      goalType = 'MAINTAIN',
      age,
      gender,
      heightCm,
      weightKg,
      activityLevel,
      dailyKcalTarget = 1800,
      macroProteinG,
      macroCarbsG,
      macroFatG,
      durationDays = 7,
      tasteContext = '',
      startDate,
      mealTimes,
      schedulePreferences,
    } = args;
    const langLine = aiLanguageLine(this.i18n.lang());
    // Groq tier on_demand giới hạn OTPM 1000 cho qwen/qwen3.8-27b,
    // nên chia kế hoạch thành tối đa 2 ngày để đủ chỗ cho macro, mỗi call ≤900 tokens.
    const totalDays = Math.min(Math.max(Math.round(durationDays) || 7, 1), 31);
    const CHUNK_DAYS = 2;
    const MAX_TOKENS_PER_CALL = 900;
    // Ưu tiên model riêng cho plan. Nếu project chưa được cấp quyền model nhẹ,
    // dùng GROQ_MODEL hiện tại để không làm endpoint production thất bại.
    const model =
      this.configService.get<string>('GROQ_PLAN_MODEL') ??
      this.configService.get<string>('GROQ_MODEL') ??
      'qwen/qwen3.8-27b';
    const cacheKey = JSON.stringify({
      userAllergies,
      dietType,
      goalType,
      age,
      gender,
      heightCm,
      weightKg,
      activityLevel,
      dailyKcalTarget,
      macroProteinG,
      macroCarbsG,
      macroFatG,
      durationDays: totalDays,
      tasteContext: tasteContext.trim(),
      startDate,
      mealTimes,
      schedulePreferences,
      language: this.i18n.lang(),
      model,
    });
    const cached = this.planCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return this.clonePlan(cached.value);
    }
    if (cached) this.planCache.delete(cacheKey);
    try {
      const exerciseTemplates = await this.activeExerciseTemplates();
      const workoutCatalog = exerciseTemplates
        .map(
          (template) =>
            `${template.code}|${template.activity_type}|${template.name_vi}|${template.default_duration_minutes ?? 30}`,
        )
        .join('; ');
      const allergyContext =
        userAllergies.length > 0
          ? `TUYỆT ĐỐI KHÔNG dùng: ${userAllergies.join(', ')}.`
          : 'Không dị ứng.';
      const goalGuide: Record<string, string> = {
        LOSE_WEIGHT: 'giảm cân: thâm hụt ~500 kcal/ngày, đạm nạc + rau xanh',
        GAIN_MUSCLE: 'tăng cơ: dư nhẹ, giàu đạm, tập sức mạnh 3-4 buổi/tuần',
        MAINTAIN: 'giữ dáng: cân bằng dinh dưỡng + vận động đều',
      };
      const who = [
        age ? `${age} tuổi` : '',
        gender ?? '',
        heightCm ? `cao ${heightCm}cm` : '',
        weightKg ? `nặng ${weightKg}kg` : '',
        activityLevel ? `vận động ${activityLevel}` : '',
        `mục tiêu ${goalGuide[goalType] ?? goalGuide.MAINTAIN}`,
      ]
        .filter(Boolean)
        .join(', ');
      const macroLine =
        macroProteinG && macroCarbsG && macroFatG
          ? `Macro/ngày: đạm ${macroProteinG}g, bột ${macroCarbsG}g, béo ${macroFatG}g.`
          : '';
      const scheduleLine = `Khung giờ sinh hoạt: thức ${schedulePreferences?.wake_time ?? '06:30'}, ngủ ${schedulePreferences?.sleep_time ?? '23:00'}, làm việc ${schedulePreferences?.work_start_time && schedulePreferences?.work_end_time ? `${schedulePreferences.work_start_time}-${schedulePreferences.work_end_time}` : 'không cố định'}, ngày làm ${schedulePreferences?.work_days?.join(',') ?? '1,2,3,4,5'}, ưu tiên tập ${schedulePreferences?.workout_preference ?? 'AUTO'}.`;

      const chunks = Array.from(
        { length: Math.ceil(totalDays / CHUNK_DAYS) },
        (_, index) => {
          const offset = index * CHUNK_DAYS;
          return {
            index,
            chunkSize: Math.min(CHUNK_DAYS, totalDays - offset),
            startDay: offset + 1,
          };
        },
      );
      const chunkResults: Array<{
        index: number;
        days: Record<string, unknown>[];
        goalSummary?: string;
        estimatedWeeks?: number;
      }> = [];
      let nextChunk = 0;

      const generateChunk = async () => {
        while (true) {
          const chunk = chunks[nextChunk++];
          if (!chunk) return;
          const { index, chunkSize, startDay } = chunk;
          const prompt = `
Bạn là HLV dinh dưỡng. Người dùng: ${who}.
${allergyContext} Chế độ: ${dietType}. Kcal: ${dailyKcalTarget}/ngày. ${macroLine}
${scheduleLine}
${tasteContext.trim()}
ƯU TIÊN YÊU CẦU: Phản ánh yêu cầu cụ thể của người dùng trong mục tiêu và nội dung kế hoạch nếu phù hợp. Không vi phạm dị ứng, chế độ ăn đã khai báo hoặc nguyên tắc an toàn; nếu yêu cầu phi thực tế, chọn phương án an toàn và thực tế.
VARIETY: inferred taste preferences are soft signals; follow explicit user requests when safe. Make the 3 meals clearly different; do not repeat the same dish, main ingredient, or category. Use at least 3 protein/food-source groups when possible. A favorite may appear at most once/day.
MEAL COMPOSITION: breakfast may be one dish. Lunch and dinner MUST include all 3 parts in the same suggestion string: staple/carbohydrate (lương thực) + vegetable dish + main protein dish. Example: "Cơm gạo lứt + cải thìa xào + ức gà nướng". Never return only one dish for lunch or dinner.
Lập kế hoạch cho ngày ${startDay}–${startDay + chunkSize - 1} (tổng ${chunkSize} ngày). Mỗi ngày chỉ 3 bữa (sáng/trưa/tối); workout chỉ 3–4 buổi/tuần, các ngày còn lại trả workout null và xem là ngày hồi phục. Xếp giờ meal/workout thực tế theo khung giờ trên; tuyệt đối không xếp workout vào giờ làm, không xếp ngoài giờ thức/ngủ. Trả scheduled_time cho meal và scheduled_time/start_time/end_time cho workout (HH:mm). CỰC NGẮN GỌN, tên món Việt ≤6 từ; với trưa/tối, mỗi thành phần có thể ngắn, tip ≤10 từ.
${workoutCatalog ? `Chỉ được chọn bài tập từ catalog sau (code|activity_type|name|default_minutes): ${workoutCatalog}. Trả thêm template_code đúng y nguyên code đã chọn; không tự bịa bài tập hoặc video.` : 'Không có catalog bài tập, chỉ trả workout activity dạng mô tả và không khẳng định đây là bài đã được xác minh.'}
Mỗi bữa phải có weight_g là số gram khẩu phần gốc ước tính lớn hơn 0. Mỗi bữa trả protein_g, carbs_g, fat_g (gram) theo khẩu phần đề xuất, cùng khẩu phần với kcal; số không âm hoặc null nếu không xác định.
Chỉ trả JSON, không văn bản khác:
{"goal_summary":"1 câu","estimated_weeks":0,"days":[{"day":${startDay},"meals":[{"meal_type":"BREAKFAST","suggestion":"Tên món","scheduled_time":"07:30","weight_g":0,"kcal":0,"protein_g":0,"carbs_g":0,"fat_g":0}],"workout":{"template_code":"CATALOG_CODE","activity":"Tên bài","duration_minutes":0,"scheduled_time":"18:00","start_time":"18:00","end_time":"18:30","note":"≤8 từ"},"tip":"≤10 từ"}]}
${langLine}
			`;

          const completion = await this.groqWithRetry(
            () =>
              this.groq.chat.completions.create({
                messages: [{ role: 'user', content: prompt }],
                model,
                temperature: 0.3,
                max_tokens: MAX_TOKENS_PER_CALL,
                response_format: { type: 'json_object' },
              }),
            `suggestPlan chunk ${startDay}`,
          );

          const responseContent = completion.choices[0]?.message?.content;
          if (!responseContent) throw new Error('Kết quả trả về rỗng');

          const parsed = JSON.parse(responseContent) as Record<string, unknown>;
          if (!Array.isArray(parsed.days) || parsed.days.length !== chunkSize)
            throw new Error('Incomplete plan days');
          const days = parsed.days.map(
            (day: Record<string, unknown>, index: number) => {
              if (!Array.isArray(day.meals))
                throw new Error('Invalid plan meals');
              const meals = day.meals.map((meal: Record<string, unknown>) => ({
                ...meal,
                meal_type: meal.meal_type,
                kcal: meal.kcal,
                weight_g:
                  typeof meal.weight_g === 'number' &&
                  Number.isFinite(meal.weight_g) &&
                  meal.weight_g > 0
                    ? meal.weight_g
                    : null,
                ...normalizeMacros(meal),
              }));
              const types = meals.map((meal) => meal.meal_type);
              if (
                types.length !== 3 ||
                !['BREAKFAST', 'LUNCH', 'DINNER'].every((type) =>
                  types.includes(type),
                )
              )
                throw new Error('Incomplete or duplicate plan meals');
              if (
                meals.some(
                  (meal) =>
                    typeof meal.kcal !== 'number' ||
                    !Number.isFinite(meal.kcal) ||
                    meal.kcal < 0,
                )
              )
                throw new Error('Invalid plan kcal');
              meals.sort(
                (a, b) =>
                  ['BREAKFAST', 'LUNCH', 'DINNER'].indexOf(
                    String(a.meal_type),
                  ) -
                  ['BREAKFAST', 'LUNCH', 'DINNER'].indexOf(String(b.meal_type)),
              );
              const rawWorkout =
                day.workout && typeof day.workout === 'object'
                  ? (day.workout as Record<string, unknown>)
                  : undefined;
              const template = this.pickExerciseTemplate(
                rawWorkout,
                exerciseTemplates,
                goalType,
                startDay + index - 1,
              );
              return {
                ...day,
                day: startDay + index,
                meals,
                workout: this.normalizePlanWorkout(rawWorkout, template),
                total_kcal: meals.reduce(
                  (sum, meal) => sum + Number(meal.kcal),
                  0,
                ),
                ...sumMacros(meals),
              };
            },
          );
          chunkResults[index] = {
            index,
            days,
            goalSummary:
              typeof parsed.goal_summary === 'string'
                ? parsed.goal_summary
                : undefined,
            estimatedWeeks:
              typeof parsed.estimated_weeks === 'number'
                ? parsed.estimated_weeks
                : undefined,
          };
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(2, chunks.length) }, () =>
          generateChunk(),
        ),
      );

      const allDays = chunkResults
        .sort((a, b) => a.index - b.index)
        .flatMap((result) => result.days);
      const goalSummary = chunkResults.find(
        (result) => result.goalSummary,
      )?.goalSummary;
      const estimatedWeeks = chunkResults.find(
        (result) => typeof result.estimatedWeeks === 'number',
      )?.estimatedWeeks;

      const scheduledDays = applyPlanSchedule(
        allDays as Record<string, any>[],
        {
          startDate,
          mealTimes,
          preferences: schedulePreferences,
        },
      );
      const result = {
        duration_days: totalDays,
        goal_summary: goalSummary || 'Kế hoạch ăn uống + luyện tập.',
        estimated_weeks: estimatedWeeks || 0,
        days: scheduledDays.slice(0, totalDays),
      };
      this.planCache.set(cacheKey, {
        expiresAt: Date.now() + this.planCacheTtlMs,
        value: this.clonePlan(result),
      });
      return result;
    } catch (error) {
      this.logger.error('Lỗi khi gợi ý kế hoạch:', error);
      const status =
        (error as { status?: number })?.status ??
        (error as { statusCode?: number })?.statusCode;
      const code =
        (error as { code?: string })?.code ??
        (error as { error?: { code?: string } })?.error?.code;
      if (status === 429 || code === 'rate_limit_exceeded') {
        throw new HttpException(
          this.i18n.t('ai.planOverloaded'),
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      throw new InternalServerErrorException(this.i18n.t('ai.planFailed'));
    }
  }

  private clonePlan(value: Record<string, unknown>): Record<string, unknown> {
    return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
  }

  private isRateLimit(error: unknown): boolean {
    const status =
      (error as { status?: number })?.status ??
      (error as { statusCode?: number })?.statusCode;
    const code =
      (error as { code?: string })?.code ??
      (error as { error?: { code?: string } })?.error?.code;
    return status === 429 || code === 'rate_limit_exceeded';
  }

  // Retry backoff cho Groq 429 (tier on_demand quota thấp).
  // Chỉ retry lỗi rate-limit, tối đa 2 lần (đợi 3s, 8s).
  private async groqWithRetry<T>(
    fn: () => Promise<T>,
    what: string,
  ): Promise<T> {
    const delays = [3000, 8000];
    for (let attempt = 0; ; attempt++) {
      try {
        return await fn();
      } catch (error) {
        if (!this.isRateLimit(error) || attempt >= delays.length) throw error;
        const wait = delays[attempt] ?? 8000;
        this.logger.warn(
          `${what} dính 429, thử lại sau ${wait}ms (lần ${attempt + 1}/${delays.length})...`,
        );
        await new Promise((r) => setTimeout(r, wait));
      }
    }
  }

  async reviewDay(args: {
    userName: string;
    allergies: string[];
    dietType: string;
    goalType: string;
    adherence: unknown;
    lang: 'vi' | 'en';
  }): Promise<Record<string, unknown>> {
    const { userName, allergies, dietType, goalType, adherence, lang } = args;
    const model =
      this.configService.get<string>('GROQ_MODEL') ?? 'qwen/qwen3.8-27b';
    const en = lang === 'en';
    try {
      const data = JSON.stringify(adherence).slice(0, 4000);
      const prompt = en
        ? `You are a nutrition + fitness coach. User: ${userName}, goal ${goalType}, diet ${dietType}, allergies: ${allergies.length > 0 ? allergies.join(', ') : 'none'}.
Compare the PLAN vs ACTUAL data below (scores 0-100, verdict ON_TRACK/SLIGHTLY_OFF/OFF_TRACK/NO_DATA):
${data}
Task: encouraging but honest review. Overall comment 2-3 sentences referencing the numbers. One short comment per meal actually eaten. One workout comment. 2-3 concrete actions for tomorrow. "warning" only if allergy danger or severe imbalance, else null.
If severe (allergy risk, chest pain, fainting, vomiting blood): the FIRST sentence of overall_comment MUST be exactly: "[MEDICAL WARNING] Please see a doctor immediately, call emergency if severe." Never prescribe drugs/dosages.
Return ONLY JSON, no other text:
{"overall_comment":"...","meal_comments":[{"meal_type":"LUNCH","comment":"..."}],"workout_comment":"...","suggestions":["..."],"warning":null}`
        : `Bạn là HLV dinh dưỡng + fitness. Người dùng: ${userName}, mục tiêu ${goalType}, chế độ ${dietType}, dị ứng: ${allergies.length > 0 ? allergies.join(', ') : 'không có'}.
So sánh PLAN vs THỰC TẾ dưới đây (điểm 0-100, verdict ON_TRACK/SLIGHTLY_OFF/OFF_TRACK/NO_DATA):
${data}
Nhiệm vụ: nhận xét khích lệ nhưng trung thực. Overall 2-3 câu, nhắc số liệu cụ thể. Mỗi bữa đã ăn 1 câu ngắn. Nhận xét buổi tập 1 câu. 2-3 hành động cụ thể cho ngày mai. "warning" chỉ khi nguy cơ dị ứng hoặc lệch nghiêm trọng, không thì null.
Nếu nặng (nguy cơ dị ứng, đau ngực, khó thở, ngất, nôn ra máu): câu đầu tiên của overall_comment BẮT BUỘC là chuỗi chính xác: "[CẢNH BÁO Y TẾ] Vui lòng đi khám bác sĩ ngay, gọi cấp cứu nếu nặng." Tuyệt đối không kê thuốc/liều lượng.
Chỉ trả JSON, không văn bản khác:
{"overall_comment":"...","meal_comments":[{"meal_type":"LUNCH","comment":"..."}],"workout_comment":"...","suggestions":["..."],"warning":null}`;

      const completion = await this.groqWithRetry(
        () =>
          this.groq.chat.completions.create({
            messages: [{ role: 'user', content: prompt }],
            model,
            temperature: 0.4,
            max_tokens: 700,
            response_format: { type: 'json_object' },
          }),
        'reviewDay',
      );

      const responseContent = completion.choices[0]?.message?.content;
      if (!responseContent) throw new Error('Kết quả trả về rỗng');

      const parsed = JSON.parse(responseContent) as Record<string, unknown>;
      return parsed;
    } catch (error) {
      this.logger.error('Lỗi khi nhận xét ngày:', error);
      if (this.isRateLimit(error)) {
        throw new HttpException(
          this.i18n.t('ai.planOverloaded'),
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      throw new InternalServerErrorException(this.i18n.t('ai.reviewFailed'));
    }
  }
}
