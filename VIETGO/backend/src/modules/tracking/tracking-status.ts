export const ghnStatuses: Record<string, string> = {
  ready_to_pick: 'WAITING_PICKUP',
  picking: 'WAITING_PICKUP',
  money_collect_picking: 'WAITING_PICKUP',
  picked: 'PICKED_UP',
  storing: 'IN_TRANSIT',
  sorting: 'IN_TRANSIT',
  transporting: 'IN_TRANSIT',
  delivering: 'OUT_FOR_DELIVERY',
  money_collect_delivering: 'OUT_FOR_DELIVERY',
  delivered: 'DELIVERED',
  delivery_fail: 'DELIVERY_FAILED',
  waiting_to_return: 'RETURNING',
  return: 'RETURNING',
  return_transporting: 'RETURNING',
  return_sorting: 'RETURNING',
  returning: 'RETURNING',
  return_fail: 'RETURNING',
  returned: 'RETURNED',
  cancel: 'CANCELLED',
  exception: 'NEEDS_ATTENTION',
  lost: 'NEEDS_ATTENTION',
  damage: 'NEEDS_ATTENTION',
};

const transitions: Record<string, readonly string[]> = {
  WAITING_PICKUP: ['PICKED_UP', 'CANCELLED'],
  PICKED_UP: ['IN_TRANSIT'],
  IN_TRANSIT: ['OUT_FOR_DELIVERY', 'RETURNING', 'NEEDS_ATTENTION'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'DELIVERY_FAILED'],
  DELIVERY_FAILED: ['REDELIVERY', 'RETURNING'],
  REDELIVERY: ['OUT_FOR_DELIVERY'],
  RETURNING: ['RETURNED'],
  NEEDS_ATTENTION: ['IN_TRANSIT'],
  DELIVERED: [],
  RETURNED: [],
  CANCELLED: [],
};

export const trackingStatuses = Object.keys(transitions);

export function nextStatuses(current: string | null): readonly string[] {
  return current && Object.hasOwn(transitions, current) ? transitions[current] : [];
}

export function mapGhnStatus(raw: string): string | null {
  return Object.hasOwn(ghnStatuses, raw) ? ghnStatuses[raw] : null;
}

// Financial and shipper notifications do not change the shipment status.
const ghtkStatuses: Record<string, string> = {
  '-1': 'CANCELLED', '1': 'WAITING_PICKUP', '2': 'WAITING_PICKUP',
  '3': 'PICKED_UP', '4': 'OUT_FOR_DELIVERY', '5': 'DELIVERED',
  '7': 'NEEDS_ATTENTION', '8': 'WAITING_PICKUP', '9': 'DELIVERY_FAILED',
  '10': 'IN_TRANSIT', '12': 'WAITING_PICKUP', '13': 'NEEDS_ATTENTION',
  '20': 'RETURNING', '21': 'RETURNED',
};
const ghtkInformational = new Set(['6', '11', '123', '127', '128', '45', '49', '410']);
export function mapGhtkStatus(raw: string): string | null {
  return Object.hasOwn(ghtkStatuses, raw) ? ghtkStatuses[raw] : null;
}
export function isGhtkInformational(raw: string): boolean {
  return ghtkInformational.has(raw);
}

export function canUpdateStatus(current: string | null, next: string): boolean {
  if (!current || !Object.hasOwn(transitions, current)) return false;
  return current === next || transitions[current].includes(next);
}
