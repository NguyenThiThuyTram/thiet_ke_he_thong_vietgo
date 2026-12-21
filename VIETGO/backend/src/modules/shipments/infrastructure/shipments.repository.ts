import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma } from '../../../../generated/prisma/client.js';
import { ApiException } from '../../../common/filters/api-exception.filter.js';
import type { AuthenticatedUser } from '../../../common/guards/jwt-auth.guard.js';
import { assertOwnedByUser } from '../../../common/utils/ownership.js';
import { PrismaService } from '../../../database/prisma.service.js';
import type { BookingDispatch, CarrierCode, NormalizedBookingRequest } from '../../../integrations/carriers/interfaces/carrier-adapter.js';
import { appendVerification, initialBookingAudit, readBookingAudit, recordBookingError, type VerificationEntry } from '../domain/booking-audit.js';
import { unresolved, type BookingOutcome } from '../domain/booking-result.js';
import { invalid, type ShipmentListDto } from '../presentation/shipment.dto.js';
import { addressFields, carrierSnapshot, detailInclude, draftMatchesQuote, quoteOf, quoteParcel, rateDeadline, rateInclude, shipmentSummary, summaryInclude, type ShipmentRow } from './shipment-data.js';

const recoveryAgeMs = 30_000;
type Tx = Prisma.TransactionClient;

interface BookingCommand {
  rateId: bigint;
  bookingKey: string;
  occurrenceId?: bigint;
}

type PreparedBooking = { kind: 'replay'; row: ShipmentRow } | {
  kind: 'new'; row: ShipmentRow; dispatch: BookingDispatch;
};

export class BookingOutcomeConflict extends Error {}

export const shipmentNotFound = () => new ApiException(404, 'NOT_FOUND', 'Không tìm thấy vận đơn');
const rateNotBookable = () => new ApiException(422, 'RATE_NOT_BOOKABLE', 'Báo giá không đủ điều kiện tạo vận đơn');
const occurrenceConflict = () => new ApiException(409, 'CONFLICT', 'Kỳ gửi đã có yêu cầu tạo vận đơn');
const keyConflict = () => new ApiException(409, 'BOOKING_KEY_CONFLICT', 'Khóa xác nhận đã được dùng với yêu cầu khác');
export const verificationNotAllowed = () => new ApiException(409, 'BOOKING_VERIFICATION_NOT_ALLOWED', 'Chỉ xác minh booking đang ở trạng thái UNKNOWN');

async function findShipment(tx: Tx, id: bigint) {
  const row = await tx.shipments.findUnique({ where: { shipment_id: id }, include: detailInclude });
  if (!row) throw shipmentNotFound();
  return row;
}

async function lockShipment(tx: Tx, id: bigint) {
  await tx.$queryRaw`SELECT shipment_id FROM shipments WHERE shipment_id = ${id} FOR UPDATE`;
  return findShipment(tx, id);
}

async function lockOccurrence(tx: Tx, id: bigint) {
  await tx.$queryRaw`SELECT occurrence_id FROM repeat_occurrences WHERE occurrence_id = ${id} FOR UPDATE`;
  return tx.repeatOccurrences.findUnique({ where: { occurrence_id: id }, include: { relation_repeat_plan_id: true } });
}

async function occurrencesByQuote(tx: Tx, quoteId: bigint) {
  return tx.repeatOccurrences.findMany({ where: { rate_request_id: quoteId }, select: { occurrence_id: true }, take: 2 });
}

async function bookingOccurrence(tx: Tx, row: ShipmentRow): Promise<bigint | undefined> {
  const audit = readBookingAudit(row.booking_attempts_shipment_id.at(-1)?.error_message ?? null);
  if (audit.occurrenceId !== undefined) return audit.occurrenceId === null ? undefined : BigInt(audit.occurrenceId);
  if (row.repeat_occurrences_shipment_id) return row.repeat_occurrences_shipment_id.occurrence_id;
  const occurrences = await occurrencesByQuote(tx, quoteOf(row.relation_rate_id_carrier_id).rate_request_id);
  if (occurrences.length > 1) throw new BookingOutcomeConflict('Không xác định được kỳ gửi của booking cũ');
  return occurrences[0]?.occurrence_id;
}

async function linkOccurrence(tx: Tx, row: ShipmentRow, time: Date) {
  const id = await bookingOccurrence(tx, row);
  if (id === undefined) return;
  const occurrence = await lockOccurrence(tx, id);
  const quoteId = quoteOf(row.relation_rate_id_carrier_id).rate_request_id;
  if (!occurrence || occurrence.relation_repeat_plan_id.user_id !== row.user_id || occurrence.rate_request_id !== quoteId
    || occurrence.occurrence_status !== 'DRAFT_READY' || occurrence.shipment_id !== null) {
    throw new BookingOutcomeConflict('Kỳ gửi không còn khớp với booking đã lưu');
  }
  await tx.repeatOccurrences.update({ where: { occurrence_id: id }, data: {
    shipment_id: row.shipment_id, occurrence_status: 'SHIPMENT_CREATED', updated_at: time,
  } });
}

function matchingAttempt(row: ShipmentRow) {
  return row.booking_attempts_shipment_id.find((attempt) => attempt.attempt_status === row.booking_status);
}

async function writeOutcome(tx: Tx, row: ShipmentRow, attempt: NonNullable<ReturnType<typeof matchingAttempt>>, outcome: BookingOutcome, time: Date, audit?: string) {
  if (outcome.status === 'SUCCESS') await linkOccurrence(tx, row, time);
  await tx.shipments.update({ where: { shipment_id: row.shipment_id }, data: {
    booking_status: outcome.status, updated_at: time,
    ...(outcome.status === 'SUCCESS' && {
      carrier_tracking_code: outcome.code, confirmed_shipping_fee: outcome.shippingFee ?? row.confirmed_shipping_fee,
      confirmed_total_fee: outcome.totalFee ?? row.confirmed_total_fee,
      confirmed_eta_expected_at: outcome.confirmedEtaExpectedAt,
      shipment_status: 'WAITING_PICKUP', status_updated_at: time,
    }),
  } });
  await tx.bookingAttempts.update({ where: { attempt_id: attempt.attempt_id }, data: {
    attempt_status: outcome.status, carrier_reference: outcome.reference ?? attempt.carrier_reference,
    error_code: audit === undefined ? outcome.errorCode ?? attempt.error_code : attempt.error_code,
    error_message: audit ?? (outcome.errorMessage ? recordBookingError(attempt.error_message, outcome.errorMessage, outcome.apiDiagnostic) : attempt.error_message),
    completed_at: outcome.status === 'PENDING' ? null : attempt.completed_at ?? time,
  } });
  return findShipment(tx, row.shipment_id);
}

@Injectable()
export class ShipmentsRepository {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  get(id: bigint) {
    return findShipment(this.db, id);
  }

  async list(ownerId: bigint, input: ShipmentListDto) {
    const page = input.page ?? 1;
    const pageSize = input.pageSize ?? 20;
    if (input.createdFrom && input.createdTo && input.createdFrom > input.createdTo) throw invalid('createdTo', 'Ngày kết thúc phải từ ngày bắt đầu');
    const createdAt = input.createdFrom || input.createdTo ? {
      ...(input.createdFrom && { gte: new Date(`${input.createdFrom}T00:00:00+07:00`) }),
      ...(input.createdTo && { lt: new Date(Date.parse(`${input.createdTo}T00:00:00+07:00`) + 86_400_000) }),
    } : undefined;
    const where: Prisma.ShipmentsWhereInput = {
      user_id: ownerId, shipment_status: input.shipmentStatus, created_at: createdAt,
      OR: [{ tracking_sync_status: null }, { tracking_sync_status: { not: 'DEMO' } },
        { relation_rate_id_carrier_id: { relation_quote_attempt_id_carrier_id: { is_mock: false } } }],
    };
    if (input.carrier) where.relation_rate_id_carrier_id = {
      relation_quote_attempt_id_carrier_id: { relation_carrier_id: { carrier_code: input.carrier } },
    };
    return this.db.$transaction(async (tx) => {
      const total = await tx.shipments.count({ where });
      const rows = page > Math.ceil(total / pageSize) ? [] : await tx.shipments.findMany({
        where, include: summaryInclude, orderBy: [{ created_at: 'desc' }, { shipment_id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize,
      });
      return { items: rows.map(shipmentSummary), page, pageSize, total };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  prepare(actor: AuthenticatedUser, command: BookingCommand,
    prepareCarrier: (carrier: CarrierCode, request: NormalizedBookingRequest, rateIsMock: boolean) => BookingDispatch,
    activate: () => void): Promise<PreparedBooking> {
    return this.db.$transaction(async (tx) => {
      const lockName = `vietgo:booking:${command.bookingKey}`;
      await tx.$queryRaw`SELECT 1 AS acquired FROM pg_advisory_xact_lock(hashtextextended(${lockName}::text, 0::bigint))`;
      const prior = await tx.shipments.findUnique({ where: { booking_key: command.bookingKey }, include: detailInclude });
      if (prior) {
        assertOwnedByUser(actor, prior.user_id);
        if (prior.rate_id !== command.rateId) throw keyConflict();
        let priorOccurrence: bigint | undefined;
        try {
          priorOccurrence = await bookingOccurrence(tx, prior);
        } catch (error) {
          if (error instanceof BookingOutcomeConflict) throw keyConflict();
          throw error;
        }
        if (priorOccurrence !== command.occurrenceId) throw keyConflict();
        return { kind: 'replay', row: prior };
      }

      const occurrence = command.occurrenceId === undefined ? null : await lockOccurrence(tx, command.occurrenceId);
      if (command.occurrenceId !== undefined && !occurrence) throw new ApiException(404, 'NOT_FOUND', 'Không tìm thấy kỳ gửi');
      if (occurrence) assertOwnedByUser(actor, occurrence.relation_repeat_plan_id.user_id);

      await tx.$queryRaw`SELECT rate_id FROM rates WHERE rate_id = ${command.rateId} FOR UPDATE`;
      const rate = await tx.rates.findUnique({ where: { rate_id: command.rateId }, include: rateInclude });
      if (!rate) throw new ApiException(404, 'NOT_FOUND', 'Không tìm thấy báo giá');
      const quote = quoteOf(rate);
      assertOwnedByUser(actor, quote.user_id);
      const attempt = rate.relation_quote_attempt_id_carrier_id;
      const carrier = attempt.relation_carrier_id.carrier_code;
      const parcel = quoteParcel(quote);
      if (!rate.is_available || !attempt.relation_carrier_id.is_active || !rate.relation_service_id_carrier_id.is_active
        || attempt.request_status !== 'SUCCESS' || (carrier !== 'GHN' && carrier !== 'GHTK')
        || !parcel || parcel.weightGrams < 1 || (quote.payer !== 'SHOP' && quote.payer !== 'RECEIVER')) throw rateNotBookable();

      const associatedOccurrences = await occurrencesByQuote(tx, quote.rate_request_id);
      if (occurrence) {
        if (occurrence.shipment_id !== null || occurrence.occurrence_status === 'SHIPMENT_CREATED') throw occurrenceConflict();
        if (occurrence.occurrence_status !== 'DRAFT_READY' || occurrence.rate_request_id !== quote.rate_request_id
          || associatedOccurrences.length !== 1 || !draftMatchesQuote(occurrence.draft_snapshot, quote, parcel)) throw rateNotBookable();
        const reserved = await tx.shipments.findFirst({ where: {
          booking_status: { in: ['PENDING', 'UNKNOWN', 'SUCCESS'] },
          relation_rate_id_carrier_id: { relation_quote_attempt_id_carrier_id: { rate_request_id: quote.rate_request_id } },
        }, select: { shipment_id: true } });
        if (reserved) throw occurrenceConflict();
      } else if (associatedOccurrences.length > 0) {
        throw rateNotBookable();
      }

      const now = new Date();
      if (rateDeadline(rate) <= now) throw new ApiException(422, 'QUOTE_EXPIRED', 'Báo giá đã hết hiệu lực');
      if (await tx.shipments.findUnique({ where: { rate_id: rate.rate_id }, select: { shipment_id: true } })) throw rateNotBookable();

      const dispatch = prepareCarrier(carrier, { bookingKey: command.bookingKey, rateId: rate.rate_id.toString(),
        serviceCode: rate.relation_service_id_carrier_id.service_code, snapshot: carrierSnapshot(quote, parcel, quote.payer),
        carrierReference: command.bookingKey }, attempt.is_mock);
      const row = await tx.shipments.create({ data: {
        ...addressFields(quote), booking_key: command.bookingKey, user_id: quote.user_id, rate_id: rate.rate_id, carrier_id: rate.carrier_id,
        vietgo_tracking_code: `VG-${randomUUID().replaceAll('-', '').toUpperCase()}`, booking_status: 'PENDING', created_at: now,
        payer: quote.payer, parcel_snapshot: parcel, cod_amount: quote.cod_amount,
        cod_data_status: quote.cod_amount === 0n ? 'NOT_APPLICABLE' : 'PENDING',
        booking_attempts_shipment_id: { create: {
          attempt_no: 1, attempt_status: 'PENDING', attempted_at: now, error_message: initialBookingAudit(command.occurrenceId),
        } },
      }, include: detailInclude });
      activate(); // Reserve ownership before any transaction observer can see the committed PENDING row.
      return { kind: 'new', row, dispatch };
    });
  }

  finish(id: bigint, outcome: BookingOutcome) {
    return this.db.$transaction(async (tx) => {
      const row = await lockShipment(tx, id);
      const attempt = matchingAttempt(row);
      if (row.booking_status !== 'PENDING' || !attempt) return row;
      return writeOutcome(tx, row, attempt, outcome, new Date());
    });
  }

  recover(id: bigint, isActive: (key: string) => boolean) {
    return this.db.$transaction(async (tx) => {
      const row = await lockShipment(tx, id);
      const attempt = matchingAttempt(row);
      const now = new Date();
      if (row.booking_status !== 'PENDING' || !attempt || isActive(row.booking_key)
        || now.getTime() - Math.max(row.created_at.getTime(), attempt.attempted_at.getTime()) <= recoveryAgeMs) return row;
      return writeOutcome(tx, row, attempt, unresolved('BOOKING_INTERRUPTED', 'Tiến trình tạo vận đơn đã bị gián đoạn'), now);
    });
  }

  verify(id: bigint, expectedAttemptId: bigint, entry: VerificationEntry, outcome: BookingOutcome) {
    return this.db.$transaction(async (tx) => {
      const row = await lockShipment(tx, id);
      const attempt = matchingAttempt(row);
      if (row.booking_status !== 'UNKNOWN' || !attempt || attempt.attempt_id !== expectedAttemptId) throw verificationNotAllowed();
      const audit = appendVerification(attempt.error_message, entry);
      if (entry.result !== 'UNRESOLVED') return writeOutcome(tx, row, attempt, outcome, new Date(entry.verifiedAt), audit);
      await tx.bookingAttempts.update({ where: { attempt_id: attempt.attempt_id }, data: {
        error_message: audit, carrier_reference: outcome.reference ?? attempt.carrier_reference,
      } });
      return findShipment(tx, id);
    });
  }
}
