export function ghnIsoEta(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const date = new Date(value);
  if (!(date.getTime() > 0) || date.getUTCFullYear() > 9999) return null;
  // Date.parse can roll an invalid calendar date into the next month.
  const day = value.slice(0, 10);
  if (new Date(`${day}T00:00:00Z`).getUTCDate() !== Number(day.slice(-2))) return null;
  return date.toISOString();
}

export function ghnLeadtimeEta(data: Record<string, unknown>): string | null {
  if (typeof data.leadtime === 'number' && Number.isSafeInteger(data.leadtime) && data.leadtime > 0) {
    const date = new Date(data.leadtime * 1000);
    if (date.getTime() > Date.now() && date.getUTCFullYear() <= 9999) return date.toISOString();
  }
  const range = data.leadtime_order;
  const latest = range && typeof range === 'object' && 'to_estimate_date' in range ? ghnIsoEta(range.to_estimate_date) : null;
  return latest && Date.parse(latest) > Date.now() ? latest : null;
}
