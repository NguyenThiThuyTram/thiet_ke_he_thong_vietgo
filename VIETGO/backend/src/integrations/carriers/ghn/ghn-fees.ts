import { amount } from '../quote-transport.js';

const feeKeys = [
  'insurance', 'cod_fee', 'station_pu', 'station_do', 'return', 'r2s', 'return_again',
  'document_return', 'double_check', 'double_check_deliver', 'pick_remote_areas_fee',
  'deliver_remote_areas_fee', 'pick_remote_areas_fee_return', 'deliver_remote_areas_fee_return',
  'cod_failed_fee', 'change_to_address_fee', 'change_return_address_fee',
] as const;

export type GhnFeeBreakdown = Partial<Record<(typeof feeKeys)[number], string>>;

const quoteFeeKeys: Partial<Record<(typeof feeKeys)[number], string>> = {
  insurance: 'insurance_fee', station_pu: 'pick_station_fee', r2s: 'r2s_fee',
};

export function optionalGhnFee(value: unknown): string | null {
  try { return amount(value); } catch { return null; }
}

export function ghnFeeBreakdown(value: unknown, source: 'quote' | 'order' = 'order'): GhnFeeBreakdown | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const fees = value as Record<string, unknown>;
  const breakdown: GhnFeeBreakdown = {};
  for (const key of feeKeys) {
    const carrierKey = source === 'quote' ? quoteFeeKeys[key] ?? key : key;
    const fee = optionalGhnFee(fees[carrierKey]);
    if (fee !== null) breakdown[key] = fee;
  }
  return Object.keys(breakdown).length ? breakdown : undefined;
}

export interface GhnOrderFees {
  shippingFee: string | null;
  totalFee: string | null;
  breakdown?: GhnFeeBreakdown;
}
