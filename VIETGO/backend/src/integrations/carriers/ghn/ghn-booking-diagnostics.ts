import type { CarrierTransportError } from '../carrier-http.client.js';
import type { CarrierBookingResult } from '../interfaces/carrier-adapter.js';
import { isConfirmedBookingRejection } from './ghn-booking.js';

const additionalCodes = new Set([
  'SERVER_ERROR_COMMON', 'CLIENT_NOT_BELONG_OF_SHOP', 'WARD_IS_INVALID', 'ORDER_NOT_FOUND', 'RECEIVER_WARD_BLOCKED',
]);
const dataFields = ['order_code', 'client_order_code', 'fee', 'total_fee', 'expected_delivery_time'] as const;

// Return only known diagnostic phrases. Everything else can contain echoed input or account data.
const messagePhrases = [
  'Sai thông tin Required Note',
  'Sai thông tin đầu vào',
  'route not found service',
  'Đơn hàng không tồn tại',
  'order not found',
  'không tìm thấy kho',
  'địa chỉ không hợp lệ',
  'phường/xã người nhận',
  'không hỗ trợ giao hàng',
  'chưa hỗ trợ giao hàng',
  'không hỗ trợ nhận hàng',
  'chưa xác định',
  'invalid address',
  'invalid phone',
  'default warehouse',
  'return address',
  'pickup address',
  'service not found',
  'service_type_id',
  'required_note',
  'ward_code',
  'district_id',
] as const;

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function fieldType(value: unknown): string {
  if (value === undefined) return 'missing';
  if (value === null) return 'null';
  return Array.isArray(value) ? 'array' : typeof value;
}

function responseCode(value: unknown): number | string | null | undefined {
  if (value == null) return value;
  if (typeof value === 'number' && Number.isInteger(value) && value >= 100 && value <= 599) return value;
  if (typeof value === 'string' && /^[1-5][0-9]{2}$/.test(value)) return value;
  return '[redacted]';
}

function carrierCode(value: unknown): string | null | undefined {
  if (value == null || value === '') return value;
  if (isConfirmedBookingRejection(value) || typeof value === 'string' && additionalCodes.has(value)) return value;
  return '[redacted]';
}

function safeMessage(value: unknown): string | null | undefined {
  if (value == null || value === '') return value;
  if (typeof value !== 'string') return '[redacted]';
  const knownCode = carrierCode(value);
  if (knownCode !== '[redacted]') return knownCode;
  const normalized = value.slice(0, 2048).normalize('NFC').trim().toLowerCase();
  if (normalized === 'success') return 'Success';
  const phrases = messagePhrases.filter(phrase => normalized.includes(phrase.toLowerCase()));
  return phrases.length ? phrases.join(' | ') : '[redacted]';
}

function dataShape(value: unknown) {
  const type = fieldType(value);
  if (Array.isArray(value)) return { type, length: value.length };
  const data = record(value);
  if (!data) return { type };
  const fields = dataFields.filter(field => Object.hasOwn(data, field)).map(field => [field, fieldType(data[field])]);
  return { type, fields: Object.fromEntries(fields), otherFieldCount: Object.keys(data).length - fields.length };
}

export function createOrderDiagnostic(input: {
  httpStatus?: number;
  body: unknown;
  elapsedMs: number;
  transportError?: CarrierTransportError['kind'];
  result: Pick<CarrierBookingResult, 'status' | 'errorCode'>;
}) {
  const body = record(input.body);
  return {
    event: 'GHN_CREATE_ORDER_RESPONSE',
    httpStatus: input.httpStatus ?? null,
    elapsedMs: input.elapsedMs,
    bodyType: fieldType(input.body),
    code: responseCode(body?.code),
    code_message: carrierCode(body?.code_message),
    code_message_value: safeMessage(body?.code_message_value),
    message: safeMessage(body?.message),
    data: dataShape(body?.data),
    transportError: input.transportError,
    bookingStatus: input.result.status,
    bookingErrorCode: input.result.errorCode,
  };
}
