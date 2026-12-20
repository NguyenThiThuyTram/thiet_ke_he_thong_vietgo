import { Inject, Injectable } from '@nestjs/common';
import type { Shipments } from '../../../generated/prisma/client.js';
import { ApiException } from '../../common/filters/api-exception.filter.js';
import type { AuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { assertOwnedByUser } from '../../common/utils/ownership.js';
import { EnvService } from '../../config/env.service.js';
import { PrismaService } from '../../database/prisma.service.js';
import { CarrierHttpClient } from '../../integrations/carriers/carrier-http.client.js';

const sandbox = 'https://dev-online-gateway.ghn.vn';
type Evidence = { dataStatus: 'AVAILABLE'; status: 'COLLECTED' | 'NOT_COLLECTED'; carrierStatus: string }
  | { dataStatus: 'PENDING' | 'ERROR' };

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

/** GHN Order Info: use only explicit collection evidence, never order.status.
 * https://developer.ghn.vn/en/docs/order/info
 */
export function parseGhnCod(payload: unknown, orderCode: string, shopId: number, requested: bigint): Evidence {
  const body = record(payload);
  const data = record(body?.data);
  if (body?.code !== 200 || !data || data.order_code !== orderCode || data.shop_id !== shopId) return { dataStatus: 'ERROR' };
  // VietGo stores the booking snapshot. A changed/missing amount must be reconciled, not silently overwritten.
  const amount = data.cod_amount;
  if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < 0 || BigInt(amount) !== requested) return { dataStatus: 'ERROR' };
  if (data.is_cod_collected == null) return { dataStatus: 'PENDING' };
  if (typeof data.is_cod_collected !== 'boolean') return { dataStatus: 'ERROR' };
  return { dataStatus: 'AVAILABLE', status: data.is_cod_collected ? 'COLLECTED' : 'NOT_COLLECTED',
    carrierStatus: 'is_cod_collected=' + String(data.is_cod_collected) };
}

export function codSnapshot(row: Shipments, dataStatus = row.cod_data_status) {
  if (row.cod_amount === 0n) {
    return { shipmentId: row.shipment_id.toString(), amount: '0', dataStatus: 'NOT_APPLICABLE',
      status: null, carrierStatus: null, source: row.cod_source, updatedAt: row.cod_updated_at };
  }
  // Positive COD never implies collected; a legacy default is treated as pending.
  if (dataStatus === 'NOT_APPLICABLE') dataStatus = 'PENDING';
  return { shipmentId: row.shipment_id.toString(), amount: row.cod_amount.toString(), dataStatus,
    status: row.cod_status, carrierStatus: row.cod_carrier_status, source: row.cod_source, updatedAt: row.cod_updated_at };
}

@Injectable()
export class CodService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(EnvService) private readonly env: EnvService,
    @Inject(CarrierHttpClient) private readonly http: CarrierHttpClient,
  ) {}

  async get(user: AuthenticatedUser, id: bigint) {
    const row = await this.db.shipments.findUnique({ where: { shipment_id: id },
      include: { relation_rate_id_carrier_id: { include: { relation_quote_attempt_id_carrier_id: {
        include: { relation_carrier_id: true },
      } } } },
    });
    if (!row) throw new ApiException(404, 'NOT_FOUND', 'Không tìm thấy vận đơn');
    assertOwnedByUser(user, row.user_id);
    const attempt = row.relation_rate_id_carrier_id.relation_quote_attempt_id_carrier_id;
    // Seeded examples are never sent to a carrier. Booking must be confirmed.
    if (row.cod_amount === 0n || attempt.is_mock || row.cod_source === 'DEMO') return codSnapshot(row);
    if (row.booking_status !== 'SUCCESS' || !row.carrier_tracking_code) return codSnapshot(row, 'PENDING');
    if (attempt.relation_carrier_id.carrier_code !== 'GHN') return codSnapshot(row, 'UNSUPPORTED');

    const shopId = Number(this.env.ghnShopId);
    if (this.env.ghnBaseUrl.replace(/\/$/, '') !== sandbox || !this.env.ghnToken.trim()
      || !/^\d+$/.test(this.env.ghnShopId) || !Number.isSafeInteger(shopId) || shopId < 1) return codSnapshot(row, 'ERROR');

    const checkedAt = new Date();
    let evidence: Evidence;
    try {
      const query = new URLSearchParams({ order_code: row.carrier_tracking_code });
      const payload = await this.http.requestJson<unknown>(sandbox + '/shiip/public-api/v2/shipping-order/detail?' + query, {
        method: 'GET', headers: { Token: this.env.ghnToken, ShopId: String(shopId) },
      });
      evidence = parseGhnCod(payload, row.carrier_tracking_code, shopId, row.cod_amount);
    } catch {
      return codSnapshot(row, 'ERROR');
    }
    // On errors or absent evidence retain the last trusted fields and date.
    // GET refreshes only local COD cache, and never mutates the carrier order or shipment status.
    if (evidence.dataStatus !== 'AVAILABLE') return codSnapshot(row, evidence.dataStatus);
    await this.db.shipments.updateMany({
      where: { shipment_id: id, user_id: row.user_id, carrier_tracking_code: row.carrier_tracking_code,
        cod_amount: row.cod_amount, booking_status: 'SUCCESS',
        OR: [{ cod_updated_at: null }, { cod_updated_at: { lte: checkedAt } }] },
      data: { cod_data_status: 'AVAILABLE', cod_status: evidence.status, cod_carrier_status: evidence.carrierStatus,
        cod_source: 'GHN_SANDBOX', cod_updated_at: checkedAt },
    });
    const latest = await this.db.shipments.findUniqueOrThrow({ where: { shipment_id: id } });
    assertOwnedByUser(user, latest.user_id);
    return codSnapshot(latest);
  }
}
