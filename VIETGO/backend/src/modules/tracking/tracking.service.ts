import { Inject, Injectable } from '@nestjs/common';
import type { Prisma, Shipments } from '../../../generated/prisma/client.js';
import { ApiException } from '../../common/filters/api-exception.filter.js';
import type { AuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { assertOwnedByUser } from '../../common/utils/ownership.js';
import { PrismaService } from '../../database/prisma.service.js';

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
    await ownedShipment(this.db, user, id);
    throw new ApiException(502, 'CARRIER_ERROR', 'Chưa có kết nối tracking với hãng được xác minh');
  }
}
