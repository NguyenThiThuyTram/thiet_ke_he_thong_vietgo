import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { ApiException } from '../../../common/filters/api-exception.filter.js';
import type { AuthenticatedUser } from '../../../common/guards/jwt-auth.guard.js';
import { assertOwnedByUser } from '../../../common/utils/ownership.js';
import { canTransitionComplaintStatus } from '../domain/complaint-status.policy.js';
import type { AdminComplaintAction, ComplaintCategory, ComplaintStatus } from '../domain/complaint.types.js';
import { ComplaintRepository, historySelect } from '../infrastructure/complaint.repository.js';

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

function duplicateKey() {
  return new ApiException(409, 'IDEMPOTENCY_KEY_CONFLICT', 'Idempotency-Key đã được sử dụng');
}

export function requireComplaint<T>(result: T | null): T {
  if (result === null) throw new ApiException(404, 'NOT_FOUND', 'Không tìm thấy khiếu nại');
  return result;
}

@Injectable()
export class ComplaintService {
  constructor(@Inject(ComplaintRepository) private readonly repository: ComplaintRepository) {}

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

  listForUser(ownerId: bigint, page: { page?: number; pageSize?: number }) {
    return this.repository.listForUser(ownerId, page);
  }

  listForAdmin(query: { page?: number; pageSize?: number; status?: ComplaintStatus }) {
    return this.repository.listForAdmin(query);
  }

  async detail(complaintId: bigint, user: AuthenticatedUser) {
    return requireComplaint(await (user.role === 'ADMIN'
      ? this.repository.findDetailForAdmin(complaintId)
      : this.repository.findDetailForUser(complaintId, BigInt(user.id))));
  }

  async addCustomerUpdate(complaintId: bigint, ownerId: bigint, message: string) {
    return requireComplaint(await this.repository.withLockedTicket(complaintId, ownerId, (tx, ticket) => {
      if (ticket.status !== 'WAITING_CUSTOMER') {
        throw new ApiException(422, 'BUSINESS_RULE_VIOLATION', 'Ticket chưa ở trạng thái chờ bổ sung');
      }
      return tx.complaintHistory.create({
        data: {
          complaint_id: complaintId, actor_user_id: ownerId, actor_type: 'CUSTOMER',
          event_type: 'CUSTOMER_UPDATE', message,
        },
        select: historySelect,
      });
    }));
  }

  async act(complaintId: bigint, adminId: bigint, input: {
    action: AdminComplaintAction; assignedToUserId?: bigint; message?: string;
  }) {
    return requireComplaint(await this.repository.withLockedTicket(complaintId, undefined, async (tx, ticket) => {
      const { action, assignedToUserId, message } = input;
      const status = action === 'ASSIGN' ? null : nextStatus[action];
      if (status !== null && !canTransitionComplaintStatus(ticket.status, status)) {
        throw new ApiException(422, 'INVALID_COMPLAINT_TRANSITION', 'Không thể chuyển trạng thái khiếu nại');
      }
      if (action === 'ASSIGN') {
        const assignee = assignedToUserId === undefined ? null : await tx.users.findUnique({
          where: { user_id: assignedToUserId }, select: { role: true },
        });
        if (assignee?.role !== 'ADMIN') throw new ApiException(400, 'VALIDATION_ERROR', 'Người được phân công phải là ADMIN');
      }
      if (action === 'REQUEST_INFORMATION' && !message) {
        throw new ApiException(400, 'VALIDATION_ERROR', 'Cần nêu thông tin hoặc chứng từ phải bổ sung');
      }
      const isOutcome = status === 'RESOLVED' || status === 'REJECTED';
      const response = isOutcome && ticket.forwarding_status === 'SENT' ? await tx.complaintHistory.findFirst({
        where: {
          complaint_id: complaintId, event_type: 'CARRIER_RESPONSE',
          occurred_at: ticket.last_forwarded_at ? { gte: ticket.last_forwarded_at } : undefined,
        },
        orderBy: [{ occurred_at: 'desc' }, { history_id: 'desc' }], select: { history_id: true },
      }) : null;
      if (isOutcome && (!response || !message)) {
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
        event_type: eventTypes[action], from_status: status === null ? null : ticket.status, to_status: status,
        message, occurred_at: now,
        event_metadata: response ? { carrier_response_history_id: response.history_id.toString() } : undefined,
      } });
      return this.repository.readDetailInTransaction(tx, complaintId);
    }));
  }

  async recordManualForward(complaintId: bigint, adminId: bigint, input: {
    channel: string; reference?: string; message: string; contactedAt: Date;
  }) {
    return requireComplaint(await this.repository.withLockedTicket(complaintId, undefined, async (tx, ticket) => {
      if (ticket.status !== 'IN_REVIEW' || !['NOT_SENT', 'FAILED'].includes(ticket.forwarding_status)) {
        throw new ApiException(422, 'FORWARDING_NOT_ALLOWED', 'Ticket phải đang xử lý và chưa được chuyển hãng');
      }
      await tx.complaintTickets.update({ where: { complaint_id: complaintId }, data: {
        status: 'WAITING_CARRIER', forwarding_status: 'SENT', last_forwarded_at: input.contactedAt, updated_at: new Date(),
      } });
      await tx.complaintHistory.create({ data: {
        complaint_id: complaintId, actor_user_id: adminId, actor_type: 'ADMIN', event_type: 'FORWARDED_MANUAL',
        from_status: 'IN_REVIEW', to_status: 'WAITING_CARRIER', message: input.message, occurred_at: input.contactedAt,
        event_metadata: { actual_forwarding_channel: input.channel, reference: input.reference || null },
      } });
      return this.repository.readDetailInTransaction(tx, complaintId);
    }));
  }

  async recordCarrierUpdate(complaintId: bigint, adminId: bigint, input: {
    message: string; source: string; reference?: string; occurredAt: Date;
  }) {
    const reference = input.reference || null;
    const key = createHash('sha256').update(JSON.stringify([input.source, reference, input.occurredAt, input.message])).digest('hex');
    return requireComplaint(await this.repository.withLockedTicket(complaintId, undefined, async (tx) => {
      const existing = await tx.complaintHistory.findFirst({
        where: { complaint_id: complaintId, event_type: 'CARRIER_RESPONSE', event_metadata: { path: ['dedup_key'], equals: key } },
        select: { history_id: true },
      });
      if (existing) throw new ApiException(409, 'CONFLICT', 'Phản hồi hãng đã được ghi nhận');
      return tx.complaintHistory.create({
        data: {
          complaint_id: complaintId, actor_user_id: adminId, actor_type: 'CARRIER',
          event_type: 'CARRIER_RESPONSE', message: input.message, occurred_at: input.occurredAt,
          event_metadata: { source: input.source, reference, dedup_key: key },
        },
        select: historySelect,
      });
    }));
  }
}
