import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '../../../../generated/prisma/client.js';
import { PrismaService } from '../../../database/prisma.service.js';

// A bounded union lets PostgreSQL paginate and count the same issue sources across operations.
// Raw error messages can contain carrier payloads. Only select known safe codes and fixed messages.
const issuesSql = Prisma.sql`
  SELECT q.quote_attempt_id AS sort_id, c.carrier_code AS carrier, 'QUOTE' AS operation,
    CASE WHEN q.request_status = 'TIMEOUT' OR q.error_code = 'CARRIER_TIMEOUT' THEN 'CARRIER_TIMEOUT'
      WHEN q.request_status = 'INVALID_RESPONSE' THEN 'INVALID_RESPONSE' ELSE 'CARRIER_ERROR' END AS code,
    'Tra cứu báo giá hãng thất bại' AS message,
    COALESCE(q.completed_at, q.requested_at) AS occurred_at, q.rate_request_id AS reference_id, true AS is_error
  FROM quote_attempts q JOIN carriers c ON c.carrier_id = q.carrier_id
  WHERE NOT q.is_mock AND q.request_status IN ('FAILED', 'TIMEOUT', 'INVALID_RESPONSE')
  UNION ALL
  SELECT b.attempt_id, c.carrier_code, 'BOOKING',
    CASE WHEN b.error_code = 'CARRIER_TIMEOUT' THEN 'CARRIER_TIMEOUT'
      WHEN b.attempt_status = 'UNKNOWN' THEN 'BOOKING_UNKNOWN' ELSE 'CARRIER_ERROR' END,
    CASE WHEN b.attempt_status = 'UNKNOWN' THEN 'Kết quả booking chưa xác định' ELSE 'Tạo vận đơn hãng thất bại' END,
    COALESCE(b.completed_at, b.attempted_at), b.shipment_id,
    (b.attempt_status = 'FAILED' OR NULLIF(btrim(b.error_code), '') IS NOT NULL)
  FROM booking_attempts b JOIN shipments s ON s.shipment_id = b.shipment_id
    JOIN carriers c ON c.carrier_id = s.carrier_id
  WHERE b.attempt_status IN ('FAILED', 'UNKNOWN')
  UNION ALL
  SELECT s.shipment_id, c.carrier_code, 'TRACKING', 'TRACKING_ERROR', 'Đồng bộ theo dõi vận đơn thất bại',
    s.tracking_last_checked_at, s.shipment_id, true
  FROM shipments s JOIN carriers c ON c.carrier_id = s.carrier_id
  WHERE s.tracking_sync_status = 'ERROR' AND s.tracking_last_checked_at IS NOT NULL
  UNION ALL
  SELECT h.history_id, c.carrier_code, 'COMPLAINT',
    CASE WHEN h.event_type = 'TIMEOUT' OR h.event_metadata->>'error_code' = 'CARRIER_TIMEOUT'
      THEN 'CARRIER_TIMEOUT' ELSE 'CARRIER_ERROR' END,
    'Chuyển tiếp khiếu nại gặp lỗi', h.occurred_at, t.complaint_id, true
  FROM complaint_history h JOIN complaint_tickets t ON t.complaint_id = h.complaint_id
    JOIN shipments s ON s.shipment_id = t.shipment_id JOIN carriers c ON c.carrier_id = s.carrier_id
  WHERE h.event_type = 'TIMEOUT' OR NULLIF(btrim(h.event_metadata->>'error_code'), '') IS NOT NULL
`;

interface IssueRow {
  carrier: string;
  operation: 'QUOTE' | 'BOOKING' | 'TRACKING' | 'COMPLAINT';
  code: string;
  message: string;
  occurred_at: Date;
  reference_id: bigint | null;
}

interface Page {
  page?: number;
  pageSize?: number;
}

@Injectable()
export class AdminMonitoringRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async shipments({ page = 1, pageSize = 20 }: Page) {
    const where: Prisma.ShipmentsWhereInput = {
      OR: [{ tracking_sync_status: null }, { tracking_sync_status: { not: 'DEMO' } },
        { relation_rate_id_carrier_id: { relation_quote_attempt_id_carrier_id: { is_mock: false } } }],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.shipments.findMany({
        where,
        select: {
          shipment_id: true, vietgo_tracking_code: true, carrier_tracking_code: true, rate_id: true, booking_key: true,
          booking_status: true, shipment_status: true, confirmed_shipping_fee: true, confirmed_total_fee: true,
          cod_amount: true, status_updated_at: true, created_at: true,
          relation_rate_id_carrier_id: { select: { relation_quote_attempt_id_carrier_id: {
            select: { relation_carrier_id: { select: { carrier_code: true } } },
          } } },
        },
        orderBy: [{ created_at: 'desc' }, { shipment_id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize,
      }),
      this.prisma.shipments.count({ where }),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    const items = rows.map((row) => ({
      id: row.shipment_id.toString(), vietgoTrackingCode: row.vietgo_tracking_code, carrierTrackingCode: row.carrier_tracking_code,
      carrier: row.relation_rate_id_carrier_id.relation_quote_attempt_id_carrier_id.relation_carrier_id.carrier_code,
      rateId: row.rate_id.toString(), bookingKey: row.booking_key, bookingStatus: row.booking_status, shipmentStatus: row.shipment_status,
      confirmedShippingFee: row.confirmed_shipping_fee?.toString() ?? null, confirmedTotalFee: row.confirmed_total_fee?.toString() ?? null,
      codAmount: row.cod_amount.toString(), statusUpdatedAt: row.status_updated_at?.toISOString() ?? null, createdAt: row.created_at.toISOString(),
    }));
    return { items, page, pageSize, total };
  }

  async issues({ page = 1, pageSize = 20 }: Page) {
    const [rows, [row]] = await this.prisma.$transaction([
      this.prisma.$queryRaw<IssueRow[]>`
        SELECT carrier, operation, code, message, occurred_at, reference_id FROM (${issuesSql}) issues
        ORDER BY occurred_at DESC, operation ASC, sort_id DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
      this.prisma.$queryRaw<{ count: bigint }[]>`SELECT COUNT(*) AS count FROM (${issuesSql}) issues`,
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    const items = rows.map((issue) => ({
      carrier: issue.carrier, operation: issue.operation, code: issue.code, message: issue.message,
      occurredAt: issue.occurred_at.toISOString(), referenceId: issue.reference_id?.toString() ?? null,
    }));
    return { items, page, pageSize, total: Number(row.count) };
  }

  async dashboard() {
    const [row] = await this.prisma.$queryRaw<{ shipments: bigint; pending: bigint; unknown: bigint; errors: bigint }[]>`
      SELECT COUNT(*) AS shipments, COUNT(*) FILTER (WHERE booking_status = 'PENDING') AS pending,
        COUNT(*) FILTER (WHERE booking_status = 'UNKNOWN') AS unknown,
        (SELECT COUNT(*) FROM (${issuesSql}) issues WHERE is_error) AS errors
      FROM shipments WHERE tracking_sync_status IS DISTINCT FROM 'DEMO'`;
    return {
      shipmentCount: Number(row.shipments), pendingBookingCount: Number(row.pending),
      unknownBookingCount: Number(row.unknown), integrationErrorCount: Number(row.errors),
    };
  }
}
