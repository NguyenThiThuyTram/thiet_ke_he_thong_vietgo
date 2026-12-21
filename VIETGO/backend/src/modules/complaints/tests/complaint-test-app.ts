import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { Global, Module, ValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, NestFactory } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ApiExceptionFilter } from '../../../common/filters/api-exception.filter.js';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../../common/guards/roles.guard.js';
import { BigIntSerializerInterceptor } from '../../../common/interceptors/bigint-serializer.interceptor.js';
import { EnvService } from '../../../config/env.service.js';
import { DatabaseModule } from '../../../database/database.module.js';
import { PrismaService } from '../../../database/prisma.service.js';
import { AdminMonitoringModule } from '../../admin/admin-monitoring.module.js';
import { AuthFoundationModule } from '../../auth/auth-foundation.module.js';
import { AdminDashboardModule } from '../../dashboard/admin-dashboard.module.js';
import { ComplaintsModule } from '../complaints.module.js';
import { hashPassword } from '../../auth/password.js';
import { TrackingModule } from '../../tracking/tracking.module.js';
import { RepeatBoxModule } from '../../repeatbox/repeatbox.module.js';
import { ShipmentsModule } from '../../shipments/shipments.module.js';
import { invalid } from '../../../common/pipes/contract-validation.js';

const address = {
  sender_name: 'Integration sender', sender_phone: '0900000000', sender_address: 'Integration address',
  sender_province_code: '1', sender_ward_code: '1', receiver_name: 'Integration receiver',
  receiver_phone: '0900000001', receiver_address: 'Integration destination', receiver_province_code: '1', receiver_ward_code: '1',
};

async function fixtures(db: PrismaService, password: string) {
  const passwordHash = await hashPassword(password);
  assert.equal(await db.users.count(), 0, 'Use a fresh disposable database');
  const users = [-11n, -12n, -13n];
  await db.users.createMany({ data: users.map((id) => ({
    user_id: id, full_name: 'Complaint integration', email: `complaint-test${id}@example.invalid`,
    password_hash: passwordHash, role: id === -13n ? 'ADMIN' : 'USER',
  })) });
  const carrier = await db.carriers.create({ data: { carrier_code: 'GHN', carrier_name: 'GHN test fixture' } });
  const service = await db.carrierServices.create({ data: {
    carrier_id: carrier.carrier_id, service_code: 'COMPLAINT-INT', service_name: 'Complaint integration',
  } });
  for (const id of users.slice(0, 2)) {
    await db.rateRequests.create({ data: { ...address, rate_request_id: id, user_id: id } });
    await db.quoteAttempts.create({ data: {
      quote_attempt_id: id, rate_request_id: id, carrier_id: carrier.carrier_id,
      request_status: id === -11n ? 'TIMEOUT' : 'SUCCESS', error_message: 'internal test token',
    } });
    await db.rates.create({ data: {
      rate_id: id, carrier_id: carrier.carrier_id, quote_attempt_id: id, service_id: service.service_id,
    } });
    await db.shipments.create({ data: {
      ...address, shipment_id: id, user_id: id, rate_id: id, carrier_id: carrier.carrier_id,
      booking_key: `complaint-int${id}`, vietgo_tracking_code: `complaint-track${id}`, parcel_snapshot: { weightGrams: 500 }, payer: 'SHOP',
      booking_status: id === -11n ? 'UNKNOWN' : 'PENDING', tracking_sync_status: id === -11n ? 'ERROR' : null,
      tracking_last_checked_at: id === -11n ? new Date() : null,
    } });
  }
  await db.bookingAttempts.create({ data: { shipment_id: -11n, attempt_no: 1, attempt_status: 'UNKNOWN' } });
}

export async function startComplaintTestApp(databaseUrl: string, frontendOrigin?: string) {
  const target = new URL(databaseUrl);
  assert.equal(target.hostname, '127.0.0.1');
  assert.match(target.pathname, /^\/complaint_test(?:_[a-z0-9]+)?$/);
  assert.ok(target.username === 'complaint_test' || target.username === target.pathname.slice(1));
  const jwtSecret = randomBytes(32).toString('hex');

  @Global()
  @Module({ providers: [{ provide: EnvService, useValue: { databaseUrl, jwtSecret, ghnBaseUrl: '', ghtkBaseUrl: '', carrierQuoteCatalogPath: '', carrierRequestTimeoutMs: 1000 } }], exports: [EnvService] })
  class TestConfigModule {}

  @Module({
    imports: [TestConfigModule, DatabaseModule, AuthFoundationModule, ShipmentsModule, TrackingModule, RepeatBoxModule, ComplaintsModule, AdminMonitoringModule, AdminDashboardModule],
    providers: [
      { provide: APP_GUARD, useClass: JwtAuthGuard }, { provide: APP_GUARD, useClass: RolesGuard },
      { provide: APP_FILTER, useClass: ApiExceptionFilter }, { provide: APP_INTERCEPTOR, useClass: BigIntSerializerInterceptor },
    ],
  })
  class TestAppModule {}

  const metadataWarnings: string[] = [];
  const logger = {
    log() {}, error() {},
    warn(message: unknown) {
      if (typeof message === 'string' && /(?:ComplaintController|AdminMonitoringController)\..*no decorator metadata/.test(message)) {
        metadataWarnings.push(message.split('(')[0]);
      }
    },
  };
  const app = await NestFactory.create(TestAppModule, { logger, abortOnError: false });
  try {
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({
      transform: true, whitelist: true, forbidNonWhitelisted: true, exceptionFactory: () => invalid('request', 'Dữ liệu không hợp lệ'),
    }));
    if (frontendOrigin) app.enableCors({ origin: frontendOrigin, credentials: false });
    await app.listen(0, '127.0.0.1');
    assert.deepEqual(metadataWarnings, []);
    const db = app.get(PrismaService);
    const password = randomBytes(18).toString('hex');
    await fixtures(db, password);
    const jwt = app.get(JwtService);
    const token = (sub: string) => jwt.sign({ sub }, { issuer: 'vietgo', audience: 'vietgo-api', expiresIn: '5m' });
    return {
      app, db, password, base: `${await app.getUrl()}/api/v1`,
      owner: token('-11'), stranger: token('-12'), admin: token('-13'),
    };
  } catch (error) {
    await app.close();
    throw error;
  }
}
