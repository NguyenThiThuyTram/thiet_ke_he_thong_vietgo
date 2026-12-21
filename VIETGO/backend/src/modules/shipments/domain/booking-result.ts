import { CarrierTransportError } from '../../../integrations/carriers/carrier-http.client.js';
import type { BookingApiDiagnostic, BookingStatus, CarrierBookingResult } from '../../../integrations/carriers/interfaces/carrier-adapter.js';
import { CarrierOperationUnavailableError } from '../../../integrations/carriers/unavailable-carrier.adapter.js';

export interface BookingOutcome {
  status: BookingStatus;
  code: string | null;
  reference: string | null;
  shippingFee: bigint | null;
  totalFee: bigint | null;
  confirmedEtaExpectedAt?: Date;
  errorCode: string | null;
  errorMessage: string | null;
  apiDiagnostic?: BookingApiDiagnostic;
}

export function carrierIdentifier(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  return normalized.length > 0 && normalized.length <= 100 && !/[\x00-\x1f\x7f]/.test(normalized) ? normalized : null;
}

function fee(value: string | null): bigint | null {
  if (value === null || !/^[0-9]+$/.test(value)) return null;
  const amount = BigInt(value);
  return BigInt.asIntN(64, amount) === amount ? amount : null;
}

function bookingErrorCode(value: string | null, fallback: string): string {
  return value && /^[A-Za-z0-9_.:-]{1,60}$/.test(value) ? value : fallback;
}

export function unresolved(errorCode: string, errorMessage: string, reference: string | null = null): BookingOutcome {
  return { status: 'UNKNOWN', code: null, reference, shippingFee: null, totalFee: null, errorCode, errorMessage };
}

export function normalizeCarrierBooking(result: CarrierBookingResult): BookingOutcome {
  const reference = carrierIdentifier(result.carrierReference);
  const code = carrierIdentifier(result.carrierTrackingCode);
  const diagnostic = result.apiDiagnostic && { apiDiagnostic: result.apiDiagnostic };
  if (result.status === 'SUCCESS' && code) {
    const eta = result.confirmedEtaExpectedAt ? new Date(result.confirmedEtaExpectedAt) : undefined;
    return { status: 'SUCCESS', code, reference, shippingFee: fee(result.confirmedShippingFeeVnd),
      totalFee: fee(result.confirmedTotalFeeVnd), errorCode: null, errorMessage: null,
      ...(eta && eta.getTime() > 0 && { confirmedEtaExpectedAt: eta }) };
  }
  if (result.status === 'FAILED' && !code) {
    const errorCode = bookingErrorCode(result.errorCode, 'CARRIER_ERROR');
    return { status: 'FAILED', code: null, reference, shippingFee: null, totalFee: null,
      errorCode, errorMessage: `Carrier xác nhận không tạo vận đơn (${errorCode})`, ...diagnostic };
  }
  if (result.status === 'PENDING' && !code) {
    return { status: 'PENDING', code: null, reference, shippingFee: null, totalFee: null, errorCode: null, errorMessage: null };
  }
  return { ...unresolved(bookingErrorCode(result.errorCode, 'BOOKING_UNKNOWN'), 'Phản hồi hãng chưa đủ căn cứ để kết luận', reference), ...diagnostic };
}

export function carrierCallError(error: unknown): BookingOutcome {
  if (error instanceof CarrierOperationUnavailableError) return unresolved('CARRIER_UNAVAILABLE', 'Carrier Adapter chưa khả dụng');
  if (error instanceof CarrierTransportError && error.kind === 'TIMEOUT') return unresolved('CARRIER_TIMEOUT', 'Quá thời hạn phản hồi của hãng');
  if (error instanceof CarrierTransportError) return unresolved('BOOKING_UNKNOWN', 'Không xác định được kết quả gọi hãng');
  return unresolved('BOOKING_INTERNAL_ERROR', 'Lỗi xử lý yêu cầu tại VietGo');
}
