import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { ClientThrottlerGuard } from './common/client-throttler.guard.js';
import { AdminController } from './admin/admin.controller.js';
import { AccountController } from './auth/account.controller.js';
import { AuthController } from './auth/auth.controller.js';
import { AuthService } from './auth/auth.service.js';
import { csrfMiddleware, SessionMiddleware, SessionService } from './auth/session.js';
import { BookingsController } from './bookings/bookings.controller.js';
import { AuditModule } from './common/audit.service.js';
import { HealthController } from './health.controller.js';
import { ExternalSyncService } from './integrations/external-sync.service.js';
import { GoogleService } from './integrations/google.service.js';
import { GoogleCallbackController, IntegrationsController } from './integrations/integrations.controller.js';
import { JobsService } from './jobs/jobs.service.js';
import { AppointmentsController } from './manage/appointments.controller.js';
import { BusinessCreateController, BusinessManageController } from './manage/business.controller.js';
import { ScheduleController } from './manage/schedule.controller.js';
import { InviteController, TeamController } from './manage/team.controller.js';
import { MailService } from './notifications/mail.service.js';
import { NotificationsController } from './notifications/notifications.controller.js';
import { NotificationsService } from './notifications/notifications.service.js';
import { PrismaModule } from './prisma/prisma.service.js';
import { PublicController } from './public/public.controller.js';
import { AvailabilityService } from './scheduling/availability.service.js';
import { BookingService } from './scheduling/booking.service.js';

@Module({
  imports: [
    PrismaModule,
    AuditModule,
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot({
      throttlers: [{ name: 'default', ttl: 60_000, limit: 120 }],
      // Integration tests create many accounts from one address; one test switches this back on.
      skipIf: () => process.env.NODE_ENV === 'test' && process.env.THROTTLE_IN_TESTS !== 'true',
    }),
  ],
  controllers: [
    HealthController,
    AuthController,
    AccountController,
    PublicController,
    BookingsController,
    NotificationsController,
    BusinessCreateController,
    InviteController,
    BusinessManageController,
    TeamController,
    ScheduleController,
    AppointmentsController,
    IntegrationsController,
    GoogleCallbackController,
    AdminController,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ClientThrottlerGuard },
    SessionService,
    AuthService,
    MailService,
    NotificationsService,
    GoogleService,
    ExternalSyncService,
    AvailabilityService,
    BookingService,
    JobsService,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(SessionMiddleware, csrfMiddleware).forRoutes('*');
  }
}
