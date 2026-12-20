export const ghnStatuses: Record<string, string> = {
  ready_to_pick: 'WAITING_PICKUP',
  picking: 'WAITING_PICKUP',
  picked: 'PICKED_UP',
  storing: 'IN_TRANSIT',
  sorting: 'IN_TRANSIT',
  transporting: 'IN_TRANSIT',
  delivering: 'OUT_FOR_DELIVERY',
  delivered: 'DELIVERED',
  delivery_fail: 'DELIVERY_FAILED',
  waiting_to_return: 'RETURNING',
  return: 'RETURNING',
  return_transporting: 'RETURNING',
  return_sorting: 'RETURNING',
  returning: 'RETURNING',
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

export function canUpdateStatus(current: string | null, next: string): boolean {
  if (!current || !Object.hasOwn(transitions, current)) return false;
  return current === next || transitions[current].includes(next);
}
