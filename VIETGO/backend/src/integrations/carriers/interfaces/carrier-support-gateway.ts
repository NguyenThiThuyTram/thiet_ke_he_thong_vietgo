export interface NormalizedComplaint {
  complaintId: string;
  carrierTrackingCode: string;
  category: 'DELAYED' | 'LOST' | 'DAMAGED' | 'OTHER';
  description: string;
  idempotencyKey: string;
}

export interface SupportResult {
  status: 'SENT' | 'FAILED' | 'UNKNOWN';
  carrierTicketId: string | null;
  carrierReference: string | null;
  rawStatus: string | null;
}

export interface ManualForwardRecord {
  complaintId: string;
  actualChannel: string;
  reference: string | null;
  contactedAt: string;
}

export interface VerifiedSupportEvent {
  complaintId: string;
  carrierTicketId: string | null;
  rawStatus: string;
  occurredAt: string;
}

export interface CarrierSupportGateway {
  submitGHNTicket(input: NormalizedComplaint): Promise<SupportResult>;
  getGHNTicketDetail(carrierTicketId: string): Promise<SupportResult | null>;
  recordManualForward(input: ManualForwardRecord): Promise<void>;
  syncSupportResult(input: VerifiedSupportEvent): Promise<void>;
}
