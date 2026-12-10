export type ComplaintStatus =
  | 'OPEN'
  | 'IN_REVIEW'
  | 'WAITING_CUSTOMER'
  | 'WAITING_CARRIER'
  | 'RESOLVED'
  | 'REJECTED'
  | 'CLOSED';

export type ForwardingStatus = 'NOT_SENT' | 'PENDING' | 'SENT' | 'UNKNOWN' | 'FAILED';

export type ComplaintCategory = 'DELAYED' | 'LOST' | 'DAMAGED' | 'OTHER';

/** Planned method. The actual channel is recorded in complaint history. */
export type ForwardingMethod = 'GHN_API' | 'GHTK_MANUAL';

/** Values of the OpenAPI AdminComplaintAction.action field. */
export type AdminComplaintAction =
  | 'ASSIGN'
  | 'START_REVIEW'
  | 'REQUEST_INFORMATION'
  | 'MARK_RESOLVED'
  | 'MARK_REJECTED'
  | 'CLOSE';
