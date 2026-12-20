import type { BookingApiDiagnostic } from '../../../integrations/carriers/interfaces/carrier-adapter.js';

export type VerificationMethod = 'CARRIER_LOOKUP' | 'MANUAL_EVIDENCE';
export type VerificationStatus = 'CONFIRMED_CREATED' | 'CONFIRMED_NOT_CREATED' | 'UNRESOLVED';

export interface VerificationEntry {
  method: VerificationMethod;
  adminUserId: string;
  verifiedAt: string;
  source: string;
  evidence: string;
  carrierReference: string | null;
  carrierTrackingCode?: string | null;
  result: VerificationStatus;
}

interface BookingAudit {
  kind: 'vietgo.booking-audit';
  version: 1;
  occurrenceId?: string | null;
  originalError: string | null;
  apiDiagnostic?: BookingApiDiagnostic;
  verifications: VerificationEntry[];
}

export function readBookingAudit(value: string | null): BookingAudit {
  if (value !== null) {
    try {
      const audit = JSON.parse(value) as Partial<BookingAudit> | null;
      if (audit?.kind === 'vietgo.booking-audit' && audit.version === 1 && Array.isArray(audit.verifications)
        && (audit.originalError === null || typeof audit.originalError === 'string')
        && (audit.occurrenceId === undefined || audit.occurrenceId === null || /^-?[0-9]+$/.test(audit.occurrenceId))) {
        return audit as BookingAudit;
      }
    } catch {
      // Before G03 this column held plain carrier errors.
    }
  }
  return { kind: 'vietgo.booking-audit', version: 1, originalError: value, verifications: [] };
}

export function initialBookingAudit(occurrenceId: bigint | undefined): string {
  return JSON.stringify({ kind: 'vietgo.booking-audit', version: 1, occurrenceId: occurrenceId?.toString() ?? null, originalError: null, verifications: [] } satisfies BookingAudit);
}

export function recordBookingError(previous: string | null, error: string, apiDiagnostic?: BookingApiDiagnostic): string {
  const audit = readBookingAudit(previous);
  return JSON.stringify({ ...audit, originalError: audit.originalError ?? error, apiDiagnostic: audit.apiDiagnostic ?? apiDiagnostic });
}

export function publicBookingApiDiagnostic(value: string | null): BookingApiDiagnostic | undefined {
  const diagnostic = readBookingAudit(value).apiDiagnostic;
  const status = (code: unknown) => typeof code === 'number' && Number.isInteger(code) && code >= 100 && code <= 599 ? code : null;
  const httpStatus = status(diagnostic?.httpStatus);
  const responseCode = status(diagnostic?.responseCode);
  if (httpStatus !== null || responseCode !== null) return { httpStatus, responseCode };
}

export function appendVerification(previous: string | null, entry: VerificationEntry): string {
  const audit = readBookingAudit(previous);
  return JSON.stringify({ ...audit, verifications: [...audit.verifications, entry] });
}
