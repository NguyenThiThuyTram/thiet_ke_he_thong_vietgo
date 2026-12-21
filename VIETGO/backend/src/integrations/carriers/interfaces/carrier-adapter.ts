import type { GhnFeeBreakdown } from '../ghn/ghn-fees.js';

export type CarrierCode = 'GHN' | 'GHTK';
export type BookingStatus = 'PENDING' | 'SUCCESS' | 'FAILED' | 'UNKNOWN';

export interface ContactAddress {
  name: string;
  phone: string;
  address: string;
  provinceCode: string;
  wardCode: string;
}

export interface ParcelSnapshot {
  description: string;
  weightGrams: number;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  declaredValueVnd: string | null;
  items: Array<{ name: string; quantity: number }>;
}

export interface NormalizedRateRequest {
  sender: ContactAddress;
  receiver: ContactAddress;
  parcel: ParcelSnapshot;
  payer: 'SHOP' | 'RECEIVER';
  codAmountVnd: string;
}

export interface CarrierRate {
  serviceCode: string;
  serviceName: string;
  shippingFeeVnd: string | null;
  surchargeFeeVnd: string | null;
  serviceFeeVnd: string | null;
  totalFeeVnd: string | null;
  ghnFeeBreakdown?: GhnFeeBreakdown;
  etaMinDays: number | null;
  etaMaxDays: number | null;
  etaExpectedAt: string | null;
  available: boolean;
  carrierRateId: string | null;
  carrierExpiresAt: string | null;
}

export interface CarrierRateResult {
  status: 'SUCCESS' | 'NO_SERVICE' | 'FAILED' | 'TIMEOUT' | 'INVALID_RESPONSE';
  rates: CarrierRate[];
  rawReference: string | null;
  errorCode: string | null;
}

export interface NormalizedBookingRequest {
  bookingKey: string;
  rateId: string;
  serviceCode: string;
  snapshot: NormalizedRateRequest;
  carrierReference: string | null;
}

export interface CarrierBookingResult {
  status: BookingStatus;
  carrierTrackingCode: string | null;
  carrierReference: string | null;
  confirmedShippingFeeVnd: string | null;
  confirmedTotalFeeVnd: string | null;
  confirmedEtaExpectedAt?: string | null;
  rawStatus: string | null;
  errorCode: string | null;
  apiDiagnostic?: BookingApiDiagnostic;
}

export interface BookingApiDiagnostic {
  httpStatus: number | null;
  responseCode: number | null;
}

export type BookingDispatch = (shipmentId?: string) => Promise<CarrierBookingResult>;

export type BookingPreparation =
  | { kind: 'ready'; dispatch: BookingDispatch }
  | { kind: 'unavailable' | 'invalid'; errorCode: string };

export interface CarrierTrackingResult {
  carrierTrackingCode: string;
  rawStatus: string | null;
  events: Array<{
    carrierEventId: string | null;
    rawStatus: string;
    eventTime: string | null;
    description: string | null;
    details?: { location?: string; courierName?: string; courierPhone?: string; recipientName?: string; reason?: string };
  }>;
}

export interface CarrierAdapter {
  readonly carrier: CarrierCode;
  readonly isMock?: boolean;
  getRates(input: NormalizedRateRequest): Promise<CarrierRateResult>;
  /** Optional create capability. Prepare without carrier HTTP and dispatch only after the booking is committed. */
  prepareBooking?(input: NormalizedBookingRequest): BookingPreparation;
  createBooking(input: NormalizedBookingRequest): Promise<CarrierBookingResult>;
  /** A null result alone is not proof that a booking was never created. */
  findBooking(reference: string): Promise<CarrierBookingResult | null>;
  getTracking(carrierTrackingCode: string): Promise<CarrierTrackingResult>;
}
