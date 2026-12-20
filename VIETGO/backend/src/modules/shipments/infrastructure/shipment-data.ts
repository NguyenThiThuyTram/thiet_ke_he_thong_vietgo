import { isDeepStrictEqual } from 'node:util';
import { Prisma, type RateRequests } from '../../../../generated/prisma/client.js';
import type { ContactAddress, NormalizedRateRequest } from '../../../integrations/carriers/interfaces/carrier-adapter.js';
import { publicBookingApiDiagnostic } from '../domain/booking-audit.js';

export const rateInclude = {
  relation_service_id_carrier_id: true,
  relation_quote_attempt_id_carrier_id: {
    include: {
      relation_carrier_id: true,
      relation_rate_request_id: { include: { parcels_rate_request_id: { include: { parcel_items_parcel_id: { orderBy: { parcel_item_id: 'asc' } } } } } },
    },
  },
} satisfies Prisma.RatesInclude;

export const summaryInclude = {
  relation_rate_id_carrier_id: { select: { relation_quote_attempt_id_carrier_id: { select: { relation_carrier_id: { select: { carrier_code: true } } } } } },
} satisfies Prisma.ShipmentsInclude;

export const detailInclude = {
  relation_rate_id_carrier_id: { include: rateInclude },
  booking_attempts_shipment_id: { orderBy: { attempt_no: 'asc' } },
  repeat_occurrences_shipment_id: { select: { occurrence_id: true } },
} satisfies Prisma.ShipmentsInclude;

export type RateRecord = Prisma.RatesGetPayload<{ include: typeof rateInclude }>;
export type QuoteRecord = RateRecord['relation_quote_attempt_id_carrier_id']['relation_rate_request_id'];
export type ShipmentSummaryRow = Prisma.ShipmentsGetPayload<{ include: typeof summaryInclude }>;
export type ShipmentRow = Prisma.ShipmentsGetPayload<{ include: typeof detailInclude }>;

export function quoteOf(rate: RateRecord): QuoteRecord {
  return rate.relation_quote_attempt_id_carrier_id.relation_rate_request_id;
}

export function carrierOf(row: ShipmentSummaryRow): string {
  return row.relation_rate_id_carrier_id.relation_quote_attempt_id_carrier_id.relation_carrier_id.carrier_code;
}

type AddressFields = Pick<RateRequests, 'sender_name' | 'sender_phone' | 'sender_address' | 'sender_province_code' | 'sender_ward_code'
  | 'receiver_name' | 'receiver_phone' | 'receiver_address' | 'receiver_province_code' | 'receiver_ward_code'>;

export function addressFields(quote: AddressFields): AddressFields {
  return {
    sender_name: quote.sender_name, sender_phone: quote.sender_phone, sender_address: quote.sender_address,
    sender_province_code: quote.sender_province_code, sender_ward_code: quote.sender_ward_code,
    receiver_name: quote.receiver_name, receiver_phone: quote.receiver_phone, receiver_address: quote.receiver_address,
    receiver_province_code: quote.receiver_province_code, receiver_ward_code: quote.receiver_ward_code,
  };
}

function contact(fields: AddressFields, side: 'sender' | 'receiver'): ContactAddress {
  return { name: fields[`${side}_name`], phone: fields[`${side}_phone`], address: fields[`${side}_address`],
    provinceCode: fields[`${side}_province_code`], wardCode: fields[`${side}_ward_code`] };
}

export function rateDeadline(rate: Pick<RateRecord, 'quoted_at' | 'expires_at'>): Date {
  const cap = rate.quoted_at.getTime() + 15 * 60_000;
  return new Date(Math.min(cap, rate.expires_at?.getTime() ?? cap));
}

const money = (amount: bigint | null) => amount?.toString() ?? null;
const iso = (date: Date | null) => date?.toISOString() ?? null;

export function quoteParcel(quote: QuoteRecord) {
  const parcel = quote.parcels_rate_request_id;
  if (!parcel) return null;
  return {
    description: parcel.item_description, weightGrams: parcel.weight_grams,
    lengthCm: parcel.length_cm?.toNumber() ?? null, widthCm: parcel.width_cm?.toNumber() ?? null, heightCm: parcel.height_cm?.toNumber() ?? null,
    declaredValue: money(parcel.declared_value),
    items: parcel.parcel_items_parcel_id.map((item) => ({ name: item.item_name, quantity: item.quantity, price: money(item.item_price), code: item.item_code })),
  };
}

type Parcel = NonNullable<ReturnType<typeof quoteParcel>>;
type JsonObject = Record<string, Prisma.JsonValue | undefined>;

function object(value: Prisma.JsonValue | undefined): JsonObject | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : undefined;
}

const nullableText = (value: unknown) => typeof value === 'string' ? value : null;
const unsignedMoney = (value: unknown) => {
  if (typeof value === 'string' && /^\d+$/.test(value)) return BigInt(value).toString();
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? String(value) : null;
};

function dimension(value: unknown): number | null {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+(\.\d+)?$/.test(value))) return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? numeric : null;
}

function savedParcel(value: Prisma.JsonValue | undefined): Parcel | null {
  const row = object(value);
  if (!row) return null;
  const weight = row.weightGrams ?? row.weight_grams;
  if (typeof weight !== 'number' || !Number.isInteger(weight) || weight < 1) return null;
  const items: Parcel['items'] = [];
  const rawItems = row.items ?? row.items_snapshot;
  if (rawItems != null && !Array.isArray(rawItems)) return null;
  for (const raw of rawItems ?? []) {
    const item = object(raw);
    const name = item?.name ?? item?.item_name;
    const quantity = item?.quantity;
    if (typeof name !== 'string' || typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1) return null;
    items.push({ name, quantity, price: unsignedMoney(item?.price ?? item?.item_price), code: nullableText(item?.code ?? item?.item_code) });
  }
  return {
    description: nullableText(row.description ?? row.item_description), weightGrams: weight,
    lengthCm: dimension(row.lengthCm ?? row.length_cm), widthCm: dimension(row.widthCm ?? row.width_cm), heightCm: dimension(row.heightCm ?? row.height_cm),
    declaredValue: unsignedMoney(row.declaredValue ?? row.declared_value), items,
  };
}

function draftContact(draft: JsonObject, side: 'sender' | 'receiver') {
  const nested = object(draft[side]);
  return {
    name: nested?.name ?? draft[`${side}_name`], phone: nested?.phone ?? draft[`${side}_phone`], address: nested?.address ?? draft[`${side}_address`],
    provinceCode: nested?.provinceCode ?? draft[`${side}_province_code`], wardCode: nested?.wardCode ?? draft[`${side}_ward_code`],
  };
}

export function draftMatchesQuote(snapshot: Prisma.JsonValue, quote: QuoteRecord, parcel: Parcel): boolean {
  const draft = object(snapshot);
  if (!draft) return false;
  return isDeepStrictEqual(draftContact(draft, 'sender'), contact(quote, 'sender'))
    && isDeepStrictEqual(draftContact(draft, 'receiver'), contact(quote, 'receiver'))
    && isDeepStrictEqual(savedParcel(draft.parcel ?? draft), parcel)
    && draft.payer === quote.payer && unsignedMoney(draft.codAmount ?? draft.cod_amount) === quote.cod_amount.toString();
}

export function carrierSnapshot(quote: QuoteRecord, parcel: Parcel, payer: NormalizedRateRequest['payer']): NormalizedRateRequest {
  return {
    sender: contact(quote, 'sender'), receiver: contact(quote, 'receiver'), payer, codAmountVnd: quote.cod_amount.toString(),
    parcel: { description: parcel.description ?? '', weightGrams: parcel.weightGrams, lengthCm: parcel.lengthCm, widthCm: parcel.widthCm,
      heightCm: parcel.heightCm, declaredValueVnd: parcel.declaredValue, items: parcel.items.map(({ name, quantity }) => ({ name, quantity })) },
  };
}

export function shipmentSummary(row: ShipmentSummaryRow) {
  const confirmed = row.booking_status === 'SUCCESS';
  return {
    id: row.shipment_id.toString(), vietgoTrackingCode: row.vietgo_tracking_code, carrierTrackingCode: confirmed ? row.carrier_tracking_code : null,
    carrier: carrierOf(row), rateId: row.rate_id.toString(), bookingKey: row.booking_key, bookingStatus: row.booking_status,
    shipmentStatus: confirmed ? row.shipment_status : null, confirmedShippingFee: confirmed ? money(row.confirmed_shipping_fee) : null,
    confirmedTotalFee: confirmed ? money(row.confirmed_total_fee) : null, codAmount: row.cod_amount.toString(),
    statusUpdatedAt: confirmed ? iso(row.status_updated_at) : null, createdAt: row.created_at.toISOString(),
  };
}

export function shipmentRate(rate: RateRecord) {
  return {
    id: rate.rate_id.toString(), carrier: rate.relation_quote_attempt_id_carrier_id.relation_carrier_id.carrier_code,
    serviceCode: rate.relation_service_id_carrier_id.service_code, serviceName: rate.relation_service_id_carrier_id.service_name,
    shippingFee: money(rate.shipping_fee), surchargeFee: money(rate.surcharge_fee), serviceFee: money(rate.service_fee), totalFee: money(rate.total_fee),
    feeDataStatus: rate.fee_data_status, etaMinDays: rate.eta_min_days, etaMaxDays: rate.eta_max_days, etaExpectedAt: iso(rate.eta_expected_at),
    isAvailable: rate.is_available, quotedAt: rate.quoted_at.toISOString(), expiresAt: rate.expires_at || rate.is_available ? rateDeadline(rate).toISOString() : null,
  };
}

export function shipmentDetail(row: ShipmentRow) {
  const rate = row.relation_rate_id_carrier_id;
  const quote = quoteOf(rate);
  const summary = shipmentSummary(row);
  const parcel = savedParcel(row.parcel_snapshot) ?? quoteParcel(quote);
  if (!parcel) throw new Error('Shipment parcel missing');
  return {
    ...summary, ownerUserId: row.user_id.toString(), quoteRequestId: quote.rate_request_id.toString(),
    sender: contact(row, 'sender'), receiver: contact(row, 'receiver'), parcel, payer: row.payer,
    selectedRate: shipmentRate(rate),
    confirmedEtaExpectedAt: summary.bookingStatus === 'SUCCESS' ? iso(row.confirmed_eta_expected_at) : null,
    cod: { shipmentId: summary.id, amount: summary.codAmount, dataStatus: row.cod_data_status, status: row.cod_status,
      carrierStatus: row.cod_carrier_status, source: row.cod_source, updatedAt: iso(row.cod_updated_at) },
    tracking: { shipmentId: summary.id, shipmentStatus: summary.shipmentStatus, statusUpdatedAt: summary.statusUpdatedAt,
      syncStatus: row.tracking_sync_status, lastCheckedAt: iso(row.tracking_last_checked_at), lastError: row.tracking_last_error },
    bookingAttempts: row.booking_attempts_shipment_id.map((attempt) => ({ id: attempt.attempt_id.toString(), attemptNo: attempt.attempt_no,
      status: attempt.attempt_status, carrierReference: attempt.carrier_reference, errorCode: attempt.error_code,
      apiDiagnostic: publicBookingApiDiagnostic(attempt.error_message),
      attemptedAt: attempt.attempted_at.toISOString(), completedAt: iso(attempt.completed_at) })),
    updatedAt: iso(row.updated_at),
  };
}
