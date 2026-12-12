import { CarrierTransportError } from './carrier-http.client.js';
import type { CarrierRate, CarrierRateResult } from './interfaces/carrier-adapter.js';

export class InvalidQuoteResponse extends Error {}
export class CarrierBusinessError extends Error {}
export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new InvalidQuoteResponse();
  return value as Record<string, unknown>;
}
export function amount(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return String(value);
  if (typeof value === 'string' && /^\d+$/.test(value) && BigInt(value) <= 9223372036854775807n) return value;
  throw new InvalidQuoteResponse();
}
export function requestAmount(value: string): number {
  const result = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(result) || result < 0) throw new InvalidQuoteResponse();
  return result;
}
export function baseUrl(value: string, allowed: string[]): string {
  if (!allowed.includes(value.replace(/\/$/, ''))) throw new CarrierBusinessError();
  return value.replace(/\/$/, '');
}
export function emptyRate(serviceCode: string, serviceName: string): CarrierRate {
  return { serviceCode, serviceName, shippingFeeVnd: null, surchargeFeeVnd: null, serviceFeeVnd: null, totalFeeVnd: null,
    etaMinDays: null, etaMaxDays: null, etaExpectedAt: null, available: true, carrierRateId: null, carrierExpiresAt: null };
}
export function result(rates: CarrierRate[]): CarrierRateResult {
  return { status: rates.length ? 'SUCCESS' : 'NO_SERVICE', rates, errorCode: null, rawReference: null };
}
export function failure(error: unknown, signal: AbortSignal): CarrierRateResult {
  const timeout = signal.aborted || error instanceof CarrierTransportError && error.kind === 'TIMEOUT';
  const invalid = error instanceof InvalidQuoteResponse || error instanceof CarrierTransportError && error.kind === 'INVALID_RESPONSE';
  return { status: timeout ? 'TIMEOUT' : invalid ? 'INVALID_RESPONSE' : 'FAILED', rates: [], rawReference: null,
    errorCode: timeout ? 'CARRIER_TIMEOUT' : invalid ? 'INVALID_RESPONSE' : 'CARRIER_ERROR' };
}
