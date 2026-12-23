import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Response } from 'express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiProduces,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { LocalizationService } from '../../i18n/services/localization.service';
import { AiChatService } from '../services/ai-chat.service';
import { ChatRequestDto } from '../dto/chat-request.dto';
import { ChatResponseDto } from '../dto/chat-response.dto';
import { ChatRetryDto } from '../dto/chat-retry.dto';
import { AiPlanSuggestionService } from '../services/ai-plan-suggestion.service';
import { parseChatPlanCommand } from '../utils/chat-plan-command';

@ApiTags('AI Chat')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt-access'))
@Controller('ai')
export class AiChatController {
  constructor(
    private readonly chatService: AiChatService,
    private readonly i18n: LocalizationService,
    private readonly planSuggestion: AiPlanSuggestionService,
  ) {}

  @Post('chat')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Chat với trợ lý AI (REST)' })
  @ApiBody({ type: ChatRequestDto })
  @ApiResponse({ status: 200, type: ChatResponseDto })
  chat(@CurrentUser('sub') userId: string, @Body() dto: ChatRequestDto) {
    return this.chatService.chat(userId, dto);
  }

  @Post('chat/retry')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sinh lại câu trả lời khi gặp lỗi 429' })
  @ApiBody({ type: ChatRetryDto })
  retry(@CurrentUser('sub') userId: string, @Body() dto: ChatRetryDto) {
    return this.chatService.retry(userId, dto.conversation_id);
  }

  // POST SSE (không dùng GET để tránh lộ message trên URL và lỗi encode
  // tiếng Việt/emoji). Mobile dùng react-native-sse hoặc fetch+ReadableStream.
  // Event: meta -> token chunks; /plan also sends its preview as a marked token.
  // Final events are [DONE], {error_429, conversation_id}, or {error}.
  @Post('chat/stream')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Chat streaming qua SSE (POST)',
    description:
      'Mỗi event gửi một JSON trong `data:`: metadata hội thoại, các chunk `token`, rồi `[DONE]`. Lệnh /plan gửi preview JSON trong một token có marker `__BHP_PLAN_PREVIEW__`; lỗi được gửi bằng event chứa `error` hoặc `error_429`.',
  })
  @ApiBody({ type: ChatRequestDto })
  @ApiProduces('text/event-stream')
  @ApiResponse({
    status: 200,
    description: 'Luồng sự kiện SSE; nội dung event phụ thuộc trạng thái chat.',
    content: {
      'text/event-stream': {
        schema: {
          type: 'string',
          example: 'data: {"token":"Xin chào"}\n\ndata: [DONE]\n\n',
        },
      },
    },
  })
  async stream(
    @CurrentUser('sub') userId: string,
    @Body() dto: ChatRequestDto,
    @Res() res: Response,
  ) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const send = (data: string) => {
      if (!res.writableEnded) res.write(`data: ${data}\n\n`);
    };

    try {
      const directPlanRequest = parseChatPlanCommand(dto.message);
      const regeneration = directPlanRequest
        ? null
        : await this.findPlanRegeneration(userId, dto);
      const planRequest = directPlanRequest ?? regeneration?.request ?? null;
      const planRequestText = directPlanRequest
        ? dto.message.replace(/^\/plan\b/i, '').trim()
        : regeneration?.requestText;
      const plan = planRequest
        ? await this.planSuggestion.suggest(
            userId,
            planRequest,
            planRequestText,
          )
        : null;
      const result = plan
        ? await this.chatService.recordPlanPreview(userId, dto)
        : await this.chatService.generateForStream(userId, dto);
      send(
        JSON.stringify({
          conversation_id: result.conversation_id,
          suggested_questions: result.suggested_questions,
        }),
      );
      if (plan) {
        send(
          JSON.stringify({
            token: `__BHP_PLAN_PREVIEW__${JSON.stringify(plan.data)}`,
          }),
        );
      }
      // Bắn reply theo chunk để tạo hiệu ứng gõ chữ, tiết kiệm OTPM
      // (chỉ 1 lần gọi Groq, không stream token-by-token từ Groq).
      const text = result.reply;
      const CHUNK = 24;
      for (let i = 0; i < text.length; i += CHUNK) {
        if (res.writableEnded || res.destroyed) break;
        send(JSON.stringify({ token: text.slice(i, i + CHUNK) }));
        await new Promise((r) => setTimeout(r, 15));
      }
      send('[DONE]');
    } catch (e) {
      const status =
        (e as { status?: number })?.status ??
        (e as { getStatus?: () => number })?.getStatus?.();
      if (status === HttpStatus.TOO_MANY_REQUESTS) {
        // Kèm conversation_id để client retry mà không cần gõ lại.
        send(
          JSON.stringify({
            error_429: true,
            conversation_id: extractConversationId(e) ?? undefined,
          }),
        );
      } else {
        send(
          JSON.stringify({
            error: (e as Error)?.message ?? this.i18n.t('ai.replyFailed'),
          }),
        );
      }
    } finally {
      if (!res.writableEnded) res.end();
    }
  }

  private async findPlanRegeneration(userId: string, dto: ChatRequestDto) {
    if (!dto.conversation_id || !isPlanRegenerationRequest(dto.message)) {
      return null;
    }

    const history = await this.chatService.getHistory(
      userId,
      dto.conversation_id,
      100,
    );
    const previousPlanMessage = [...history]
      .reverse()
      .find(
        (message) =>
          message.role === 'user' && parseChatPlanCommand(message.content),
      );
    if (!previousPlanMessage) return null;

    const previousRequest = parseChatPlanCommand(previousPlanMessage.content);
    if (!previousRequest) return null;

    // Thêm variation vào context để cache không trả lại đúng bản kế hoạch cũ.
    // DTO và marker preview không thay đổi nên FE vẫn dùng cùng một luồng.
    return {
      request: previousRequest,
      requestText: `${previousPlanMessage.content
        .replace(/^\/plan\b/i, '')
        .trim()}\nTạo một phương án khác với kế hoạch trước; thay đổi món ăn và cách sắp xếp, nhưng vẫn giữ đúng mục tiêu, dị ứng và chế độ ăn của người dùng. Mã lần tạo lại: ${Date.now()}`,
    };
  }

  @Get('conversations')
  @ApiOperation({ summary: 'Danh sách hội thoại' })
  list(
    @CurrentUser('sub') userId: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.chatService.listConversations(
      userId,
      limit ? Number(limit) : 20,
      offset ? Number(offset) : 0,
    );
  }

  @Get('conversations/:id')
  @ApiOperation({ summary: 'Lịch sử tin nhắn của hội thoại' })
  history(
    @CurrentUser('sub') userId: string,
    @Param('id') id: string,
    @Query('limit') limit?: string,
  ) {
    return this.chatService.getHistory(userId, id, limit ? Number(limit) : 50);
  }

  @Delete('conversations/:id')
  @ApiOperation({ summary: 'Xóa hội thoại' })
  remove(@CurrentUser('sub') userId: string, @Param('id') id: string) {
    return this.chatService.deleteConversation(userId, id);
  }
}

// Lấy conversation_id từ HttpException 429 của chat() để client retry.
function extractConversationId(e: unknown): string | null {
  try {
    const resp = (e as { getResponse?: () => unknown })?.getResponse?.() as
      { data?: { conversation_id?: unknown } } | undefined;
    const id = resp?.data?.conversation_id;
    return typeof id === 'string' ? id : null;
  } catch {
    return null;
  }
}

function isPlanRegenerationRequest(message: string): boolean {
  const normalized = message
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  return /^(lam lai|tao lai(?: ke hoach)?|ke hoach khac|doi ke hoach|doi thuc don|mon khac|thuc don khac)[.!? ]*$/.test(
    normalized,
  );
}
