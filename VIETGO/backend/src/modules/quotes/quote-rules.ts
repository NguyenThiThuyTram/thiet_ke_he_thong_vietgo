import type { CarrierRate, CarrierRateResult } from '../../integrations/carriers/interfaces/carrier-adapter.js';
import { ApiException } from '../../common/filters/api-exception.filter.js';

export function dbId(value: string): bigint {
  if (!/^-?[0-9]+$/.test(value)) throw new ApiException(400, 'VALIDATION_ERROR', 'ID không hợp lệ');
  const id = BigInt(value);
  if (id < -9223372036854775808n || id > 9223372036854775807n) throw new ApiException(400, 'VALIDATION_ERROR', 'ID vượt giới hạn database');
  return id;
}
export function money(value: string): bigint {
  if (!/^[0-9]+$/.test(value) || BigInt(value) > 9223372036854775807n) {
    throw new ApiException(400, 'VALIDATION_ERROR', 'Tiền VND vượt giới hạn database');
  }
  return BigInt(value);
}
export function expiresAt(quotedAt: Date, carrierExpiry: Date | null): Date {
  return new Date(Math.min(quotedAt.getTime() + 900_000, carrierExpiry?.getTime() ?? Infinity));
}
export function feeStatus(values: Array<string | bigint | null>): 'COMPLETE' | 'PARTIAL' | 'UNAVAILABLE' {
  return values.every(v => v !== null) ? 'COMPLETE' : values.some(v => v !== null) ? 'PARTIAL' : 'UNAVAILABLE';
}
export function isTransactionConflict(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { code?: unknown; meta?: { code?: unknown; driverAdapterError?: { cause?: { originalCode?: unknown } } } };
  if (e.code === 'P2034') return true;
  const sqlState = e.meta?.code ?? e.meta?.driverAdapterError?.cause?.originalCode;
  // Prisma 7 adapter-pg exposes SELECT FOR UPDATE serialization errors as P2010.
  return e.code === 'P2010' && (sqlState === '40001' || sqlState === '40P01');
}
function validRate(rate: CarrierRate): boolean {
  if (!rate || typeof rate.serviceCode !== 'string' || !rate.serviceCode.trim() || rate.serviceCode.length > 60
    || typeof rate.serviceName !== 'string' || !rate.serviceName.trim() || rate.serviceName.length > 100
    || typeof rate.available !== 'boolean') return false;
  try {
    for (const value of [rate.shippingFeeVnd, rate.surchargeFeeVnd, rate.serviceFeeVnd, rate.totalFeeVnd]) {
      if (value !== null) { if (typeof value !== 'string') return false; money(value); }
    }
  } catch { return false; }
  for (const value of [rate.etaMinDays, rate.etaMaxDays]) {
    if (value !== null && (!Number.isInteger(value) || value < 0 || value > 2147483647)) return false;
  }
  if (rate.etaMinDays !== null && rate.etaMaxDays !== null && rate.etaMinDays > rate.etaMaxDays) return false;
  for (const value of [rate.etaExpectedAt, rate.carrierExpiresAt]) {
    if (value !== null && (typeof value !== 'string' || !/T.*(?:Z|[+-]\d\d:\d\d)$/.test(value) || !Number.isFinite(Date.parse(value)))) return false;
  }
  return rate.carrierRateId === null || (typeof rate.carrierRateId === 'string' && rate.carrierRateId.length <= 100);
}
export function normalizeResult(result: CarrierRateResult): CarrierRateResult {
  const invalid: CarrierRateResult = { status: 'INVALID_RESPONSE', rates: [], errorCode: 'INVALID_RESPONSE', rawReference: null };
  if (!result || !['SUCCESS', 'NO_SERVICE', 'FAILED', 'TIMEOUT', 'INVALID_RESPONSE'].includes(result.status) || !Array.isArray(result.rates)) return invalid;
  if (!['SUCCESS', 'NO_SERVICE'].includes(result.status)) {
    // Only reviewed application codes may cross the API/DB boundary. A regex alone
    // could still expose an uppercase token or arbitrary carrier message.
    const safeCodes = ['CARRIER_TIMEOUT', 'CARRIER_ERROR', 'INVALID_RESPONSE', 'CARRIER_INACTIVE', 'CARRIER_MAPPING_MISSING', 'CARRIER_CONFIG_ERROR', 'CARRIER_UNSUPPORTED_PARCEL', 'INVALID_ADDRESS'];
    const fallback = result.status === 'TIMEOUT' ? 'CARRIER_TIMEOUT' : result.status === 'INVALID_RESPONSE' ? 'INVALID_RESPONSE' : 'CARRIER_ERROR';
    return { ...result, rates: [], errorCode: safeCodes.includes(result.errorCode ?? '') ? result.errorCode : fallback };
  }
  if (result.status === 'NO_SERVICE') return result.rates.length ? invalid : { ...result, errorCode: null };
  const codes = new Set<string>();
  const rates = result.rates.filter(rate => {
    if (!validRate(rate) || codes.has(rate.serviceCode)) return false;
    codes.add(rate.serviceCode); return true;
  });
  if (result.rates.length && !rates.length) return invalid;
  return { ...result, rates, status: rates.length ? 'SUCCESS' : 'NO_SERVICE', errorCode: rates.length !== result.rates.length ? 'INVALID_RESPONSE' : null };
}

/** Normalize omitted nullable/default fields before comparing RepeatBox snapshots. */
export function draftContent(value: unknown): unknown {
  const v = value as import('./quote-input.dto.js').QuoteInputDto;
  // ValidationPipe creates ContactDto instances, while JSONB returns plain objects.
  // Compare their data, never their JavaScript prototypes.
  return { sender: v.sender && { ...v.sender }, receiver: v.receiver && { ...v.receiver }, payer: v.payer, codAmount: v.codAmount,
    parcel: { description: v.parcel?.description ?? null, weightGrams: v.parcel?.weightGrams,
      lengthCm: v.parcel?.lengthCm ?? null, widthCm: v.parcel?.widthCm ?? null, heightCm: v.parcel?.heightCm ?? null,
      declaredValue: v.parcel?.declaredValue ?? null,
      items: (v.parcel?.items ?? []).map(i => ({ name: i.name, quantity: i.quantity, price: i.price ?? null, code: i.code ?? null })) } };
}
