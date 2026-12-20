import type { ComplaintRepository } from '../infrastructure/complaint.repository.js';

type Ticket = NonNullable<Awaited<ReturnType<ComplaintRepository['findById']>>>;
type Detail = NonNullable<Awaited<ReturnType<ComplaintRepository['findDetailForAdmin']>>>;

export function complaintDto(ticket: Ticket) {
  return {
    id: ticket.complaint_id.toString(), code: ticket.complaint_code, shipmentId: ticket.shipment_id.toString(),
    category: ticket.category, subject: ticket.subject, description: ticket.description, status: ticket.status,
    forwardingMethod: ticket.forwarding_method, forwardingStatus: ticket.forwarding_status,
    carrierTicketId: ticket.carrier_ticket_id, assignedToUserId: ticket.assigned_to_user_id?.toString() ?? null,
    updatedAt: ticket.updated_at.toISOString(), assignedToName: ticket.relation_assigned_to_user_id?.full_name ?? null,
    vietgoTrackingCode: ticket.relation_shipment_id.vietgo_tracking_code,
    createdAt: ticket.created_at.toISOString(),
  };
}

export function historyDto(history: Detail['complaint_history_complaint_id'][number]) {
  const meta = history.event_metadata;
  const channel = meta && typeof meta === 'object' && !Array.isArray(meta) ? meta.actual_forwarding_channel : null;
  return {
    verification: !!(meta && typeof meta === 'object' && !Array.isArray(meta) && meta.verification === true),
    id: history.history_id.toString(), actorType: history.actor_type, actorUserId: history.actor_user_id?.toString() ?? null,
    eventType: history.event_type, fromStatus: history.from_status, toStatus: history.to_status, message: history.message,
    occurredAt: history.occurred_at.toISOString(), actualForwardingChannel: typeof channel === 'string' ? channel : null,
  };
}

export function evidenceDto(evidence: Detail['complaint_evidence_complaint_id'][number]) {
  return {
    id: evidence.evidence_id.toString(), fileName: evidence.file_name, mimeType: evidence.mime_type,
    fileSizeBytes: evidence.file_size_bytes.toString(), note: evidence.evidence_note, uploadedAt: evidence.uploaded_at.toISOString(),
  };
}

export function complaintDetailDto(detail: Detail) {
  return {
    ticket: complaintDto(detail), history: detail.complaint_history_complaint_id.map(historyDto),
    evidence: detail.complaint_evidence_complaint_id.map(evidenceDto),
  };
}
