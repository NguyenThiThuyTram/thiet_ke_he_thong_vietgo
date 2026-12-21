import { Inject, Injectable, Optional } from '@nestjs/common';
import type { CarrierSupportGateway, SupportResult } from '../../../integrations/carriers/interfaces/carrier-support-gateway.js';
import { createHash, randomUUID } from 'node:crypto';
import { ApiException } from '../../../common/filters/api-exception.filter.js';
import type { AuthenticatedUser } from '../../../common/guards/jwt-auth.guard.js';
import { assertOwnedByUser } from '../../../common/utils/ownership.js';
import { canTransitionComplaintStatus } from '../domain/complaint-status.policy.js';
import type { AdminComplaintAction, ComplaintCategory, ComplaintStatus } from '../domain/complaint.types.js';
import { ComplaintRepository, historySelect, type ForwardingTicket } from '../infrastructure/complaint.repository.js';

const defaultSubjects: Record<ComplaintCategory, string> = {
  DELAYED: 'Giao hàng chậm', LOST: 'Thất lạc hàng hóa', DAMAGED: 'Hư hỏng hàng hóa', OTHER: 'Khiếu nại vận chuyển',
};

const nextStatus: Record<Exclude<AdminComplaintAction, 'ASSIGN'>, ComplaintStatus> = {
  START_REVIEW: 'IN_REVIEW', REQUEST_INFORMATION: 'WAITING_CUSTOMER',
  MARK_RESOLVED: 'RESOLVED', MARK_REJECTED: 'REJECTED', CLOSE: 'CLOSED',
};

const eventTypes: Record<AdminComplaintAction, string> = {
  ASSIGN: 'ASSIGNED', START_REVIEW: 'STATUS_CHANGED', REQUEST_INFORMATION: 'INFO_REQUESTED',
  MARK_RESOLVED: 'RESOLVED', MARK_REJECTED: 'REJECTED', CLOSE: 'CLOSED',
};

function assertHandler(ticket: ForwardingTicket, adminId: bigint) {
  if (!ticket.assigned_to_user_id) throw new ApiException(422, 'INVALID_COMPLAINT_TRANSITION', 'Cần phân công CSKH trước');
  if (ticket.assigned_to_user_id !== adminId) throw new ApiException(403, 'FORBIDDEN', 'Chỉ CSKH phụ trách được xử lý');
}

function duplicateKey() {
  return new ApiException(409, 'IDEMPOTENCY_KEY_CONFLICT', 'Idempotency-Key đã được sử dụng');
}

export function requireComplaint<T>(result: T | null): T {
  if (result === null) throw new ApiException(404, 'NOT_FOUND', 'Không tìm thấy khiếu nại');
  return result;
}

// Bind only a gateway with verified GHN Ticket capability. Booking credentials do not grant it.
export const complaintGateway = Symbol('GHN_TICKET_GATEWAY');

@Injectable()
export class ComplaintService {
  constructor(
    @Inject(ComplaintRepository) private readonly repository: ComplaintRepository,
    @Optional() @Inject(complaintGateway) private readonly gateway?: Pick<CarrierSupportGateway, 'submitGHNTicket'> & { readonly ticketPermissionVerified: boolean },
  ) {}

  async create(user: AuthenticatedUser, idempotencyKey: string, input: {
    shipmentId: bigint; category: ComplaintCategory; subject?: string; description: string;
  }) {
    const ownerId = BigInt(user.id);
    const subject = input.subject?.trim() || defaultSubjects[input.category];
    const description = input.description.trim();
    const shipment = await this.repository.findShipmentById(input.shipmentId);
    if ((!shipment || shipment.user_id !== ownerId) && await this.repository.hasIdempotencyKey(idempotencyKey)) throw duplicateKey();
    if (!shipment) throw new ApiException(404, 'NOT_FOUND', 'Không tìm thấy vận đơn');
    assertOwnedByUser(user, shipment.user_id);

    const carrier = shipment.relation_rate_id_carrier_id.relation_quote_attempt_id_carrier_id.relation_carrier_id.carrier_code;
    if (carrier !== 'GHN' && carrier !== 'GHTK') throw new Error('Unsupported complaint shipment carrier');

    for (let attempt = 0; attempt < 3; attempt++) {
      const result = await this.repository.create({
        ...input, description, subject, ownerId, idempotencyKey, complaintCode: `VG-C-${randomUUID()}`,
        forwardingMethod: carrier === 'GHN' ? 'GHN_API' : 'GHTK_MANUAL',
      });
      if (result.kind === 'created') return { created: true, ticket: result.ticket };
      const existing = await this.repository.findByIdempotencyKey(idempotencyKey, ownerId);
      if (existing) {
        if (existing.shipment_id !== input.shipmentId || existing.category !== input.category
          || existing.subject !== subject || existing.description !== description) throw duplicateKey();
        return { created: false, ticket: existing };
      }
      if (result.key === 'idempotencyKey') throw duplicateKey();
      if (result.key === 'unknown') throw new Error('Unidentified complaint unique constraint');
    }
    throw new Error('Could not allocate a unique complaint code');
  }

  listForUser(ownerId: bigint, page: { page?: number; pageSize?: number; q?: string; status?: ComplaintStatus }) {
    return this.repository.listForUser(ownerId, page);
  }

  listForAdmin(query: { page?: number; pageSize?: number; q?: string; status?: ComplaintStatus }) {
    return this.repository.listForAdmin(query);
  }

  async detail(complaintId: bigint, user: AuthenticatedUser) {
    return requireComplaint(await (user.role === 'ADMIN'
      ? this.repository.findDetailForAdmin(complaintId)
      : this.repository.findDetailForUser(complaintId, BigInt(user.id))));
  }

  async addCustomerUpdate(complaintId: bigint, ownerId: bigint, message: string) {
    return requireComplaint(await this.repository.withLockedTicket(complaintId, ownerId, async (tx, ticket) => {
      if (ticket.status !== 'WAITING_CUSTOMER') {
        throw new ApiException(422, 'BUSINESS_RULE_VIOLATION', 'Ticket chưa ở trạng thái chờ bổ sung');
      }
      const last = await tx.complaintHistory.findFirst({
        where: { complaint_id: complaintId, event_type: { in: ['INFO_REQUESTED', 'CUSTOMER_UPDATE'] } },
        orderBy: { history_id: 'desc' }, select: historySelect,
      });
      if (last?.event_type === 'CUSTOMER_UPDATE' && last.message === message) return last;
      await tx.complaintTickets.update({ where: { complaint_id: complaintId }, data: { updated_at: new Date() } });
      return tx.complaintHistory.create({
        data: {
          complaint_id: complaintId, actor_user_id: ownerId, actor_type: 'CUSTOMER',
          event_type: 'CUSTOMER_UPDATE', message,
        },
        select: historySelect,
      });
    }));
  }

  // Resolve the current result by audit sequence, never by a timestamp supplied by the client.
  async decideResolution(complaintId: bigint, ownerId: bigint, resolutionId: bigint,
    decision: 'CONFIRM' | 'REOPEN', reason?: string) {
    return requireComplaint(await this.repository.withLockedTicket(complaintId, ownerId, async (tx, ticket) => {
      const reopen = decision === 'REOPEN';
      if (reopen && !reason?.trim()) throw new ApiException(400, 'VALIDATION_ERROR', 'Cần nêu lý do tiếp tục xử lý');
      const latest = await tx.complaintHistory.findFirst({
        where: { complaint_id: complaintId, event_type: { in: ['RESOLVED', 'SHOP_CONFIRMED', 'SHOP_REOPENED'] } },
        orderBy: { history_id: 'desc' },
      });
      if (ticket.status !== 'RESOLVED' || latest?.event_type !== 'RESOLVED' || latest.history_id !== resolutionId
        || (reopen && !canTransitionComplaintStatus(ticket.status, 'IN_REVIEW'))) {
        throw new ApiException(409, 'CONFLICT', 'Kết quả đã thay đổi hoặc Shop đã phản hồi');
      }
      const now = new Date();
      await tx.complaintTickets.update({ where: { complaint_id: complaintId }, data: {
        updated_at: now, ...(reopen ? { status: 'IN_REVIEW', resolved_at: null } : {}),
      } });
      await tx.complaintHistory.create({ data: {
        complaint_id: complaintId, actor_user_id: ownerId, actor_type: 'CUSTOMER',
        event_type: reopen ? 'SHOP_REOPENED' : 'SHOP_CONFIRMED', occurred_at: now,
        from_status: reopen ? 'RESOLVED' : null, to_status: reopen ? 'IN_REVIEW' : null,
        message: reopen ? reason!.trim() : null, event_metadata: { resolution_id: String(resolutionId) },
      } });
      return this.repository.readDetailInTransaction(tx, complaintId);
    }));
  }

  async act(complaintId: bigint, adminId: bigint, input: {
    action: AdminComplaintAction; startReview?: boolean; assignedToUserId?: bigint; message?: string; completed?: boolean; resolutionId?: bigint;
  }) {
    return requireComplaint(await this.repository.withLockedTicket(complaintId, undefined, async (tx, ticket) => {
      const { action, assignedToUserId } = input;
      const message = input.message?.trim();
      const accepting = action === 'ASSIGN' && input.startReview;
      if (input.startReview && (!accepting || ticket.status !== 'OPEN')) {
        throw new ApiException(422, 'INVALID_COMPLAINT_TRANSITION', 'Chỉ tiếp nhận khiếu nại mới');
      }
      const status = action === 'ASSIGN' ? (accepting ? 'IN_REVIEW' : null) : nextStatus[action];
      if (ticket.status === 'CLOSED' || ticket.forwarding_status === 'PENDING'
        || (status !== null && !canTransitionComplaintStatus(ticket.status, status))) {
        throw new ApiException(422, 'INVALID_COMPLAINT_TRANSITION', 'Không thể chuyển trạng thái khiếu nại');
      }
      if (action !== 'ASSIGN' && ticket.status !== 'CLOSED') assertHandler(ticket, adminId);
      if ((ticket.status === 'RESOLVED' && action !== 'CLOSE' && action !== 'ASSIGN')
        || (ticket.forwarding_status === 'UNKNOWN' && action !== 'ASSIGN')) {
        throw new ApiException(422, 'INVALID_COMPLAINT_TRANSITION', 'Cần xác minh kết quả hiện tại');
      }
      if (action === 'ASSIGN') {
        if (ticket.assigned_to_user_id !== null || !assignedToUserId) {
          throw new ApiException(409, 'CONFLICT', 'Đã phân công hoặc thiếu người phụ trách');
        }
        const assignee = assignedToUserId === undefined ? null : await tx.users.findUnique({
          where: { user_id: assignedToUserId }, select: { role: true },
        });
        if (assignee?.role !== 'ADMIN') throw new ApiException(400, 'VALIDATION_ERROR', 'Người được phân công phải là ADMIN');
      }
      if (action === 'CLOSE') {
        const result = await tx.complaintHistory.findFirst({
          where: { complaint_id: complaintId, event_type: 'RESOLVED' }, orderBy: { history_id: 'desc' },
        });
        const confirmed = result && result.history_id === input.resolutionId && await tx.complaintHistory.findFirst({
          where: { complaint_id: complaintId, actor_type: 'CUSTOMER', actor_user_id: ticket.created_by_user_id,
            event_type: 'SHOP_CONFIRMED', history_id: { gt: result.history_id },
            event_metadata: { path: ['resolution_id'], equals: String(result.history_id) } },
        });
        if (!confirmed || input.completed !== true || !message) {
          throw new ApiException(422, 'INVALID_COMPLAINT_TRANSITION', 'Cần Shop xác nhận kết quả mới nhất, xác nhận hoàn tất và ghi chú đóng');
        }
      }
      if (action === 'REQUEST_INFORMATION' && !message) {
        throw new ApiException(400, 'VALIDATION_ERROR', 'Cần nêu thông tin hoặc chứng từ phải bổ sung');
      }
      let resume = false;
      if (ticket.status === 'WAITING_CUSTOMER' && status === 'IN_REVIEW') {
        const request = await tx.complaintHistory.findFirst({
          where: { complaint_id: complaintId, to_status: 'WAITING_CUSTOMER' }, orderBy: { history_id: 'desc' },
        });
        resume = request?.from_status === 'WAITING_CARRIER' && ticket.forwarding_status === 'SENT';
        const supplement = request && await tx.complaintHistory.findFirst({ where: {
          complaint_id: complaintId, history_id: { gt: request.history_id }, actor_type: 'CUSTOMER',
          event_type: { in: ['CUSTOMER_UPDATE', 'EVIDENCE_ADDED'] },
        } });
        if (!supplement) throw new ApiException(422, 'INVALID_COMPLAINT_TRANSITION', 'Chưa có bổ sung từ Shop');
      }
      // Review of a supplement can resume an already confirmed send without contacting the carrier again.
      if (resume && !ticket.last_forwarded_at) {
        throw new ApiException(422, 'INVALID_COMPLAINT_TRANSITION', 'Thiếu xác nhận lần chuyển trước');
      }
      const isOutcome = status === 'RESOLVED' || status === 'REJECTED';
      const needsResponse = ticket.status === 'WAITING_CARRIER' || (isOutcome && ticket.forwarding_status === 'SENT');
      const resumed = needsResponse ? await tx.complaintHistory.findFirst({
        where: { complaint_id: complaintId, event_type: 'CARRIER_WAIT_RESUMED' },
        orderBy: { history_id: 'desc' }, select: { occurred_at: true, history_id: true },
      }) : null;
      const response = needsResponse && ticket.forwarding_status === 'SENT' && ticket.last_forwarded_at ? await tx.complaintHistory.findFirst({
        where: {
          complaint_id: complaintId, event_type: 'CARRIER_RESPONSE',
          history_id: resumed ? { gt: resumed.history_id } : undefined,
          occurred_at: { gte: resumed && resumed.occurred_at > ticket.last_forwarded_at ? resumed.occurred_at : ticket.last_forwarded_at, lte: new Date() },
        },
        orderBy: [{ occurred_at: 'desc' }, { history_id: 'desc' }], select: { history_id: true, event_metadata: true },
      }) : null;
      const interim = (response?.event_metadata as { sufficient?: boolean } | null)?.sufficient === false;
      if ((needsResponse && (!response || interim)) || (isOutcome && !message)) {
        throw new ApiException(422, 'INVALID_COMPLAINT_TRANSITION', 'Cần phản hồi hãng đã xác minh và căn cứ kết luận');
      }
      const now = new Date();
      await tx.complaintTickets.update({
        where: { complaint_id: complaintId },
        data: {
          status: status ?? undefined, assigned_to_user_id: action === 'ASSIGN' ? assignedToUserId : undefined,
          updated_at: now, resolved_at: status === 'RESOLVED' ? now : undefined,
          closed_at: status === 'CLOSED' ? now : undefined,
        },
      });
      await tx.complaintHistory.create({ data: {
        complaint_id: complaintId, actor_user_id: adminId, actor_type: 'ADMIN',
        event_type: accepting ? 'ACCEPTED_ASSIGNED' : eventTypes[action], from_status: status === null ? null : ticket.status, to_status: status,
        message, occurred_at: now,
        event_metadata: action === 'CLOSE' ? { completed: true, resolution_id: String(input.resolutionId) }
          : action === 'ASSIGN' ? { assigned_to_user_id: String(assignedToUserId) } : response ? { carrier_response_history_id: response.history_id.toString() } : undefined,
      } });
      if (resume) {
        await tx.complaintTickets.update({ where: { complaint_id: complaintId }, data: { status: 'WAITING_CARRIER' } });
        await tx.complaintHistory.create({ data: {
          complaint_id: complaintId, actor_user_id: adminId, actor_type: 'ADMIN', event_type: 'CARRIER_WAIT_RESUMED',
          from_status: 'IN_REVIEW', to_status: 'WAITING_CARRIER', occurred_at: now,
        } });
      }
      if (action === 'MARK_REJECTED') {
        await tx.complaintTickets.update({ where: { complaint_id: complaintId }, data: {
          status: 'CLOSED', closed_at: now, updated_at: now,
        } });
        await tx.complaintHistory.create({ data: {
          complaint_id: complaintId, actor_user_id: adminId, actor_type: 'ADMIN',
          event_type: 'CLOSED', from_status: 'REJECTED', to_status: 'CLOSED', occurred_at: now,
        } });
      }
      return this.repository.readDetailInTransaction(tx, complaintId);
    }));
  }

  apiForwarding(ticket: Omit<ForwardingTicket, 'last_forwarded_at'>) {
    const shipment = ticket.relation_shipment_id;
    const quote = shipment.relation_rate_id_carrier_id.relation_quote_attempt_id_carrier_id;
    const code = shipment.carrier_tracking_code?.trim();
    const reasons: string[] = [];
    if (quote.relation_carrier_id.carrier_code !== 'GHN' || ticket.forwarding_method !== 'GHN_API') {
      return { available: false, reasons: ['Chỉ hỗ trợ API cho vận đơn GHN.'] };
    }
    if (!this.gateway?.ticketPermissionVerified) reasons.push('Chưa kết nối hoặc chưa xác minh quyền GHN Ticket API.');
    if (quote.is_mock || /DEMO/i.test(shipment.vietgo_tracking_code) || /^(DEMO|TEST)[-_]/i.test(code ?? '')) {
      reasons.push('Không gửi vận đơn mô phỏng đến GHN.');
    } else if (shipment.booking_status !== 'SUCCESS' || !code || code.length > 32 || /\s/.test(code)) {
      reasons.push('Cần vận đơn tạo thành công có mã GHN hợp lệ.');
    }
    if (ticket.status !== 'IN_REVIEW') reasons.push('Chỉ chuyển khi đang xem xét.');
    if (!['NOT_SENT', 'FAILED'].includes(ticket.forwarding_status) || ticket.carrier_ticket_id) {
      reasons.push(ticket.forwarding_status === 'UNKNOWN' ? 'Cần xác minh lần chuyển trước.' : 'Đã gửi hoặc đang chuyển tiếp.');
    }
    if ([...ticket.description].length > 2000) reasons.push('Mô tả vượt giới hạn 2.000 ký tự của GHN.');
    return { available: reasons.length === 0, reasons };
  }

  async forward(complaintId: bigint, adminId: bigint) {
    const gateway = this.gateway;
    const claim = requireComplaint(await this.repository.withLockedTicket(complaintId, undefined, async (tx, ticket) => {
      assertHandler(ticket, adminId);
      if (ticket.forwarding_status === 'PENDING') {
        throw new ApiException(409, 'FORWARDING_ALREADY_IN_PROGRESS', 'Đang chuyển tiếp');
      }
      const eligibility = this.apiForwarding(ticket);
      const code = ticket.relation_shipment_id.carrier_tracking_code?.trim();
      if (!gateway || !eligibility.available || !code) {
        throw new ApiException(422, 'FORWARDING_NOT_ALLOWED', eligibility.reasons.join(' '));
      }
      const now = new Date();
      await tx.complaintTickets.update({ where: { complaint_id: complaintId }, data: {
        forwarding_status: 'PENDING', updated_at: now,
      } });
      await tx.complaintHistory.create({ data: {
        complaint_id: complaintId, actor_user_id: adminId, actor_type: 'ADMIN', event_type: 'FORWARD_PENDING',
        message: ticket.description, occurred_at: now, event_metadata: { actual_forwarding_channel: 'GHN_API' },
      } });
      return { gateway, input: { complaintId: String(complaintId), carrierTrackingCode: code,
        category: ticket.category as ComplaintCategory, description: ticket.description, idempotencyKey: ticket.complaint_code } };
    }));

    // Release the row lock before the external call. A lost response must never trigger a resend.
    let result: SupportResult;
    try {
      result = await claim.gateway.submitGHNTicket(claim.input);
    } catch {
      result = { status: 'UNKNOWN', carrierTicketId: null, carrierReference: null, rawStatus: null };
    }
    const id = result.carrierTicketId?.trim();
    const sent = result.status === 'SENT' && !!id && id.length <= 100;
    const outcome = sent ? 'SENT' : result.status === 'FAILED' ? 'FAILED' : 'UNKNOWN';
    const detail = requireComplaint(await this.repository.withLockedTicket(complaintId, undefined, async (tx, ticket) => {
      if (ticket.forwarding_status !== 'PENDING') throw new ApiException(409, 'FORWARDING_ALREADY_IN_PROGRESS', 'Kết quả đã thay đổi');
      const now = new Date();
      await tx.complaintTickets.update({ where: { complaint_id: complaintId }, data: {
        forwarding_status: outcome, updated_at: now, status: sent ? 'WAITING_CARRIER' : undefined,
        last_forwarded_at: sent ? now : undefined, carrier_ticket_id: sent ? id : undefined,
      } });
      await tx.complaintHistory.create({ data: {
        complaint_id: complaintId, actor_user_id: adminId, actor_type: 'ADMIN', occurred_at: now,
        event_type: sent ? 'FORWARDED' : 'FORWARD_' + outcome, message: ticket.description,
        from_status: sent ? 'IN_REVIEW' : null, to_status: sent ? 'WAITING_CARRIER' : null,
        event_metadata: { actual_forwarding_channel: 'GHN_API', reference: result.carrierReference,
          carrier_ticket_id: sent ? id : null, error_code: sent ? null : 'CARRIER_ERROR' },
      } });
      return this.repository.readDetailInTransaction(tx, complaintId);
    }));
    if (outcome === 'FAILED') throw new ApiException(502, 'CARRIER_ERROR', 'Hãng từ chối chuyển tiếp');
    return detail;
  }

  async recordManualForward(complaintId: bigint, adminId: bigint, input: {
    outcome: 'SENT' | 'FAILED' | 'UNKNOWN'; verification?: boolean; channel: string; reference?: string; message: string; contactedAt: Date;
  }) {
    return requireComplaint(await this.repository.withLockedTicket(complaintId, undefined, async (tx, ticket) => {
      assertHandler(ticket, adminId);
      if (input.contactedAt < ticket.created_at || input.contactedAt > new Date()) {
        throw new ApiException(400, 'VALIDATION_ERROR', 'Thời điểm liên hệ phải từ lúc tạo ticket đến hiện tại');
      }
      const { outcome, contactedAt } = input;
      if (!input.verification && input.channel.trim().toUpperCase() === 'GHN_API') {
        throw new ApiException(400, 'VALIDATION_ERROR', 'Cần ghi đúng kênh hỗ trợ bên ngoài VietGo');
      }
      const verifying = ticket.forwarding_status === 'UNKNOWN';
      if (ticket.status !== 'IN_REVIEW' || !['NOT_SENT', 'FAILED', 'UNKNOWN'].includes(ticket.forwarding_status)
        || verifying !== Boolean(input.verification) || (!verifying && outcome === 'SENT')) {
        throw new ApiException(409, 'CONFLICT', 'Kiểm tra lại trạng thái chuyển tiếp. Chỉ xác minh khi chưa rõ kết quả');
      }
      // A stale form or replay must not become a new attempt after a failure.
      const previous = await tx.complaintHistory.findFirst({
        where: { complaint_id: complaintId, event_type: { in: ['FORWARD_FAILED', 'FORWARD_UNKNOWN', 'FORWARD_UNCONFIRMED'] } },
        orderBy: { history_id: 'desc' }, select: { event_type: true, occurred_at: true },
      });
      if (verifying && outcome === 'UNKNOWN' && previous?.event_type === 'FORWARD_UNCONFIRMED') {
        throw new ApiException(409, 'CONFLICT', 'Đã ghi nhận chưa xác định kết quả');
      }
      if (previous && contactedAt <= previous.occurred_at) {
        throw new ApiException(409, 'CONFLICT', 'Thời điểm liên hệ phải sau lần ghi nhận trước');
      }
      const original = verifying ? await tx.complaintHistory.findFirst({
        where: { complaint_id: complaintId, event_type: 'FORWARD_UNKNOWN' },
        orderBy: { history_id: 'desc' },
      }) : null;
      const record = original?.event_metadata as { actual_forwarding_channel?: string; reference?: string; outcome?: string } | null;
      const channel = record?.actual_forwarding_channel || input.channel;
      const viaApi = record?.actual_forwarding_channel === 'GHN_API' && !record.outcome;
      const sent = outcome === 'SENT';
      await tx.complaintTickets.update({ where: { complaint_id: complaintId }, data: {
        status: sent ? 'WAITING_CARRIER' : undefined, forwarding_status: outcome,
        last_forwarded_at: sent ? contactedAt : undefined, updated_at: new Date(),
      } });
      await tx.complaintHistory.create({ data: {
        complaint_id: complaintId, actor_user_id: adminId, actor_type: 'ADMIN',
        event_type: sent ? (viaApi ? 'FORWARDED' : 'FORWARDED_MANUAL') : verifying && outcome === 'UNKNOWN' ? 'FORWARD_UNCONFIRMED' : 'FORWARD_' + outcome,
        from_status: sent ? 'IN_REVIEW' : null, to_status: sent ? 'WAITING_CARRIER' : null,
        message: input.message, occurred_at: contactedAt,
        event_metadata: { actual_forwarding_channel: channel, contacted_at: (original?.occurred_at ?? contactedAt).toISOString(),
          reference: input.reference || record?.reference || null, outcome, verification: verifying },
      } });
      return this.repository.readDetailInTransaction(tx, complaintId);
    }));
  }

  async recordCarrierUpdate(complaintId: bigint, adminId: bigint, input: {
    message: string; source: string; reference?: string; occurredAt: Date; sufficient: boolean;
  }) {
    const reference = input.reference || null;
    const key = createHash('sha256').update(JSON.stringify([input.source, reference, input.occurredAt, input.message])).digest('hex');
    return requireComplaint(await this.repository.withLockedTicket(complaintId, undefined, async (tx, ticket) => {
      assertHandler(ticket, adminId);
      if (ticket.status !== 'WAITING_CARRIER' || ticket.forwarding_status !== 'SENT' || !ticket.last_forwarded_at
        || input.occurredAt < ticket.last_forwarded_at || input.occurredAt > new Date()) {
        throw new ApiException(400, 'VALIDATION_ERROR', 'Phản hồi phải thuộc lần chuyển hãng hiện tại và không ở tương lai');
      }
      const lastWait = await tx.complaintHistory.findFirst({
        where: { complaint_id: complaintId, event_type: 'CARRIER_WAIT_RESUMED' }, orderBy: { history_id: 'desc' },
      });
      if (lastWait && input.occurredAt < lastWait.occurred_at) {
        throw new ApiException(400, 'VALIDATION_ERROR', 'Thời điểm phản hồi phải sau lần tiếp tục chờ hãng');
      }
      const latest = await tx.complaintHistory.findFirst({
        where: { complaint_id: complaintId, event_type: 'CARRIER_RESPONSE',
          history_id: lastWait ? { gt: lastWait.history_id } : undefined },
        orderBy: [{ occurred_at: 'desc' }, { history_id: 'desc' }],
      });
      if (latest && (input.occurredAt < latest.occurred_at ||
        (latest.event_metadata as { sufficient?: boolean } | null)?.sufficient !== false)) {
        throw new ApiException(409, 'CONFLICT', 'Phản hồi hãng đã được ghi nhận');
      }
      const existing = await tx.complaintHistory.findFirst({
        where: { complaint_id: complaintId, event_type: 'CARRIER_RESPONSE', event_metadata: { path: ['dedup_key'], equals: key } },
        select: { history_id: true },
      });
      if (existing) throw new ApiException(409, 'CONFLICT', 'Phản hồi hãng đã được ghi nhận');
      await tx.complaintTickets.update({ where: { complaint_id: complaintId }, data: { updated_at: new Date() } });
      return tx.complaintHistory.create({
        data: {
          complaint_id: complaintId, actor_user_id: adminId, actor_type: 'CARRIER',
          event_type: 'CARRIER_RESPONSE', message: input.message, occurred_at: input.occurredAt,
          event_metadata: { sufficient: input.sufficient, source: input.source, reference, dedup_key: key },
        },
        select: historySelect,
      });
    }));
  }
}
