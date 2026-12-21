import type { ComplaintStatus, ForwardingStatus } from './complaint.types.js';

const complaintTransitions: TransitionTable<ComplaintStatus> = {
  OPEN: ['IN_REVIEW'],
  IN_REVIEW: ['WAITING_CUSTOMER', 'WAITING_CARRIER', 'RESOLVED', 'REJECTED'],
  WAITING_CUSTOMER: ['IN_REVIEW'],
  WAITING_CARRIER: ['WAITING_CUSTOMER', 'RESOLVED', 'REJECTED', 'IN_REVIEW'],
  RESOLVED: ['CLOSED', 'IN_REVIEW'],
  REJECTED: ['IN_REVIEW', 'CLOSED'],
  CLOSED: [],
};

const forwardingTransitions: TransitionTable<ForwardingStatus> = {
  // GHN API persists PENDING first. Manual forwarding can record an outcome directly.
  NOT_SENT: ['PENDING', 'SENT', 'UNKNOWN', 'FAILED'],
  PENDING: ['SENT', 'UNKNOWN', 'FAILED'],
  SENT: [],
  // Verification can confirm acceptance or establish failure before another attempt.
  UNKNOWN: ['SENT', 'FAILED'],
  FAILED: ['PENDING', 'SENT', 'UNKNOWN'],
};

type TransitionTable<Status extends string> = Readonly<Record<Status, readonly Status[]>>;

/** The application checks authorization, confirmed forwarding, final results and completion. */
export function canTransitionComplaintStatus(from: unknown, to: unknown): boolean {
  return allowsTransition(complaintTransitions, from, to);
}

/** The application checks the channel, claim, outcome evidence and verified retry eligibility. */
export function canTransitionForwardingStatus(from: unknown, to: unknown): boolean {
  return allowsTransition(forwardingTransitions, from, to);
}

function allowsTransition<Status extends string>(
  transitions: TransitionTable<Status>,
  from: unknown,
  to: unknown,
): boolean {
  if (typeof from !== 'string' || !Object.hasOwn(transitions, from)) return false;

  return transitions[from as Status].some((status) => status === to);
}
