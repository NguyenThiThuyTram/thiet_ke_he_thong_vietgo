import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { Global, Module, ValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, NestFactory } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ApiException, ApiExceptionFilter } from '../../../common/filters/api-exception.filter.js';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../../common/guards/roles.guard.js';
import { BigIntSerializerInterceptor } from '../../../common/interceptors/bigint-serializer.interceptor.js';
import { EnvService } from '../../../config/env.service.js';
import { DatabaseModule } from '../../../database/database.module.js';
import { PrismaService } from '../../../database/prisma.service.js';
import { GhnAdapter } from '../../../integrations/carriers/ghn/ghn.adapter.js';
import { GhtkAdapter } from '../../../integrations/carriers/ghtk/ghtk.adapter.js';
import type { CarrierAdapter, CarrierBookingResult, CarrierCode, NormalizedBookingRequest } from '../../../integrations/carriers/interfaces/carrier-adapter.js';
import { AuthFoundationModule } from '../../auth/auth-foundation.module.js';
import { ShipmentsService } from '../application/shipments.service.js';
import { ShipmentsRepository } from '../infrastructure/shipments.repository.js';
import { AdminShipmentsController, ShipmentsController } from '../presentation/shipments.controller.js';
import { ShipmentsModule } from '../shipments.module.js';

export const ownerId = -11n;
export const otherId = -12n;
export const adminId = -13n;

export function carrierResult(status: CarrierBookingResult['status'], overrides: Partial<CarrierBookingResult> = {}): CarrierBookingResult {
  return { status, carrierTrackingCode: null, carrierReference: null, confirmedShippingFeeVnd: null, confirmedTotalFeeVnd: null,
    rawStatus: null, errorCode: null, ...overrides };
}

type CarrierEnvironment = Partial<Pick<EnvService, 'ghnBaseUrl' | 'ghnToken' | 'ghnShopId' | 'ghnSandboxBookingEnabled' | 'carrierQuoteCatalogPath' | 'carrierRequestTimeoutMs'>>;

export async function startShipmentTestApp(databaseUrl: string, carrierEnv?: CarrierEnvironment) {
  const target = new URL(databaseUrl);
  assert.equal(target.hostname, '127.0.0.1');
  assert.equal(target.pathname, '/shipment_test');
  assert.equal(target.username, 'shipment_test');
  assert.notEqual(target.port, '5433');
  assert.notEqual(target.port, '5434');
  const jwtSecret = randomBytes(32).toString('hex');
  const settings = { databaseUrl, jwtSecret, carrierRequestTimeoutMs: 10_000, ghnBaseUrl: '', ghnToken: '', ghnShopId: '',
    ghnSandboxBookingEnabled: false, carrierQuoteCatalogPath: '', ...carrierEnv };
  const controls = {
    creates: [] as { carrier: string; input: NormalizedBookingRequest }[],
    lookups: [] as { carrier: string; reference: string }[],
    onCreate: async (input: NormalizedBookingRequest, carrier: string): Promise<CarrierBookingResult> => carrierResult('SUCCESS', {
      carrierTrackingCode: `${carrier}-${input.rateId}`, carrierReference: `${carrier}-REF-${input.rateId}`,
      confirmedShippingFeeVnd: '30000', confirmedTotalFeeVnd: '35000',
    }),
    onLookup: async (_reference: string, _carrier: string): Promise<CarrierBookingResult | null> => null,
  };

  // Supply test adapters through DI so the production Booking gate can keep rejecting unavailable adapters.
  function carrierDouble(carrier: CarrierCode): CarrierAdapter {
    const createBooking = async (input: NormalizedBookingRequest) => {
      controls.creates.push({ carrier, input });
      return controls.onCreate(input, carrier);
    };
    return {
      carrier,
      getRates: async () => assert.fail('Unexpected carrier quote in Shipments test'),
      getTracking: async () => assert.fail('Unexpected carrier tracking in Shipments test'),
      createBooking,
      prepareBooking: (input) => ({ kind: 'ready', dispatch: () => createBooking(input) }),
      findBooking: async (reference) => {
        controls.lookups.push({ carrier, reference });
        return controls.onLookup(reference, carrier);
      },
    };
  }

  @Global()
  @Module({ providers: [{ provide: EnvService, useValue: settings }], exports: [EnvService] })
  class TestConfigModule {}

  @Module({
    imports: [TestConfigModule, DatabaseModule, AuthFoundationModule, ...(carrierEnv ? [ShipmentsModule] : [])],
    controllers: carrierEnv ? [] : [ShipmentsController, AdminShipmentsController],
    providers: [
      ...(!carrierEnv ? [ShipmentsService, ShipmentsRepository,
        { provide: GhnAdapter, useValue: carrierDouble('GHN') }, { provide: GhtkAdapter, useValue: carrierDouble('GHTK') }] : []),
      { provide: APP_GUARD, useClass: JwtAuthGuard }, { provide: APP_GUARD, useClass: RolesGuard },
      { provide: APP_FILTER, useClass: ApiExceptionFilter }, { provide: APP_INTERCEPTOR, useClass: BigIntSerializerInterceptor },
    ],
  })
  class TestAppModule {}

  const app = await NestFactory.create(TestAppModule, { logger: false, abortOnError: false });
  try {
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true,
      exceptionFactory: () => new ApiException(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ') }));
    await app.listen(0, '127.0.0.1');
    const jwt = app.get(JwtService);
    const actors = { owner: ownerId, other: otherId, admin: adminId };
    const issueToken = (actor: keyof typeof actors) => jwt.sign({ sub: actors[actor].toString() });
    const db = app.get(PrismaService);
    const base = `${await app.getUrl()}/api/v1`;
    const request = (path: string, actor: keyof typeof actors | null = 'owner', body?: object) => fetch(`${base}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { ...(actor && { Authorization: `Bearer ${issueToken(actor)}` }), ...(body && { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    function close() {
      app.getHttpServer().closeAllConnections();
      return app.close();
    }
    return { base, db, request, issueToken, controls, settings, close };
  } catch (error) {
    await app.close();
    throw error;
  }
}
