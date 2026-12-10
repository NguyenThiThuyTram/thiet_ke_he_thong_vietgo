import type {
  CarrierAdapter, CarrierBookingResult, CarrierCode, CarrierRateResult, CarrierTrackingResult,
  NormalizedBookingRequest, NormalizedRateRequest,
} from './interfaces/carrier-adapter.js';

export class CarrierOperationUnavailableError extends Error {
  readonly requestSent = false;

  constructor(carrier: CarrierCode, operation: string) {
    super(`${carrier} ${operation} adapter is not implemented`);
  }
}

/** Explicitly unavailable until the carrier's account, payloads and permissions are verified. */
export abstract class UnavailableCarrierAdapter implements CarrierAdapter {
  abstract readonly carrier: CarrierCode;

  getRates(_input: NormalizedRateRequest): Promise<CarrierRateResult> {
    throw new CarrierOperationUnavailableError(this.carrier, 'quote');
  }

  createBooking(_input: NormalizedBookingRequest): Promise<CarrierBookingResult> {
    throw new CarrierOperationUnavailableError(this.carrier, 'booking');
  }

  findBooking(_reference: string): Promise<CarrierBookingResult | null> {
    throw new CarrierOperationUnavailableError(this.carrier, 'booking lookup');
  }

  getTracking(_carrierTrackingCode: string): Promise<CarrierTrackingResult> {
    throw new CarrierOperationUnavailableError(this.carrier, 'tracking');
  }
}
