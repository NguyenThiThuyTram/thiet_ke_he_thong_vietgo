import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canTransitionComplaintStatus,
  canTransitionForwardingStatus,
} from '../domain/complaint-status.policy.js';
import type { ComplaintStatus, ForwardingStatus } from '../domain/complaint.types.js';

const expectedComplaintTransitions: Record<ComplaintStatus, readonly ComplaintStatus[]> = {
  OPEN: ['IN_REVIEW'],
  IN_REVIEW: ['WAITING_CARRIER', 'WAITING_CUSTOMER', 'RESOLVED', 'REJECTED'],
  WAITING_CUSTOMER: ['IN_REVIEW'],
  WAITING_CARRIER: ['RESOLVED', 'REJECTED', 'WAITING_CUSTOMER', 'IN_REVIEW'],
  RESOLVED: ['CLOSED', 'IN_REVIEW'],
  REJECTED: ['IN_REVIEW', 'CLOSED'],
  CLOSED: [],
};

const expectedForwardingTransitions: Record<ForwardingStatus, readonly ForwardingStatus[]> = {
  NOT_SENT: ['PENDING', 'SENT', 'FAILED', 'UNKNOWN'],
  PENDING: ['SENT', 'FAILED', 'UNKNOWN'],
  SENT: [],
  UNKNOWN: ['SENT', 'FAILED'],
  FAILED: ['PENDING', 'SENT', 'UNKNOWN'],
};

for (const [from, allowed] of Object.entries(expectedComplaintTransitions)) {
  test(`Complaint: transitions from ${from}`, () => {
    for (const to of Object.keys(expectedComplaintTransitions)) {
      assert.equal(canTransitionComplaintStatus(from, to), allowed.some((status) => status === to), `${from} -> ${to}`);
    }
  });
}

for (const [from, allowed] of Object.entries(expectedForwardingTransitions)) {
  test(`Forwarding: transitions from ${from}`, () => {
    for (const to of Object.keys(expectedForwardingTransitions)) {
      assert.equal(canTransitionForwardingStatus(from, to), allowed.some((status) => status === to), `${from} -> ${to}`);
    }
  });
}

test('Rejects unrecognized values as either source or destination', () => {
  const invalidStatuses = [undefined, null, '', 'unrecognized', 'constructor', '__proto__', 0, {}];

  for (const status of invalidStatuses) {
    assert.equal(canTransitionComplaintStatus(status, 'IN_REVIEW'), false);
    assert.equal(canTransitionComplaintStatus('OPEN', status), false);
    assert.equal(canTransitionForwardingStatus(status, 'SENT'), false);
    assert.equal(canTransitionForwardingStatus('PENDING', status), false);
  }
});

test('Keeps complaint and forwarding states distinct', () => {
  assert.equal(canTransitionComplaintStatus('IN_REVIEW', 'SENT'), false);
  assert.equal(canTransitionComplaintStatus('UNKNOWN', 'WAITING_CARRIER'), false);
  assert.equal(canTransitionForwardingStatus('PENDING', 'REJECTED'), false);
  assert.equal(canTransitionForwardingStatus('IN_REVIEW', 'SENT'), false);
});

test('UC-06 A1 and SEQ-03: missing information returns to review before waiting on the carrier', () => {
  assert.equal(canTransitionComplaintStatus('WAITING_CARRIER', 'WAITING_CUSTOMER'), true);
  assert.equal(canTransitionComplaintStatus('WAITING_CUSTOMER', 'WAITING_CARRIER'), false);
  assert.equal(canTransitionComplaintStatus('WAITING_CUSTOMER', 'IN_REVIEW'), true);
  assert.equal(canTransitionComplaintStatus('IN_REVIEW', 'WAITING_CARRIER'), true);
});

test('UC-06 E4/E5: a refusal or timeout during forwarding does not resolve or reject the complaint', () => {
  assert.equal(canTransitionForwardingStatus('PENDING', 'FAILED'), true);
  assert.equal(canTransitionForwardingStatus('PENDING', 'UNKNOWN'), true);
  assert.equal(canTransitionComplaintStatus('IN_REVIEW', 'RESOLVED'), true);
  assert.equal(canTransitionComplaintStatus('IN_REVIEW', 'REJECTED'), true);
  assert.equal(canTransitionComplaintStatus('IN_REVIEW', 'CLOSED'), false);
});

test('WF-03 verification: UNKNOWN cannot retry until there is a definitive forwarding failure', () => {
  assert.equal(canTransitionForwardingStatus('UNKNOWN', 'PENDING'), false);
  assert.equal(canTransitionForwardingStatus('UNKNOWN', 'SENT'), true);
  assert.equal(canTransitionForwardingStatus('UNKNOWN', 'FAILED'), true);
  assert.equal(canTransitionForwardingStatus('FAILED', 'PENDING'), true);
});
