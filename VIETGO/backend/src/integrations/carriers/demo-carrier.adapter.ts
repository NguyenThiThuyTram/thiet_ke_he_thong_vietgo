import type {
  CarrierCode, CarrierBookingResult, CarrierRateResult, NormalizedBookingRequest, NormalizedRateRequest,
} from './interfaces/carrier-adapter.js';
import { UnavailableCarrierAdapter } from './unavailable-carrier.adapter.js';

export const demoServiceCode = 'VIETGO-DEMO-STANDARD';
export const demoTrackingPrefix = 'DEMO-';

export class DemoCarrierAdapter extends UnavailableCarrierAdapter {
  readonly isMock = true;

  constructor(readonly carrier: CarrierCode) { super(); }

  private fee(weightGrams: number) {
    const base = this.carrier === 'GHN' ? 21000 : 23000;
    return String(base + Math.max(0, Math.ceil(weightGrams / 500) - 1) * 3500);
  }

  async getRates(input: NormalizedRateRequest): Promise<CarrierRateResult> {
    const fee = this.fee(input.parcel.weightGrams);
    return { status: 'SUCCESS', rawReference: null, errorCode: null, rates: [{
      serviceCode: demoServiceCode, serviceName: 'Giao tiêu chuẩn (mô phỏng)', shippingFeeVnd: fee,
      surchargeFeeVnd: '0', serviceFeeVnd: '0', totalFeeVnd: fee, etaMinDays: 1, etaMaxDays: 3,
      etaExpectedAt: null, available: true, carrierRateId: null, carrierExpiresAt: null,
    }] };
  }

  async createBooking(input: NormalizedBookingRequest): Promise<CarrierBookingResult> {
    const fee = this.fee(input.snapshot.parcel.weightGrams);
    return { status: 'SUCCESS', carrierTrackingCode: demoTrackingPrefix + this.carrier + '-' + input.bookingKey,
      carrierReference: input.bookingKey, confirmedShippingFeeVnd: fee, confirmedTotalFeeVnd: fee,
      rawStatus: 'DEMO_WAITING_PICKUP', errorCode: null };
  }

  async findBooking(): Promise<null> { return null; }
}
