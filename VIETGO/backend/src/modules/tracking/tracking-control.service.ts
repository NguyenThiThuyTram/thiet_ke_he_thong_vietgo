import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ApiException } from '../../common/filters/api-exception.filter.js';
import type { AuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { assertOwnedByUser } from '../../common/utils/ownership.js';
import { EnvService } from '../../config/env.service.js';
import { PrismaService } from '../../database/prisma.service.js';
import { canUpdateStatus, nextStatuses, trackingStatuses } from './tracking-status.js';
import { trackingDetails } from './tracking-details.js';

const manualCodFields = {
  cod_amount: true, cod_source: true, cod_data_status: true, cod_status: true,
  booking_status: true, user_id: true,
  relation_rate_id_carrier_id: { select: { relation_quote_attempt_id_carrier_id: { select: { is_mock: true } } } },
} as const;

function canEditDemoCod(row: {
  cod_amount: bigint;
  cod_source: string | null;
  booking_status: string;
  relation_rate_id_carrier_id: { relation_quote_attempt_id_carrier_id: { is_mock: boolean } };
}) {
  return row.booking_status === 'SUCCESS' && row.cod_amount > 0n && row.cod_source === 'DEMO'
    && row.relation_rate_id_carrier_id.relation_quote_attempt_id_carrier_id.is_mock;
}

@Injectable()
export class TrackingControlService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(EnvService) private readonly env: EnvService,
  ) {}

  availability() {
    return { enabled: this.env.trackingManualEnabled };
  }

  private checkEnabled() {
    if (!this.env.trackingManualEnabled) throw new ApiException(404, 'NOT_FOUND', 'Không tìm thấy chức năng');
  }

  async createSample(user: AuthenticatedUser) {
    this.checkEnabled();
    return this.db.$transaction(async tx => {
      const service = await tx.carrierServices.findFirst({ where: { relation_carrier_id: { carrier_code: 'GHN' } }, orderBy: { is_active: 'desc' } });
      if (!service) throw new ApiException(503, 'SERVICE_UNAVAILABLE', 'Chưa có dịch vụ GHN trong cơ sở dữ liệu');
      const now = new Date();
      const key = randomUUID();
      const address = {
        sender_name: 'Shop mẫu', sender_phone: '0900000001', sender_address: '18 Nguyễn Thị Minh Khai, TP. Hồ Chí Minh', sender_province_code: '79', sender_ward_code: '26734',
        receiver_name: 'Người nhận mẫu', receiver_phone: '0900000002', receiver_address: '27 Trần Phú, Đà Nẵng', receiver_province_code: '48', receiver_ward_code: '20194',
      };
      const parcel = { description: 'Cà phê mẫu', weightGrams: 650, lengthCm: 24, widthCm: 15, heightCm: 10,
        declaredValue: '280000', items: [{ name: 'Cà phê', quantity: 2, price: '140000', code: 'CF' }] };
      const quote = await tx.rateRequests.create({ data: { ...address, user_id: BigInt(user.id), payer: 'SHOP', cod_amount: 280000n,
        parcels_rate_request_id: { create: { item_description: parcel.description, weight_grams: parcel.weightGrams,
          length_cm: 24, width_cm: 15, height_cm: 10, declared_value: 280000n,
          parcel_items_parcel_id: { create: { item_name: 'Cà phê', quantity: 2, item_price: 140000n, item_code: 'CF' } } } } } });
      const attempt = await tx.quoteAttempts.create({ data: { rate_request_id: quote.rate_request_id, carrier_id: service.carrier_id,
        request_status: 'SUCCESS', is_mock: true, completed_at: now } });
      const rate = await tx.rates.create({ data: { quote_attempt_id: attempt.quote_attempt_id, carrier_id: service.carrier_id,
        service_id: service.service_id, shipping_fee: 30000n, total_fee: 35000n, fee_data_status: 'PARTIAL',
        eta_min_days: 2, eta_max_days: 3, is_available: true, quoted_at: now } });
      const shipment = await tx.shipments.create({ data: { ...address, user_id: BigInt(user.id), rate_id: rate.rate_id,
        carrier_id: service.carrier_id, booking_key: key, vietgo_tracking_code: `VG-DEMO-${key}`, carrier_tracking_code: `DEMO-${key}`,
        booking_status: 'SUCCESS', shipment_status: 'WAITING_PICKUP', payer: 'SHOP', parcel_snapshot: parcel,
        cod_amount: 280000n, cod_data_status: 'PENDING', cod_source: 'DEMO', confirmed_shipping_fee: 30000n, confirmed_total_fee: 35000n,
        tracking_sync_status: 'MANUAL', status_updated_at: now, updated_at: now,
        booking_attempts_shipment_id: { create: { attempt_no: 1, attempt_status: 'SUCCESS', attempted_at: now, completed_at: now } },
        tracking_events_shipment_id: { create: { event_fingerprint: randomUUID(), carrier_status: 'MANUAL', normalized_status: 'WAITING_PICKUP',
          event_time: now, description: 'Khởi tạo vận đơn mẫu' } },
      } });
      return { id: shipment.shipment_id.toString(), code: shipment.vietgo_tracking_code };
    });
  }

  async list(user: AuthenticatedUser, page: number, pageSize: number) {
    this.checkEnabled();
    const where = { user_id: BigInt(user.id), booking_status: 'SUCCESS' };
    const [total, rows] = await this.db.$transaction([
      this.db.shipments.count({ where }),
      this.db.shipments.findMany({ where, select: { shipment_id: true, vietgo_tracking_code: true, shipment_status: true, ...manualCodFields },
        orderBy: { shipment_id: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
    ], { isolationLevel: 'RepeatableRead' });
    return { items: rows.map(row => ({
      id: row.shipment_id.toString(), code: row.vietgo_tracking_code, status: row.shipment_status,
      transitions: nextStatuses(row.shipment_status),
      demoCodStatus: canEditDemoCod(row)
        ? row.cod_data_status === 'AVAILABLE' ? row.cod_status : row.cod_data_status
        : null,
    })), total, page, pageSize };
  }

  async updateDemoCod(user: AuthenticatedUser, id: bigint, status: unknown) {
    this.checkEnabled();
    if (status !== 'PENDING' && status !== 'COLLECTED' && status !== 'NOT_COLLECTED') {
      throw new ApiException(400, 'VALIDATION_ERROR', 'Trạng thái COD mô phỏng không hợp lệ');
    }

    return this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT shipment_id FROM shipments WHERE shipment_id = ${id} FOR UPDATE`;
      const row = await tx.shipments.findUnique({ where: { shipment_id: id }, select: manualCodFields });
      if (!row) throw new ApiException(404, 'NOT_FOUND', 'Không tìm thấy vận đơn');
      assertOwnedByUser(user, row.user_id);
      if (!canEditDemoCod(row)) {
        throw new ApiException(403, 'FORBIDDEN', 'Chỉ cập nhật COD cho vận đơn mô phỏng có yêu cầu thu hộ');
      }

      const pending = status === 'PENDING';
      await tx.shipments.update({
        where: { shipment_id: id },
        data: {
          cod_data_status: pending ? 'PENDING' : 'AVAILABLE',
          cod_status: pending ? null : status,
          cod_carrier_status: pending ? null : 'DEMO_' + status,
          cod_updated_at: pending ? null : new Date(),
        },
      });
      return { shipmentId: id.toString(), demoCodStatus: status };
    });
  }

  async update(user: AuthenticatedUser, id: bigint, status: unknown, details?: unknown) {
    this.checkEnabled();
    if (typeof status !== 'string' || !trackingStatuses.includes(status)) {
      throw new ApiException(400, 'VALIDATION_ERROR', 'Trạng thái không hợp lệ');
    }
    const eventDetails = trackingDetails(status, details);
    return this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT shipment_id FROM shipments WHERE shipment_id = ${id} FOR UPDATE`;
      const row = await tx.shipments.findUnique({ where: { shipment_id: id } });
      if (!row) throw new ApiException(404, 'NOT_FOUND', 'Không tìm thấy vận đơn');
      assertOwnedByUser(user, row.user_id);
      if (row.booking_status !== 'SUCCESS') {
        throw new ApiException(403, 'FORBIDDEN', 'Chỉ cập nhật vận đơn đã tạo thành công');
      }
      if (!canUpdateStatus(row.shipment_status, status)) {
        throw new ApiException(409, 'CONFLICT', 'Không thể chuyển sang trạng thái này');
      }
      if (row.shipment_status !== status) {
        const now = new Date();
        await tx.trackingEvents.create({ data: { shipment_id: id, event_fingerprint: randomUUID(),
          carrier_status: 'MANUAL', normalized_status: status, event_time: now,
          ...(Object.keys(eventDetails).length ? { details: eventDetails } : {}) } });
        await tx.shipments.update({ where: { shipment_id: id }, data: {
          shipment_status: status, status_updated_at: now, updated_at: now, tracking_sync_status: 'MANUAL', tracking_last_error: null,
        } });
      }
      return { shipmentId: id.toString(), shipmentStatus: status };
    });
  }
}
