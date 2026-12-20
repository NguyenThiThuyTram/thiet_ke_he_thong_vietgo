import 'reflect-metadata';
import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import type { PrismaService } from '../../../database/prisma.service.js';
import { AdminMonitoringRepository } from '../infrastructure/admin-monitoring.repository.js';

test('Projects database aggregation to dashboard totals without forcing UNKNOWN into FAILED', async () => {
  const queryRaw = mock.fn(async (_query: TemplateStringsArray, ..._values: unknown[]) => [
    { shipments: 8n, pending: 2n, unknown: 3n, errors: 1n },
  ]);
  const monitoring = new AdminMonitoringRepository({ $queryRaw: queryRaw } as unknown as PrismaService);
  assert.deepEqual(await monitoring.dashboard(), {
    shipmentCount: 8, pendingBookingCount: 2, unknownBookingCount: 3, integrationErrorCount: 1,
  });
  assert.equal(queryRaw.mock.callCount(), 1);
  assert.match(queryRaw.mock.calls[0].arguments[0].join(' '), /WHERE is_error/);
});

test('Maps integration issue timestamps and nullable signed bigint references from database rows', async () => {
  const occurredAt = new Date('2026-12-10T00:00:00Z');
  const queryRaw = mock.fn(async (_query: TemplateStringsArray, ..._values: unknown[]): Promise<unknown[]> => [{ count: 10n }]);
  queryRaw.mock.mockImplementationOnce(async () => [
    { carrier: 'GHN', operation: 'BOOKING', code: 'BOOKING_UNKNOWN', message: 'Unknown', occurred_at: occurredAt, reference_id: -4n },
    { carrier: 'GHTK', operation: 'QUOTE', code: 'CARRIER_ERROR', message: 'Error', occurred_at: occurredAt, reference_id: null },
  ]);
  const monitoring = new AdminMonitoringRepository({
    $queryRaw: queryRaw, $transaction: (queries: Promise<unknown>[]) => Promise.all(queries),
  } as unknown as PrismaService);
  const page = await monitoring.issues({ page: 2, pageSize: 2 });
  assert.deepEqual(page.items.map((row) => row.referenceId), ['-4', null]);
  assert.equal(page.items[0].occurredAt, occurredAt.toISOString());
  assert.deepEqual({ page: page.page, pageSize: page.pageSize, total: page.total }, { page: 2, pageSize: 2, total: 10 });
  assert.deepEqual(queryRaw.mock.calls[0].arguments.slice(-2), [2, 2]);
});
