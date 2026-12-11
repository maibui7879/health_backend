import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { mkdirSync } from 'fs';
import { join } from 'path';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/response/http-exception.filter';
import { addResponseSchemas } from './common/response/swagger-response';
import { LoggingInterceptor } from './common/logging/logging.interceptor';
import { TransformResponseInterceptor } from './common/response/response.interceptor';
import { localeMiddleware } from './i18n/middleware/locale.middleware';
import { LocalizationService } from './i18n/services/localization.service';
import { runMigrations } from './database/services/migrator';

async function bootstrap() {
  // Tự migrate schema trước khi nhận request (fix lỗi thiếu cột/bảng
  // trên DB của bản deploy mà chưa chạy migration tay).
  if (process.env.RUN_MIGRATIONS !== 'false') {
    await runMigrations();
  }

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
  });
  // App nằm sau proxy của HF Space: tin 1 proxy để req.ip là IP thật của
  // client (LoginThrottleGuard đếm theo IP; thiếu setting này mọi request
  // sẽ dùng chung IP proxy → throttle sai người).
  app.set('trust proxy', 1);
  // Serve file upload local (avatar...). Lưu ý: disk container (HF Space)
  // là ephemeral — production nên chuyển object storage (VD: Supabase Storage).
  const uploadDir = process.env.UPLOAD_DIR ?? join(process.cwd(), 'uploads');
  mkdirSync(join(uploadDir, 'avatars'), { recursive: true });
  mkdirSync(join(uploadDir, 'workouts'), { recursive: true });
  app.useStaticAssets(uploadDir, { prefix: '/uploads/' });
  // Locale sớm nhất có thể: ValidationPipe cũng thấy locale từ header.
  app.use(localeMiddleware);
  const i18n = app.get(LocalizationService);
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
    }),
  );
  app.useGlobalInterceptors(
    new TransformResponseInterceptor(i18n),
    new LoggingInterceptor(),
  );
  app.useGlobalFilters(new HttpExceptionFilter(i18n));

  const swaggerConfig = new DocumentBuilder()
    .setTitle('BeroHealth API')
    .setDescription(
      [
        'API cho ứng dụng sức khỏe và thể chất BeroHealth.',
        '',
        'Các endpoint được bảo vệ sử dụng `Authorization: Bearer <access_token>`.',
        'Header `x-locale` nhận `vi` hoặc `en`; mặc định dùng `Accept-Language`.',
        'Phần lớn response REST có dạng `{ success, statusCode, message, data }`.',
        'HTTP errors có dạng `{ success: false, statusCode, message, path, timestamp }`.',
        'Các endpoint AI có thể trả về envelope riêng; endpoint chat streaming trả dữ liệu dạng SSE.',
      ].join('\n'),
    )
    .setVersion('1.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Nhập access token nhận được từ API đăng nhập.',
      },
      'bearer',
    )
    .addGlobalParameters({
      in: 'header',
      name: 'x-locale',
      required: false,
      description: 'Ngôn ngữ response: `vi` hoặc `en`.',
      schema: { type: 'string', enum: ['vi', 'en'] },
    })
    .build();
  const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig);
  addResponseSchemas(swaggerDocument);
  SwaggerModule.setup('api', app, swaggerDocument, {
    customSiteTitle: 'BeroHealth API - Swagger',
    swaggerOptions: {
      persistAuthorization: true,
      filter: true,
      displayRequestDuration: true,
      docExpansion: 'none',
      tagsSorter: 'alpha',
      operationsSorter: 'alpha',
    },
  });

  const port = process.env.PORT ?? 3000;
  await app.listen(port);

  new Logger('Bootstrap').log(`Swagger URL: http://localhost:${port}/api`);
}
void bootstrap();
