import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appendVerification, initialBookingAudit, publicBookingApiDiagnostic, readBookingAudit, recordBookingError, type VerificationEntry } from '../domain/booking-audit.js';
import { carrierCallError, normalizeCarrierBooking } from '../domain/booking-result.js';
import { CarrierTransportError } from '../../../integrations/carriers/carrier-http.client.js';

test('audit upgrades both a plain error and null without losing earlier verification results', () => {
  const first: VerificationEntry = { method: 'CARRIER_LOOKUP', adminUserId: '-13', verifiedAt: '2026-12-11T08:00:00Z',
    source: 'GHN', evidence: 'Chưa có kết quả', carrierReference: 'REF1', result: 'UNRESOLVED' };
  const second: VerificationEntry = { ...first, method: 'MANUAL_EVIDENCE', evidence: 'Hãng xác nhận chưa tạo', result: 'CONFIRMED_NOT_CREATED' };
  for (const initial of [null, 'Lỗi cũ', '{"unknownOldFormat":true}']) {
    const audit = readBookingAudit(appendVerification(appendVerification(initial, first), second));
    assert.equal(audit.originalError, initial);
    assert.deepEqual(audit.verifications, [first, second]);
  }
  const updated = recordBookingError(recordBookingError(initialBookingAudit(42n), 'Timeout'), 'Lỗi ghi sau timeout');
  assert.deepEqual(readBookingAudit(updated), { kind: 'vietgo.booking-audit', version: 1, occurrenceId: '42', originalError: 'Timeout', verifications: [] });
});

test('carrier outcomes only confirm SUCCESS with a code and retain fees only when valid', () => {
  const result = { status: 'SUCCESS' as const, carrierTrackingCode: null, carrierReference: 'ref',
    confirmedShippingFeeVnd: '9007199254740993', confirmedTotalFeeVnd: '9223372036854775808', rawStatus: null, errorCode: null };
  assert.equal(normalizeCarrierBooking(result).status, 'UNKNOWN');
  assert.equal(normalizeCarrierBooking({ ...result, status: 'FAILED', carrierTrackingCode: 'contradictory' }).status, 'UNKNOWN');
  assert.equal(normalizeCarrierBooking({ ...result, status: 'FAILED' }).status, 'FAILED');
  const valid = normalizeCarrierBooking({ ...result, carrierTrackingCode: 'OK' });
  assert.equal(valid.status, 'SUCCESS');
  assert.equal(valid.shippingFee, 9007199254740993n);
  assert.equal(valid.totalFee, null);
  assert.equal(carrierCallError(new CarrierTransportError('TIMEOUT')).status, 'UNKNOWN');
  assert.equal(carrierCallError(new Error('private exception')).errorCode, 'BOOKING_INTERNAL_ERROR');
});

test('only the numeric carrier diagnostic is public, including for older booking records', () => {
  const audit = recordBookingError(initialBookingAudit(undefined), 'private audit note', { httpStatus: 502, responseCode: null });
  assert.deepEqual(publicBookingApiDiagnostic(audit), { httpStatus: 502, responseCode: null });
  assert.equal(publicBookingApiDiagnostic('legacy failure'), undefined);
  const unsafe = JSON.stringify({ ...readBookingAudit(audit), apiDiagnostic: { httpStatus: 'private header', responseCode: 400, payload: 'private value' } });
  assert.deepEqual(publicBookingApiDiagnostic(unsafe), { httpStatus: null, responseCode: 400 });
});
