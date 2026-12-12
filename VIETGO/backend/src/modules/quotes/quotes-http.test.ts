import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Module, ValidationPipe } from '@nestjs/common';
import { NestFactory, Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { ApiException, ApiExceptionFilter } from '../../common/filters/api-exception.filter.js';
import { QuotesController } from './quotes.controller.js';
import { QuotesService } from './quotes.service.js';
import type { PrismaService } from '../../database/prisma.service.js';

const payload = { sender: { name: 'Sender', phone: '0900000001', address: 'Test A', provinceCode: '79', wardCode: '26734' },
  receiver: { name: 'Receiver', phone: '0900000002', address: 'Test B', provinceCode: '01', wardCode: '00001' },
  parcel: { weightGrams: 500 }, payer: 'SHOP', codAmount: '0' };
const stub = { create: async (user: string) => ({ id: '21', createdAt: new Date().toISOString(), rates: [], attempts: [], user }),
  get: async (user: string, id: string) => { if (user !== '7') throw new ApiException(403, 'FORBIDDEN', 'Foreign quote'); return { id }; } };
@Module({ controllers: [QuotesController], providers: [{ provide: QuotesService, useValue: stub }] })
class QuotesHttpTestModule {}

test('HTTP: real JWT/RBAC guards, DTO validation, authenticated owner and 201 contract', async () => {
  const app = await NestFactory.create(QuotesHttpTestModule, { logger: false });
  const jwt = new JwtService({ secret: 'quotes-test-only-secret-at-least-32-bytes', signOptions: { issuer: 'vietgo', audience: 'vietgo-api', expiresIn: '1h' } });
  const db = { users: { findUnique: async ({ where }: { where: { user_id: bigint } }) => ({ user_id: where.user_id, role: where.user_id === 9n ? 'ADMIN' : 'USER', email: 'test@example.invalid' }) } };
  const reflector = new Reflector();
  app.useGlobalGuards(new JwtAuthGuard(reflector, jwt, db as unknown as PrismaService), new RolesGuard(reflector));
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
  app.useGlobalFilters(new ApiExceptionFilter()); app.setGlobalPrefix('api/v1');
  await app.listen(0, '127.0.0.1');
  try {
    const base = await app.getUrl();
    const post = (token?: string, body: unknown = payload) => fetch(`${base}/api/v1/quotes`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
    assert.equal((await post()).status, 401);
    assert.equal((await post('invalid')).status, 401);
    assert.equal((await post(jwt.sign({ sub: '9' }))).status, 403);
    const user = jwt.sign({ sub: '7' });
    assert.equal((await post(user, { ...payload, userId: '99' })).status, 400);
    assert.equal((await post(user, { ...payload, parcel: { weightGrams: 0 } })).status, 400);
    const response = await post(user); assert.equal(response.status, 201);
    assert.equal((await response.json() as { user: string }).user, '7');
    assert.equal((await fetch(`${base}/api/v1/quotes/21`, { headers: { Authorization: `Bearer ${jwt.sign({ sub: '8' })}` } })).status, 403);
  } finally { await app.close(); }
});
