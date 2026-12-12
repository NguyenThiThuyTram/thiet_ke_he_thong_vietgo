import { Inject, Injectable } from '@nestjs/common';
import type { Prisma, Shipments } from '../../../generated/prisma/client.js';
import { ApiException } from '../../common/filters/api-exception.filter.js';
import type { AuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { assertOwnedByUser } from '../../common/utils/ownership.js';
import { EnvService } from '../../config/env.service.js';
import { PrismaService } from '../../database/prisma.service.js';
import { demoTrackingPrefix } from '../../integrations/carriers/demo-carrier.adapter.js';

const demoTransitions = new Map([
  ['WAITING_PICKUP', 'PICKED_UP'],
  ['PICKED_UP', 'IN_TRANSIT'],
  ['IN_TRANSIT', 'OUT_FOR_DELIVERY'],
  ['OUT_FOR_DELIVERY', 'DELIVERED'],
]);

function trackingSummary(row: Shipments) {
  return {
    shipmentId: row.shipment_id.toString(), shipmentStatus: row.shipment_status,
    statusUpdatedAt: row.status_updated_at, syncStatus: row.tracking_sync_status,
    lastCheckedAt: row.tracking_last_checked_at, lastError: row.tracking_last_error,
  };
}

async function ownedShipment(db: Prisma.TransactionClient, user: AuthenticatedUser, id: bigint) {
  const row = await db.shipments.findUnique({ where: { shipment_id: id } });
  if (!row) throw new ApiException(404, 'NOT_FOUND', 'Không tìm thấy vận đơn');
  assertOwnedByUser(user, row.user_id);
  return row;
}

@Injectable()
export class TrackingService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(EnvService) private readonly env: EnvService,
  ) {}

  async summary(user: AuthenticatedUser, id: bigint) {
    return trackingSummary(await ownedShipment(this.db, user, id));
  }

  async cod(user: AuthenticatedUser, id: bigint) {
    const row = await ownedShipment(this.db, user, id);
    return {
      shipmentId: row.shipment_id.toString(), amount: row.cod_amount.toString(), dataStatus: row.cod_data_status,
      status: row.cod_status, carrierStatus: row.cod_carrier_status, source: row.cod_source, updatedAt: row.cod_updated_at,
    };
  }

  async events(user: AuthenticatedUser, id: bigint, page: number, pageSize: number) {
    return this.db.$transaction(async (tx) => {
      await ownedShipment(tx, user, id);
      const where = { shipment_id: id };
      const total = await tx.trackingEvents.count({ where });
      const events = page > Math.ceil(total / pageSize) ? [] : await tx.trackingEvents.findMany({
        where, orderBy: [{ received_at: 'desc' }, { tracking_event_id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize,
      });
      return { items: events.map((event) => ({
        id: event.tracking_event_id.toString(), carrierStatus: event.carrier_status, normalizedStatus: event.normalized_status,
        description: event.description, eventTime: event.event_time, receivedAt: event.received_at,
      })), page, pageSize, total };
    }, { isolationLevel: 'RepeatableRead' });
  }

  async refresh(user: AuthenticatedUser, id: bigint) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT shipment_id FROM shipments WHERE shipment_id = ${id} FOR UPDATE`;
      const row = await ownedShipment(tx, user, id);
      if (this.env.carrierMode !== 'demo' || row.booking_status !== 'SUCCESS' || !row.carrier_tracking_code?.startsWith(demoTrackingPrefix)) {
        throw new ApiException(502, 'CARRIER_ERROR', 'Chưa có kết nối tracking được xác minh cho vận đơn này');
      }
      const time = new Date();
      const nextStatus = demoTransitions.get(row.shipment_status ?? '');
      const codEvent = row.shipment_status === 'DELIVERED' && row.cod_data_status === 'PENDING' && row.cod_amount > 0n;
      if (nextStatus) {
        const raw = 'DEMO_' + nextStatus;
        await tx.trackingEvents.create({
          data: { shipment_id: id, event_fingerprint: raw, carrier_status: raw, normalized_status: nextStatus, event_time: time, description: 'Sự kiện vận chuyển mô phỏng' },
        });
      }
      const updated = await tx.shipments.update({
        where: { shipment_id: id },
        data: {
          tracking_sync_status: 'DEMO', tracking_last_checked_at: time,
          ...(nextStatus && { shipment_status: nextStatus, status_updated_at: time, updated_at: time }),
          ...(codEvent && {
            cod_data_status: 'AVAILABLE', cod_status: 'COLLECTED', cod_carrier_status: 'DEMO_COD_COLLECTED',
            cod_source: 'DEMO', cod_updated_at: time, updated_at: time,
          }),
        },
      });
      return trackingSummary(updated);
    });
  }
}
