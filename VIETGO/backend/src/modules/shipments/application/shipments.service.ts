import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '../../../../generated/prisma/client.js';
import { ApiException } from '../../../common/filters/api-exception.filter.js';
import type { AuthenticatedUser } from '../../../common/guards/jwt-auth.guard.js';
import { assertOwnedByUser } from '../../../common/utils/ownership.js';
import { GhnAdapter } from '../../../integrations/carriers/ghn/ghn.adapter.js';
import type { GhnOrderFees } from '../../../integrations/carriers/ghn/ghn-fees.js';
import { GhtkAdapter } from '../../../integrations/carriers/ghtk/ghtk.adapter.js';
import type { BookingDispatch, CarrierAdapter, CarrierCode, NormalizedBookingRequest } from '../../../integrations/carriers/interfaces/carrier-adapter.js';
import type { VerificationEntry, VerificationStatus } from '../domain/booking-audit.js';
import { carrierCallError, carrierIdentifier, normalizeCarrierBooking, unresolved, type BookingOutcome } from '../domain/booking-result.js';
import { carrierOf, shipmentDetail } from '../infrastructure/shipment-data.js';
import { BookingOutcomeConflict, ShipmentsRepository, verificationNotAllowed } from '../infrastructure/shipments.repository.js';
import { dbId, invalid, type BookingInputDto, type BookingVerificationInputDto, type ShipmentListDto } from '../presentation/shipment.dto.js';

interface VerificationFinding {
  result: VerificationStatus;
  evidence: string;
  outcome: BookingOutcome;
}

function bookingHttpStatus(state: string, created: boolean): number {
  if (state === 'PENDING' || state === 'UNKNOWN') return 202;
  return created && state === 'SUCCESS' ? 201 : 200;
}

function evidenceRequired() {
  return new ApiException(422, 'BOOKING_EVIDENCE_REQUIRED', 'Cần kết quả và bằng chứng xác nhận từ hãng vận chuyển');
}

function verificationFinding(outcome: BookingOutcome, evidence: string): VerificationFinding {
  const result = outcome.status === 'SUCCESS' ? 'CONFIRMED_CREATED' : outcome.status === 'FAILED' ? 'CONFIRMED_NOT_CREATED' : 'UNRESOLVED';
  return { outcome, result, evidence };
}

@Injectable()
export class ShipmentsService {
  private readonly activeBookings = new Map<string, symbol>();

  constructor(
    @Inject(ShipmentsRepository) private readonly repository: ShipmentsRepository,
    @Inject(GhnAdapter) private readonly ghn: CarrierAdapter & Partial<Pick<GhnAdapter, 'getOrderFees'>>,
    @Inject(GhtkAdapter) private readonly ghtk: CarrierAdapter,
  ) {}

  private adapter(carrier: string): CarrierAdapter {
    if (carrier === 'GHN') return this.ghn;
    if (carrier === 'GHTK') return this.ghtk;
    throw new Error('Shipment carrier not supported');
  }

  list(user: AuthenticatedUser, input: ShipmentListDto) {
    return this.repository.list(BigInt(user.id), input);
  }

  async detail(id: bigint, owner?: AuthenticatedUser) {
    const row = await this.repository.get(id);
    if (owner) assertOwnedByUser(owner, row.user_id);
    const current = row.booking_status === 'PENDING'
      ? await this.repository.recover(id, (key) => this.activeBookings.has(key)) : row;
    return shipmentDetail(current);
  }

  async ghnFees(id: bigint, owner: AuthenticatedUser): Promise<GhnOrderFees> {
    const row = await this.repository.get(id);
    assertOwnedByUser(owner, row.user_id);
    if (row.booking_status !== 'SUCCESS' || carrierOf(row) !== 'GHN' || !row.carrier_tracking_code) {
      return { shippingFee: null, totalFee: null };
    }

    const isMock = row.relation_rate_id_carrier_id.relation_quote_attempt_id_carrier_id.is_mock;
    const fees = isMock ? null : await this.ghn.getOrderFees?.(row.carrier_tracking_code);
    const breakdown = fees?.breakdown;
    return {
      shippingFee: row.confirmed_shipping_fee?.toString() ?? fees?.shippingFee ?? null,
      totalFee: row.confirmed_total_fee?.toString() ?? fees?.totalFee ?? null,
      ...(breakdown ? { breakdown } : {}),
    };
  }

  private prepareCarrierBooking(carrier: CarrierCode, request: NormalizedBookingRequest, rateIsMock: boolean): BookingDispatch {
    const adapter = this.adapter(carrier);
    if (rateIsMock !== (adapter.isMock === true)) {
      throw new ApiException(422, 'RATE_NOT_BOOKABLE', 'Báo giá không đủ điều kiện tạo vận đơn');
    }
    const prepared = adapter.carrier === carrier ? adapter.prepareBooking?.(request) : undefined;
    if (prepared?.kind === 'ready') return prepared.dispatch;
    if (prepared?.kind === 'invalid') throw new ApiException(422, 'RATE_NOT_BOOKABLE', 'Dữ liệu báo giá không đáp ứng yêu cầu tạo vận đơn');
    throw new ApiException(503, 'BOOKING_UNAVAILABLE', 'Chưa có kết nối tạo vận đơn với hãng');
  }

  async book(user: AuthenticatedUser, input: BookingInputDto) {
    const key = input.bookingKey.toLowerCase();
    const command = { bookingKey: key, rateId: dbId(input.rateId, 'rateId'),
      occurrenceId: input.occurrenceId === undefined ? undefined : dbId(input.occurrenceId, 'occurrenceId') };
    const owner = Symbol(key);
    try {
      const prepared = await this.repository.prepare(user, command,
        (carrier, request, rateIsMock) => this.prepareCarrierBooking(carrier, request, rateIsMock),
        () => this.activeBookings.set(key, owner));
      if (prepared.kind === 'replay') {
        const row = prepared.row.booking_status === 'PENDING'
          ? await this.repository.recover(prepared.row.shipment_id, (value) => this.activeBookings.has(value)) : prepared.row;
        return { status: bookingHttpStatus(row.booking_status, false), body: shipmentDetail(row) };
      }

      let outcome: BookingOutcome;
      try {
        outcome = normalizeCarrierBooking(await prepared.dispatch(prepared.row.shipment_id.toString()));
      } catch (error) {
        outcome = carrierCallError(error);
      }
      const id = prepared.row.shipment_id;
      let row;
      try {
        row = await this.repository.finish(id, outcome);
      } catch {
        // The carrier may have accepted the booking even if the database commit is uncertain.
        row = await this.repository.get(id);
        if (row.booking_status === 'PENDING') {
          row = await this.repository.finish(id, unresolved('BOOKING_PERSISTENCE_UNCERTAIN',
            'Chưa hoàn tất ghi kết quả hãng, cần đối chiếu trước khi kết luận', outcome.reference));
        }
      }
      return { status: bookingHttpStatus(row.booking_status, true), body: shipmentDetail(row) };
    } finally {
      if (this.activeBookings.get(key) === owner) this.activeBookings.delete(key);
    }
  }

  private async lookup(carrier: CarrierCode, reference: string): Promise<VerificationFinding> {
    try {
      const result = await this.adapter(carrier).findBooking(reference);
      if (result === null) return verificationFinding(unresolved('BOOKING_UNKNOWN', 'Tra cứu chưa xác định được kết quả'),
        JSON.stringify({ lookupReference: reference, reason: 'Hãng không trả kết quả xác thực cho mã đối chiếu' }));
      const outcome = normalizeCarrierBooking(result);
      return verificationFinding(outcome, JSON.stringify({ lookupReference: reference, status: result.status, rawStatus: result.rawStatus, errorCode: outcome.errorCode }));
    } catch (error) {
      const outcome = carrierCallError(error);
      return verificationFinding(outcome, JSON.stringify({ lookupReference: reference, reason: outcome.errorMessage }));
    }
  }

  private manual(input: BookingVerificationInputDto): VerificationFinding {
    const evidence = input.evidenceNote?.trim();
    const code = carrierIdentifier(input.carrierTrackingCode);
    const reference = carrierIdentifier(input.carrierReference);
    if (!input.confirmedOutcome || !evidence || (input.confirmedOutcome === 'SUCCESS' && !code)
      || (input.carrierReference !== undefined && !reference)) throw evidenceRequired();
    return verificationFinding({ status: input.confirmedOutcome, code: input.confirmedOutcome === 'SUCCESS' ? code : null, reference, shippingFee: null, totalFee: null,
      errorCode: null, errorMessage: null }, evidence);
  }

  async verify(id: bigint, admin: AuthenticatedUser, input: BookingVerificationInputDto) {
    const shipment = await this.repository.get(id);
    const attempt = shipment.booking_attempts_shipment_id.find(({ attempt_status }) => attempt_status === 'UNKNOWN');
    if (shipment.booking_status !== 'UNKNOWN' || !attempt) throw verificationNotAllowed();
    const carrier = carrierOf(shipment);
    if (carrier !== 'GHN' && carrier !== 'GHTK') throw verificationNotAllowed();
    if (input.method === 'CARRIER_LOOKUP') {
      if (input.confirmedOutcome !== undefined) throw invalid('confirmedOutcome', 'Kết quả tra cứu do hệ thống xác định');
      if (input.evidenceNote === '') throw invalid('evidenceNote', 'Ghi chú không được để trống khi được gửi');
    }
    const savedReference = carrierIdentifier(attempt.carrier_reference);
    const finding = input.method === 'CARRIER_LOOKUP' ? await this.lookup(carrier, savedReference ?? shipment.booking_key) : this.manual(input);
    const verifiedAt = new Date().toISOString();
    const entry: VerificationEntry = { method: input.method, adminUserId: admin.id, verifiedAt, source: carrier,
      evidence: finding.evidence, carrierReference: finding.outcome.reference ?? savedReference,
      carrierTrackingCode: finding.outcome.code, result: finding.result };

    let row;
    try {
      row = await this.repository.verify(id, attempt.attempt_id, entry, finding.outcome);
    } catch (error) {
      const duplicateCode = error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
      if (!(error instanceof BookingOutcomeConflict) && !duplicateCode) throw error;
      entry.evidence = JSON.stringify({ evidence: finding.evidence, carrierTrackingCode: finding.outcome.code,
        reason: duplicateCode ? 'Mã hãng đã gắn với vận đơn khác' : 'Liên kết kỳ gửi cần đối chiếu' });
      entry.result = 'UNRESOLVED';
      row = await this.repository.verify(id, attempt.attempt_id, entry, unresolved('BOOKING_UNKNOWN', 'Căn cứ chưa thể gắn với vận đơn'));
    }
    const message = { CONFIRMED_CREATED: 'Carrier xác nhận đã tạo đơn', CONFIRMED_NOT_CREATED: 'Carrier xác nhận chưa tạo đơn',
      UNRESOLVED: 'Chưa có căn cứ xác định kết quả' }[entry.result];
    return { status: entry.result === 'UNRESOLVED' ? 202 : 200, body: {
      verificationStatus: entry.result, method: input.method, shipment: shipmentDetail(row), verifiedAt,
      evidenceReference: entry.carrierReference, message,
    } };
  }
}
