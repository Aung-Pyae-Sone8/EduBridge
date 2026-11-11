import 'reflect-metadata';
import {
  ConsoleLogger,
  Logger,
  Module,
  ValidationPipe,
  VersioningType,
  type DynamicModule,
} from '@nestjs/common';
import { NestFactory, Reflector } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import {
  ApiExceptionFilter,
  requestLogging,
  ResponseInterceptor,
} from './common/http.js';
import { AuthModule } from './auth/auth.module.js';
import { CategoriesModule } from './courses/categories.module.js';
import { CoursesModule } from './courses/courses.module.js';
import { LessonsModule } from './courses/lessons.module.js';
import { EnrollmentsModule } from './enrollments/enrollments.module.js';
import { UploadsModule } from './uploads/uploads.module.js';
import { AssignmentsModule } from './assignments/assignments.module.js';
import { QuizzesModule } from './quizzes/quizzes.module.js';
import { AnalyticsModule } from './learning/analytics.module.js';
import { ProgressModule } from './learning/progress.module.js';
import { API_CONFIG, type ApiConfig } from './config.js';
import { UsersModule } from './features/feature-modules.js';
import { ManagementModule } from './management/management.module.js';
import { StudentModule } from './student/student.module.js';
import { HealthModule } from './health/health.module.js';

@Module({})
class ApiConfigModule {
  static configure(config: ApiConfig): DynamicModule {
    return {
      global: true,
      module: ApiConfigModule,
      providers: [{ provide: API_CONFIG, useValue: config }],
      exports: [API_CONFIG],
    };
  }
}

@Module({
  imports: [
    HealthModule,
    AuthModule,
    UsersModule,
    CoursesModule,
    CategoriesModule,
    EnrollmentsModule,
    LessonsModule,
    ProgressModule,
    AnalyticsModule,
    QuizzesModule,
    AssignmentsModule,
    UploadsModule,
    StudentModule,
    ManagementModule,
  ],
})
class AppModule {}

export async function createApp(
  config: ApiConfig,
  options: { logging?: boolean } = {},
) {
  const app = await NestFactory.create<NestExpressApplication>(
    { module: AppModule, imports: [ApiConfigModule.configure(config)] },
    {
      abortOnError: false,
      logger:
        options.logging === false
          ? false
          : new ConsoleLogger({ json: config.logFormat === 'json' }),
    },
  );
  if (config.auth?.trustedProxyIps?.length) {
    app.set('trust proxy', config.auth.trustedProxyIps);
  }
  if (config.auth?.webOrigin) {
    app.enableCors({ origin: config.auth.webOrigin, credentials: true });
  }
  // Keeping the prefix on URI versions leaves version-neutral probes at /health.
  app.enableVersioning({
    type: VersioningType.URI,
    prefix: 'api/v',
    defaultVersion: '1',
  });
  app.use(
    requestLogging(options.logging === false ? undefined : new Logger('HTTP')),
  );
  app.useBodyParser('json', { limit: '512kb' });
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.useGlobalInterceptors(new ResponseInterceptor(app.get(Reflector)));
  app.useGlobalFilters(
    new ApiExceptionFilter(
      options.logging === false ? undefined : new Logger('HTTP'),
    ),
  );

  const swagger = new DocumentBuilder()
    .setTitle('EduBridge Myanmar API')
    .addBearerAuth()
    .setVersion('1')
    .build();
  SwaggerModule.setup('api/v1/docs', app, () =>
    SwaggerModule.createDocument(app, swagger),
  );

  return app;
}
