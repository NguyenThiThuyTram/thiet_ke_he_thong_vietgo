import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '../../../../generated/prisma/client.js';
import { PrismaService } from '../../../database/prisma.service.js';

import { ApiException } from '../../../common/filters/api-exception.filter.js';
import { readBookingAudit } from '../../shipments/domain/booking-audit.js';
import type { ShipmentQuery, IssueQuery } from '../monitoring.dto.js';

// A bounded union lets PostgreSQL paginate and count the same issue sources across operations.
// Raw error messages can contain carrier payloads. Only select known safe codes and fixed messages.
const issuesSql = Prisma.sql`
  SELECT q.quote_attempt_id AS sort_id, c.carrier_code AS carrier, 'QUOTE' AS operation,
    CASE WHEN q.request_status = 'TIMEOUT' OR q.error_code = 'CARRIER_TIMEOUT' THEN 'CARRIER_TIMEOUT'
      WHEN q.request_status = 'INVALID_RESPONSE' THEN 'INVALID_RESPONSE' ELSE 'CARRIER_ERROR' END AS code,
    'Tra cứu báo giá hãng thất bại' AS message,
    COALESCE(q.completed_at, q.requested_at) AS occurred_at, q.rate_request_id AS reference_id, true AS is_error, q.error_code AS raw_code, false AS mock_quote
  FROM quote_attempts q JOIN carriers c ON c.carrier_id = q.carrier_id
  WHERE NOT q.is_mock AND q.request_status IN ('FAILED', 'TIMEOUT', 'INVALID_RESPONSE')
  UNION ALL
  SELECT b.attempt_id, c.carrier_code, 'BOOKING',
    CASE WHEN b.error_code = 'CARRIER_TIMEOUT' THEN 'CARRIER_TIMEOUT'
      WHEN b.attempt_status = 'UNKNOWN' THEN 'BOOKING_UNKNOWN' ELSE 'CARRIER_ERROR' END,
    CASE WHEN b.attempt_status = 'UNKNOWN' THEN 'Kết quả booking chưa xác định' ELSE 'Tạo vận đơn hãng thất bại' END,
    COALESCE(b.completed_at, b.attempted_at), b.shipment_id,
    (b.attempt_status = 'FAILED' OR NULLIF(btrim(b.error_code), '') IS NOT NULL), b.error_code, q.is_mock
  FROM booking_attempts b JOIN shipments s ON s.shipment_id = b.shipment_id
    JOIN carriers c ON c.carrier_id = s.carrier_id
    JOIN rates r ON r.rate_id = s.rate_id JOIN quote_attempts q ON q.quote_attempt_id = r.quote_attempt_id
  WHERE b.attempt_status IN ('FAILED', 'UNKNOWN')
  UNION ALL
  SELECT s.shipment_id, c.carrier_code, 'TRACKING', 'TRACKING_ERROR', 'Đồng bộ theo dõi vận đơn thất bại',
    s.tracking_last_checked_at, s.shipment_id, true, NULL, false
  FROM shipments s JOIN carriers c ON c.carrier_id = s.carrier_id
  WHERE s.tracking_sync_status = 'ERROR' AND s.tracking_last_checked_at IS NOT NULL
  UNION ALL
  SELECT h.history_id, c.carrier_code, 'COMPLAINT',
    CASE WHEN h.event_type = 'TIMEOUT' OR h.event_metadata->>'error_code' = 'CARRIER_TIMEOUT'
      THEN 'CARRIER_TIMEOUT' ELSE 'CARRIER_ERROR' END,
    'Chuyển tiếp khiếu nại gặp lỗi', h.occurred_at, t.complaint_id, true, h.event_metadata->>'error_code', false
  FROM complaint_history h JOIN complaint_tickets t ON t.complaint_id = h.complaint_id
    JOIN shipments s ON s.shipment_id = t.shipment_id JOIN carriers c ON c.carrier_id = s.carrier_id
  WHERE h.event_type = 'TIMEOUT' OR NULLIF(btrim(h.event_metadata->>'error_code'), '') IS NOT NULL
`;

interface IssueRow {
  raw_code: string | null;
  mock_quote: boolean;
  carrier: string;
  operation: 'QUOTE' | 'BOOKING' | 'TRACKING' | 'COMPLAINT';
  code: string;
  message: string;
  occurred_at: Date;
  reference_id: bigint | null;
}

// Only codes defined by VietGo may leave the server. Never echo arbitrary upstream text.
const knownCodes = new Set([
  'USER_ERR_COMMON', 'PHONE_INVALID', 'CLIENT_NOT_OWNER_OF_SHOP', 'ROUTE_NOT_FOUND_SERVICE', 'SERVICE_NOT_FOUND_CONFIG_FEE',
  'CARRIER_ERROR', 'CARRIER_TIMEOUT', 'CARRIER_NETWORK_ERROR', 'CARRIER_REJECTED', 'CARRIER_UNAVAILABLE',
  'CARRIER_CONFIG_ERROR', 'CARRIER_MAPPING_MISSING', 'CARRIER_UNSUPPORTED_PARCEL', 'CARRIER_LOOKUP_ACCESS_DENIED',
  'INVALID_RESPONSE', 'INVALID_ADDRESS', 'BOOKING_UNKNOWN', 'BOOKING_INTERRUPTED', 'BOOKING_INVALID_INPUT',
  'BOOKING_INVALID_RESPONSE', 'BOOKING_MAPPING_ERROR', 'BOOKING_PERSISTENCE_UNCERTAIN', 'BOOKING_UNAVAILABLE',
  'BOOKING_UNCONFIRMED_RESPONSE', 'BOOKING_LOOKUP_NOT_FOUND', 'BOOKING_LOOKUP_REFERENCE_MISMATCH', 'BOOKING_LOOKUP_UNCONFIRMED',
]);

@Injectable()
export class AdminMonitoringRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async context(shipment_id: bigint) {
    const row = await this.prisma.shipments.findUnique({ where: { shipment_id }, select: {
      relation_user_id: { select: { full_name: true } },
      booking_attempts_shipment_id: { orderBy: { attempt_no: 'asc' }, select: { attempt_no: true, error_message: true } },
    } });
    if (!row) throw new ApiException(404, 'NOT_FOUND', 'Không tìm thấy vận đơn');
    return {
      ownerName: row.relation_user_id.full_name,
      verifications: row.booking_attempts_shipment_id.flatMap(attempt =>
        readBookingAudit(attempt.error_message).verifications.map(entry => ({
          adminUserId: entry.adminUserId, attemptNo: attempt.attempt_no, method: entry.method, result: entry.result, verifiedAt: entry.verifiedAt,
          reference: entry.carrierReference,
          note: entry.method === 'MANUAL_EVIDENCE' ? entry.evidence : null,
        }))),
    };
  }

  async shipments({ page = 1, pageSize = 20, q, carrier, bookingStatus, shipmentStatus }: ShipmentQuery) {
    const match = { contains: q?.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const };
    const where: Prisma.ShipmentsWhereInput = {
      booking_status: bookingStatus, shipment_status: shipmentStatus,
      AND: [{ OR: [{ tracking_sync_status: null }, { tracking_sync_status: { not: 'DEMO' } },
        { relation_rate_id_carrier_id: { relation_quote_attempt_id_carrier_id: { is_mock: false } } }] }],
      ...(q && { OR: [{ vietgo_tracking_code: match }, { carrier_tracking_code: match }] }),
      ...(carrier && { relation_rate_id_carrier_id: { relation_quote_attempt_id_carrier_id: {
        relation_carrier_id: { carrier_code: carrier },
      } } }),
    };
    const counts = this.prisma.shipments.groupBy({
      by: ['booking_status'], where: { ...where, booking_status: undefined }, _count: true,
    });
    const [rows, total, groups] = await this.prisma.$transaction([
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
      counts,
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    const items = rows.map((row) => ({
      id: row.shipment_id.toString(), vietgoTrackingCode: row.vietgo_tracking_code, carrierTrackingCode: row.carrier_tracking_code,
      carrier: row.relation_rate_id_carrier_id.relation_quote_attempt_id_carrier_id.relation_carrier_id.carrier_code,
      rateId: row.rate_id.toString(), bookingKey: row.booking_key, bookingStatus: row.booking_status, shipmentStatus: row.shipment_status,
      confirmedShippingFee: row.confirmed_shipping_fee?.toString() ?? null, confirmedTotalFee: row.confirmed_total_fee?.toString() ?? null,
      codAmount: row.cod_amount.toString(), statusUpdatedAt: row.status_updated_at?.toISOString() ?? null, createdAt: row.created_at.toISOString(),
    }));
    const bookingCounts = { PENDING: 0, SUCCESS: 0, FAILED: 0, UNKNOWN: 0 };
    for (const group of groups) {
      if (Object.hasOwn(bookingCounts, group.booking_status)) bookingCounts[group.booking_status as keyof typeof bookingCounts] = group._count;
    }
    return { items, page, pageSize, total, bookingCounts };
  }

  async issues({ page = 1, pageSize = 20, q, carrier, operation, type, sort, from, to }: IssueQuery) {
    const filters: Prisma.Sql[] = [];
    if (q) filters.push(Prisma.sql`(strpos(lower(code), lower(${q})) > 0 OR strpos(reference_id::text, ${q}) > 0
      OR strpos(lower(message), lower(${q})) > 0 OR (raw_code IN (${Prisma.join([...knownCodes])}) AND strpos(lower(raw_code), lower(${q})) > 0))`);
    if (carrier) filters.push(Prisma.sql`carrier = ${carrier}`);
    if (operation) filters.push(Prisma.sql`operation = ${operation}`);
    if (type === 'ERROR') filters.push(Prisma.sql`is_error`);
    if (type === 'TIMEOUT') filters.push(Prisma.sql`code = 'CARRIER_TIMEOUT'`);
    if (type === 'UNKNOWN') filters.push(Prisma.sql`code = 'BOOKING_UNKNOWN'`);
    if (from) filters.push(Prisma.sql`occurred_at >= ${new Date(from + 'T00:00:00+07:00')}`);
    if (to) filters.push(Prisma.sql`occurred_at < ${new Date(Date.parse(to + 'T00:00:00+07:00') + 86400000)}`);
    const where = filters.length ? Prisma.sql`WHERE ${Prisma.join(filters, ' AND ')}` : Prisma.empty;
    const order = sort === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    const [rows, [row]] = await this.prisma.$transaction([
      this.prisma.$queryRaw<IssueRow[]>`
        SELECT raw_code, mock_quote, carrier, operation, code, message, occurred_at, reference_id FROM (${issuesSql}) issues ${where}
        ORDER BY occurred_at ${order}, operation ASC, sort_id DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
      this.prisma.$queryRaw<{ count: bigint; errors: bigint; timeouts: bigint }[]>
        `SELECT COUNT(*) AS count, COUNT(*) FILTER (WHERE is_error) AS errors,
          COUNT(*) FILTER (WHERE code = 'CARRIER_TIMEOUT') AS timeouts FROM (${issuesSql}) issues ${where}`,
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    const items = rows.map((issue) => ({
      originalCode: issue.raw_code && knownCodes.has(issue.raw_code) ? issue.raw_code : null, mockQuote: issue.mock_quote,
      carrier: issue.carrier, operation: issue.operation, code: issue.code, message: issue.message,
      occurredAt: issue.occurred_at.toISOString(), referenceId: issue.reference_id?.toString() ?? null,
    }));
    return { items, page, pageSize, total: Number(row.count), errorCount: Number(row.errors), timeoutCount: Number(row.timeouts) };
  }

  async dashboard() {
    const [row] = await this.prisma.$queryRaw<{ shipments: bigint; pending: bigint; unknown: bigint; errors: bigint; open: bigint; review: bigint; waiting: bigint; simulated: bigint }[]>`
      SELECT COUNT(*) AS shipments, COUNT(*) FILTER (WHERE booking_status = 'PENDING') AS pending,
        COUNT(*) FILTER (WHERE booking_status = 'UNKNOWN') AS unknown,
        (SELECT COUNT(*) FROM complaint_tickets WHERE status = 'OPEN') AS open,
        (SELECT COUNT(*) FROM complaint_tickets WHERE status = 'IN_REVIEW') AS review,
        (SELECT COUNT(*) FROM complaint_tickets WHERE status = 'WAITING_CARRIER') AS waiting,
        (SELECT COUNT(*) FROM shipments s JOIN rates r ON s.rate_id = r.rate_id
          JOIN quote_attempts q ON q.quote_attempt_id = r.quote_attempt_id
          WHERE q.is_mock AND s.tracking_sync_status IS DISTINCT FROM 'DEMO') AS simulated,
        (SELECT COUNT(*) FROM (${issuesSql}) issues WHERE is_error) AS errors
      FROM shipments WHERE tracking_sync_status IS DISTINCT FROM 'DEMO'`;
    return {
      openComplaintCount: Number(row.open), reviewComplaintCount: Number(row.review),
      waitingCarrierCount: Number(row.waiting), mockQuoteShipmentCount: Number(row.simulated),
      shipmentCount: Number(row.shipments), pendingBookingCount: Number(row.pending),
      unknownBookingCount: Number(row.unknown), integrationErrorCount: Number(row.errors),
    };
  }
}
