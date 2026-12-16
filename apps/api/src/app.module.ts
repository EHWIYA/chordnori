import { Module } from '@nestjs/common';
import { AdminController } from './admin/admin.controller.js';
import { AdminService } from './admin/admin.service.js';
import { AuthController } from './auth/auth.controller.js';
import { AuthService } from './auth/auth.service.js';
import { AdminGuard, UserGuard } from './auth/guards.js';
import { Clock } from './common/clock.js';
import { LimitsService } from './common/limits.service.js';
import { APP_CONFIG, loadConfig } from './config.js';
import { ContentController } from './content/content.controller.js';
import { ContentService } from './content/content.service.js';
import { HealthController } from './health.controller.js';
import { LearningController } from './learning/learning.controller.js';
import { LearningService } from './learning/learning.service.js';
import { PrismaService } from './prisma.service.js';

@Module({
  controllers: [
    HealthController,
    AuthController,
    ContentController,
    LearningController,
    AdminController,
  ],
  providers: [
    { provide: APP_CONFIG, useFactory: () => loadConfig() },
    Clock,
    PrismaService,
    LimitsService,
    AuthService,
    UserGuard,
    AdminGuard,
    ContentService,
    LearningService,
    AdminService,
  ],
})
export class AppModule {}
