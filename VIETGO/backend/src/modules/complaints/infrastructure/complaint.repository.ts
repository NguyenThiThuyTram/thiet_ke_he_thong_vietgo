import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '../../../../generated/prisma/client.js';
import { PrismaService } from '../../../database/prisma.service.js';
import type { ComplaintCategory, ComplaintStatus, ForwardingMethod } from '../domain/complaint.types.js';

const ticketSelect = {
  updated_at: true,
  relation_shipment_id: { select: { vietgo_tracking_code: true } },
  relation_assigned_to_user_id: { select: { full_name: true } },
  complaint_id: true,
  shipment_id: true,
  created_by_user_id: true,
  complaint_code: true,
  category: true,
  subject: true,
  description: true,
  status: true,
  forwarding_method: true,
  forwarding_status: true,
  carrier_ticket_id: true,
  assigned_to_user_id: true,
  created_at: true,
} satisfies Prisma.ComplaintTicketsSelect;

export const historySelect = {
  history_id: true,
  actor_type: true,
  actor_user_id: true,
  event_type: true,
  from_status: true,
  to_status: true,
  message: true,
  event_metadata: true,
  occurred_at: true,
} satisfies Prisma.ComplaintHistorySelect;

export const evidenceSelect = {
  evidence_id: true,
  file_name: true,
  mime_type: true,
  file_size_bytes: true,
  evidence_note: true,
  uploaded_at: true,
} satisfies Prisma.ComplaintEvidenceSelect;

// Fetch the same eligibility inputs for the Admin view and the locked POST.
const forwardingShipment = { select: {
  vietgo_tracking_code: true, carrier_tracking_code: true, booking_status: true,
  relation_rate_id_carrier_id: { select: {
    relation_quote_attempt_id_carrier_id: { select: {
      is_mock: true, relation_carrier_id: { select: { carrier_code: true } },
    } },
  } },
} };

const detailSelect = {
  ...ticketSelect, relation_shipment_id: forwardingShipment,
  complaint_history_complaint_id: {
    orderBy: [{ occurred_at: 'asc' }, { history_id: 'asc' }],
    select: historySelect,
  },
  complaint_evidence_complaint_id: {
    orderBy: [{ uploaded_at: 'asc' }, { evidence_id: 'asc' }],
    select: evidenceSelect,
  },
} satisfies Prisma.ComplaintTicketsSelect;

export type ForwardingTicket = Prisma.ComplaintTicketsGetPayload<{ select: typeof lockedTicketSelect }>;

const lockedTicketSelect = { ...ticketSelect, relation_shipment_id: forwardingShipment, last_forwarded_at: true } satisfies Prisma.ComplaintTicketsSelect;

interface ComplaintPageOptions {
  q?: string;
  status?: ComplaintStatus;
  page?: number;
  pageSize?: number;
}

interface CreateComplaintInput {
  shipmentId: bigint;
  ownerId: bigint;
  complaintCode: string;
  idempotencyKey: string;
  category: ComplaintCategory;
  subject: string;
  description: string;
  forwardingMethod: ForwardingMethod;
}

type CreateComplaintResult =
  | { kind: 'created'; ticket: Prisma.ComplaintTicketsGetPayload<{ select: typeof ticketSelect }> }
  | { kind: 'unique-conflict'; key: 'idempotencyKey' | 'complaintCode' | 'unknown' };

@Injectable()
export class ComplaintRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  findShipmentById(shipmentId: bigint) {
    return this.prisma.shipments.findUnique({
      where: { shipment_id: shipmentId },
      select: {
        shipment_id: true,
        user_id: true,
        relation_rate_id_carrier_id: {
          select: {
            relation_quote_attempt_id_carrier_id: {
              select: {
                relation_carrier_id: {
                  select: { carrier_id: true, carrier_code: true, carrier_name: true },
                },
              },
            },
          },
        },
      },
    });
  }

  findById(complaintId: bigint, ownerId?: bigint) {
    return this.prisma.complaintTickets.findUnique({
      where: { complaint_id: complaintId, ...(ownerId === undefined ? {} : ownedBy(ownerId)) },
      select: ticketSelect,
    });
  }

  findByIdempotencyKey(idempotencyKey: string, ownerId: bigint) {
    return this.prisma.complaintTickets.findUnique({
      where: { idempotency_key: idempotencyKey, ...ownedBy(ownerId) },
      select: ticketSelect,
    });
  }

  hasIdempotencyKey(idempotencyKey: string) {
    return this.prisma.complaintTickets.count({ where: { idempotency_key: idempotencyKey } });
  }

  listForUser(ownerId: bigint, options: ComplaintPageOptions = {}) {
    return this.list({ ...ownedBy(ownerId), ...(options.status && { status: options.status }) }, options);
  }

  listForAdmin({ status, ...options }: ComplaintPageOptions & { status?: ComplaintStatus } = {}) {
    return this.list(status === undefined ? {} : { status }, options);
  }

  findDetailForUser(complaintId: bigint, ownerId: bigint) {
    return this.prisma.complaintTickets.findUnique({
      where: { complaint_id: complaintId, ...ownedBy(ownerId) },
      select: detailSelect,
    });
  }

  findDetailForAdmin(complaintId: bigint) {
    return this.prisma.complaintTickets.findUnique({
      where: { complaint_id: complaintId },
      select: detailSelect,
    });
  }

  findAssigneeById(userId: bigint) {
    return this.prisma.users.findUnique({
      where: { user_id: userId },
      select: { user_id: true, role: true },
    });
  }

  findEvidence(complaintId: bigint, evidenceId: bigint, ownerId?: bigint) {
    return this.prisma.complaintEvidence.findFirst({
      where: {
        evidence_id: evidenceId,
        complaint_id: complaintId,
        relation_complaint_id: ownerId === undefined ? undefined : ownedBy(ownerId),
      },
      select: { ...evidenceSelect, storage_key: true, checksum_sha256: true },
    });
  }

  // Serialize mutations of one ticket, including history-only updates and the evidence count.
  withLockedTicket<T>(complaintId: bigint, ownerId: bigint | undefined, run: (
    tx: Prisma.TransactionClient,
    ticket: Prisma.ComplaintTicketsGetPayload<{ select: typeof lockedTicketSelect }>,
  ) => Promise<T>) {
    return this.prisma.$transaction(async (tx) => {
      const scope = ownerId === undefined ? Prisma.empty : Prisma.sql`
        AND c.created_by_user_id = ${ownerId}
        AND EXISTS (SELECT 1 FROM shipments s WHERE s.shipment_id = c.shipment_id AND s.user_id = ${ownerId})`;
      const rows = await tx.$queryRaw<{ complaint_id: bigint }[]>`
        SELECT c.complaint_id FROM complaint_tickets c
        WHERE c.complaint_id = ${complaintId} ${scope} FOR UPDATE OF c`;
      if (!rows.length) return null;
      const ticket = await tx.complaintTickets.findUniqueOrThrow({ where: { complaint_id: complaintId }, select: lockedTicketSelect });
      return run(tx, ticket);
    });
  }

  readDetailInTransaction(tx: Prisma.TransactionClient, complaintId: bigint) {
    return tx.complaintTickets.findUniqueOrThrow({ where: { complaint_id: complaintId }, select: detailSelect });
  }

  async create(input: CreateComplaintInput): Promise<CreateComplaintResult> {
    try {
      // Prisma commits the nested ticket and CREATED history as one write transaction.
      const ticket = await this.prisma.complaintTickets.create({
        data: {
          relation_shipment_id: { connect: { shipment_id: input.shipmentId, user_id: input.ownerId } },
          relation_created_by_user_id: { connect: { user_id: input.ownerId } },
          complaint_code: input.complaintCode,
          idempotency_key: input.idempotencyKey,
          category: input.category,
          subject: input.subject,
          description: input.description,
          status: 'OPEN',
          forwarding_method: input.forwardingMethod,
          forwarding_status: 'NOT_SENT',
          complaint_history_complaint_id: {
            create: {
              actor_user_id: input.ownerId,
              actor_type: 'CUSTOMER',
              event_type: 'CREATED',
              from_status: null,
              to_status: 'OPEN',
            },
          },
        },
        select: ticketSelect,
      });
      return { kind: 'created', ticket };
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
      return { kind: 'unique-conflict', key: uniqueKey(error) };
    }
  }

  private async list(where: Prisma.ComplaintTicketsWhereInput, { page = 1, pageSize = 20, q }: ComplaintPageOptions) {
    if (q) {
      const match = { contains: q.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const };
      where.OR = [{ complaint_code: match }, { subject: match }, { relation_shipment_id: { vietgo_tracking_code: match } }];
    }
    const skip = (page - 1) * pageSize;
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isInteger(pageSize)
        || pageSize < 1 || pageSize > 100 || !Number.isSafeInteger(skip)) {
      throw new RangeError('Invalid complaint pagination');
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.complaintTickets.findMany({
        where,
        select: ticketSelect,
        orderBy: [{ created_at: 'desc' }, { complaint_id: 'desc' }],
        skip,
        take: pageSize,
      }),
      this.prisma.complaintTickets.count({ where }),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });

    return { items, page, pageSize, total };
  }
}

function ownedBy(ownerId: bigint) {
  return { created_by_user_id: ownerId, relation_shipment_id: { user_id: ownerId } };
}

function uniqueKey(error: Prisma.PrismaClientKnownRequestError) {
  // The pg adapter can report a named index instead of Prisma's field list.
  const adapterError = error.meta?.driverAdapterError as { cause?: { constraint?: { index?: string; fields?: string[] } } } | undefined;
  const constraint = adapterError?.cause?.constraint;
  const target = constraint?.index ?? constraint?.fields ?? error.meta?.target;
  const field = Array.isArray(target) && target.length === 1 ? target[0] : target;

  if (field === 'idempotency_key' || field === 'complaint_tickets_idempotency_key_key') return 'idempotencyKey';
  if (field === 'complaint_code' || field === 'complaint_tickets_complaint_code_key') return 'complaintCode';
  return 'unknown';
}
