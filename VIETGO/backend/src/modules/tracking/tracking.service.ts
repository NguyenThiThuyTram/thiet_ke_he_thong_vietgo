import { Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { Prisma, Shipments } from '../../../generated/prisma/client.js';
import { ApiException } from '../../common/filters/api-exception.filter.js';
import type { AuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { assertOwnedByUser } from '../../common/utils/ownership.js';
import { PrismaService } from '../../database/prisma.service.js';
import { GhnAdapter } from '../../integrations/carriers/ghn/ghn.adapter.js';
import { GhtkAdapter } from '../../integrations/carriers/ghtk/ghtk.adapter.js';
import { canUpdateStatus, isGhtkInformational, mapGhnStatus, mapGhtkStatus } from './tracking-status.js';
import { trackingDetails } from './tracking-details.js';

type TrackingShipment = Shipments & {
  relation_rate_id_carrier_id?: { relation_quote_attempt_id_carrier_id: { is_mock: boolean } };
};

function trackingSummary(row: TrackingShipment) {
  return {
    shipmentId: row.shipment_id.toString(), shipmentStatus: row.shipment_status,
    statusUpdatedAt: row.status_updated_at,
    syncStatus: row.relation_rate_id_carrier_id?.relation_quote_attempt_id_carrier_id.is_mock ? 'DEMO' : row.tracking_sync_status,
    lastCheckedAt: row.tracking_last_checked_at, lastError: row.tracking_last_error,
  };
}

async function ownedShipment(db: Prisma.TransactionClient, user: AuthenticatedUser, id: bigint) {
  const row = await db.shipments.findUnique({
    where: { shipment_id: id },
    include: { relation_rate_id_carrier_id: { select: { relation_quote_attempt_id_carrier_id: { select: { is_mock: true } } } } },
  });
  if (!row) throw new ApiException(404, 'NOT_FOUND', 'Không tìm thấy vận đơn');
  assertOwnedByUser(user, row.user_id);
  return row;
}

@Injectable()
export class TrackingService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(GhnAdapter) private readonly ghn: GhnAdapter,
    @Inject(GhtkAdapter) private readonly ghtk: GhtkAdapter,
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
        description: event.description, details: event.details, eventTime: event.event_time, receivedAt: event.received_at,
      })), page, pageSize, total };
    }, { isolationLevel: 'RepeatableRead' });
  }

  async refresh(user: AuthenticatedUser, id: bigint) {
    const shipment = await ownedShipment(this.db, user, id);
    if (shipment.booking_status !== 'SUCCESS' || !shipment.carrier_tracking_code) {
      throw new ApiException(409, 'CONFLICT', 'Vận đơn chưa được hãng xác nhận');
    }
    const carrier = await this.db.carriers.findUnique({ where: { carrier_id: shipment.carrier_id } });
    const adapter = carrier?.carrier_code === 'GHN' ? this.ghn : carrier?.carrier_code === 'GHTK' ? this.ghtk : null;
    if (!adapter || shipment.tracking_sync_status === 'DEMO'
      || shipment.relation_rate_id_carrier_id?.relation_quote_attempt_id_carrier_id.is_mock) {
      throw new ApiException(502, 'CARRIER_ERROR', 'Chưa có kết nối theo dõi cho vận đơn này');
    }

    let result: Awaited<ReturnType<GhnAdapter['getTracking']>>;
    try {
      result = await adapter.getTracking(shipment.carrier_tracking_code);
      if (result.carrierTrackingCode !== shipment.carrier_tracking_code || !result.events.length) {
        throw new Error('Invalid tracking response');
      }
    } catch {
      await this.db.shipments.update({ where: { shipment_id: id }, data: {
        tracking_sync_status: 'ERROR', tracking_last_checked_at: new Date(),
        tracking_last_error: 'Không thể lấy trạng thái từ hãng',
      } });
      throw new ApiException(502, 'CARRIER_ERROR', 'Không thể lấy trạng thái từ hãng. Lịch sử đã lưu được giữ nguyên.');
    }

    return this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT shipment_id FROM shipments WHERE shipment_id = ${id} FOR UPDATE`;
      const current = await ownedShipment(tx, user, id);
      let status = current.shipment_status;
      let updatedAt = current.status_updated_at;
      let needsReview = false;
      for (const event of result.events) {
        const normalized = carrier?.carrier_code === 'GHN' ? mapGhnStatus(event.rawStatus)
          : carrier?.carrier_code === 'GHTK' ? mapGhtkStatus(event.rawStatus) : null;
        const informational = carrier?.carrier_code === 'GHTK' && isGhtkInformational(event.rawStatus);
        const eventTime = event.eventTime ? new Date(event.eventTime) : null;
        const validTime = eventTime && Number.isFinite(eventTime.getTime()) ? eventTime : null;
        const reviewReason = informational ? null : !normalized ? 'UNKNOWN_STATUS'
          : normalized === status ? null : validTime && updatedAt && validTime < updatedAt ? 'STALE_EVENT'
          : !canUpdateStatus(status, normalized) ? 'INVALID_TRANSITION' : null;
        const fingerprint = createHash('sha256').update(JSON.stringify([
          carrier?.carrier_code, shipment.carrier_tracking_code,
          event.carrierEventId ?? event.rawStatus, event.carrierEventId ? null : validTime?.toISOString() ?? null,
        ])).digest('hex');
        const existing = await tx.trackingEvents.findUnique({
          where: { shipment_id_event_fingerprint: { shipment_id: id, event_fingerprint: fingerprint } },
        });
        let details: Record<string, string> = {};
        if (normalized && event.details) {
          try { details = trackingDetails(normalized, event.details, false); } catch { /* Ignore invalid carrier metadata. */ }
        }
        if (!existing) {
          await tx.trackingEvents.create({ data: {
            shipment_id: id, carrier_event_id: event.carrierEventId, event_fingerprint: fingerprint,
            carrier_status: event.rawStatus.slice(0, 100), normalized_status: normalized,
            description: event.description, event_time: validTime,
            review_reason: reviewReason,
            ...(Object.keys(details).length ? { details } : {}),
          } });
        } else if ((Object.keys(details).length && !existing.details) || (reviewReason && !existing.review_reason)) {
          await tx.trackingEvents.update({ where: { tracking_event_id: existing.tracking_event_id }, data: {
            ...(Object.keys(details).length && !existing.details ? { details } : {}),
            ...(reviewReason && !existing.review_reason ? { review_reason: reviewReason } : {}),
          } });
        }
        if (reviewReason) { needsReview = true; continue; }
        if (!normalized) continue;
        if (normalized === status) continue;
        if ((validTime && updatedAt && validTime < updatedAt) || !canUpdateStatus(status, normalized)) {
          needsReview = true;
          continue;
        }
        status = normalized;
        updatedAt = validTime ?? new Date();
      }
      const row = await tx.shipments.update({ where: { shipment_id: id }, data: {
        shipment_status: status, status_updated_at: updatedAt,
        tracking_sync_status: needsReview ? 'ERROR' : 'SUCCESS',
        tracking_last_checked_at: new Date(),
        tracking_last_error: needsReview ? 'Trạng thái từ hãng cần được xác minh theo quy tắc chuyển trạng thái' : null,
      } });
      return trackingSummary(row);
    });
  }
}
