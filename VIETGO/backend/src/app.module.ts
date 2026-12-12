import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ApiExceptionFilter } from './common/filters/api-exception.filter.js';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard.js';
import { RolesGuard } from './common/guards/roles.guard.js';
import { BigIntSerializerInterceptor } from './common/interceptors/bigint-serializer.interceptor.js';
import { ConfigModule } from './config/config.module.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthController } from './health.controller.js';
import { CarrierIntegrationModule } from './integrations/carriers/carrier-integration.module.js';
import { AuthFoundationModule } from './modules/auth/auth-foundation.module.js';
import { AdminMonitoringModule } from './modules/admin/admin-monitoring.module.js';
import { ComplaintsModule } from './modules/complaints/complaints.module.js';
import { AdminDashboardModule } from './modules/dashboard/admin-dashboard.module.js';
import { ShipmentsModule } from './modules/shipments/shipments.module.js';
import { RepeatBoxModule } from './modules/repeatbox/repeatbox.module.js';
import { TrackingModule } from './modules/tracking/tracking.module.js';
import { QuotesModule } from './modules/quotes/quotes.module.js';

@Module({
  imports: [
    ConfigModule, DatabaseModule, AuthFoundationModule, CarrierIntegrationModule,
    QuotesModule, ShipmentsModule, TrackingModule, RepeatBoxModule, ComplaintsModule, AdminMonitoringModule, AdminDashboardModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
    { provide: APP_INTERCEPTOR, useClass: BigIntSerializerInterceptor },
  ],
})
export class AppModule {}
