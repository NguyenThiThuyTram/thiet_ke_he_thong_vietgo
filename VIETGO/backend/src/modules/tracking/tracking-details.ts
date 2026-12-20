import { ApiException } from '../../common/filters/api-exception.filter.js';

const fields: Record<string, readonly string[]> = {
  WAITING_PICKUP: [], PICKED_UP: ['location'], IN_TRANSIT: ['location'],
  OUT_FOR_DELIVERY: ['courierName', 'courierPhone', 'location'], DELIVERED: ['recipientName'],
  DELIVERY_FAILED: ['reason', 'location'], REDELIVERY: ['reason'], RETURNING: ['reason', 'location'],
  RETURNED: ['location'], NEEDS_ATTENTION: ['reason', 'location'], CANCELLED: ['reason'],
};

export function trackingDetails(status: string, input: unknown, requireFields = true): Record<string, string> {
  const allowed = fields[status] ?? [];
  const invalid = () => new ApiException(400, 'VALIDATION_ERROR', 'Thông tin trạng thái không hợp lệ');
  if (input != null && (typeof input !== 'object' || Array.isArray(input))) throw invalid();
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(input ?? {})) {
    if (!allowed.includes(key) || typeof value !== 'string' || value.length > (key === 'reason' ? 300 : 120)) throw invalid();
    if (value.trim()) result[key] = value.trim();
  }
  if (result.courierPhone && !/^(?:\+84|0)[1-9]\d{8}$/.test(result.courierPhone)) throw invalid();
  if (requireFields && status === 'OUT_FOR_DELIVERY' && (!result.courierName || !result.courierPhone)) throw invalid();
  if (requireFields && ['DELIVERY_FAILED', 'RETURNING', 'NEEDS_ATTENTION', 'CANCELLED'].includes(status) && !result.reason) throw invalid();
  return result;
}
