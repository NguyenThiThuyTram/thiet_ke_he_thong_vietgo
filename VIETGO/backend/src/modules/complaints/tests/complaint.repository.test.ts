import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { Prisma } from '../../../../generated/prisma/client.js';
import type { PrismaService } from '../../../database/prisma.service.js';
import { ComplaintRepository } from '../infrastructure/complaint.repository.js';

const ownerScope = { created_by_user_id: -2n, relation_shipment_id: { user_id: -2n } };
const createdAt = new Date('2026-12-09T09:40:00Z');
const ticket = {
  complaint_id: -81n,
  shipment_id: -41n,
  created_by_user_id: -2n,
  complaint_code: 'VG-C-81',
  category: 'DELAYED',
  subject: 'Giao hàng chậm',
  description: 'Đơn hàng chậm giao',
  status: 'OPEN',
  forwarding_method: 'GHN_API',
  forwarding_status: 'NOT_SENT',
  carrier_ticket_id: null,
  assigned_to_user_id: null,
  created_at: createdAt,
};
const createInput = {
  shipmentId: -41n,
  ownerId: -2n,
  complaintCode: 'VG-C-81',
  idempotencyKey: 'complaint-request-81',
  category: 'DELAYED',
  subject: 'Giao hàng chậm',
  description: 'Đơn hàng chậm giao',
  forwardingMethod: 'GHN_API',
} as const;

function setup() {
  const prisma = {
    shipments: { findUnique: mock.fn(async (_args: Prisma.ShipmentsFindUniqueArgs): Promise<unknown> => null) },
    users: { findUnique: mock.fn(async (_args: Prisma.UsersFindUniqueArgs): Promise<unknown> => null) },
    complaintTickets: {
      findUnique: mock.fn(async (_args: Prisma.ComplaintTicketsFindUniqueArgs): Promise<unknown> => null),
      findMany: mock.fn(async (_args: Prisma.ComplaintTicketsFindManyArgs) => [ticket]),
      count: mock.fn(async (_args: Prisma.ComplaintTicketsCountArgs) => 1),
      create: mock.fn(async (_args: Prisma.ComplaintTicketsCreateArgs) => ticket),
    },
    $transaction: mock.fn(async (queries: Promise<unknown>[], _options: object) => Promise.all(queries)),
  };
  return { prisma, repository: new ComplaintRepository(prisma as unknown as PrismaService) };
}

test('Looks up a negative shipment ID and selects the carrier from the shipment rate relationship', async () => {
  const { prisma, repository } = setup();
  const shipment = {
    shipment_id: -41n,
    user_id: -2n,
    relation_rate_id_carrier_id: {
      relation_quote_attempt_id_carrier_id: {
        relation_carrier_id: { carrier_id: -9n, carrier_code: 'GHN', carrier_name: 'Giao Hàng Nhanh' },
      },
    },
  };
  prisma.shipments.findUnique.mock.mockImplementationOnce(async () => shipment);

  assert.deepEqual(await repository.findShipmentById(-41n), shipment);
  assert.deepEqual(prisma.shipments.findUnique.mock.calls[0].arguments[0], {
    where: { shipment_id: -41n },
    select: {
      shipment_id: true,
      user_id: true,
      relation_rate_id_carrier_id: {
        select: {
          relation_quote_attempt_id_carrier_id: {
            select: { relation_carrier_id: { select: { carrier_id: true, carrier_code: true, carrier_name: true } } },
          },
        },
      },
    },
  });
});

test('Looks up a ticket by ID and selects only ID and role for a potential assignee', async () => {
  const { prisma, repository } = setup();
  prisma.complaintTickets.findUnique.mock.mockImplementationOnce(async () => ticket);
  prisma.users.findUnique.mock.mockImplementationOnce(async () => ({ user_id: -3n, role: 'ADMIN' }));

  assert.deepEqual(await repository.findById(-81n), ticket);
  assert.deepEqual(prisma.complaintTickets.findUnique.mock.calls[0].arguments[0].where, { complaint_id: -81n });
  assert.deepEqual(await repository.findAssigneeById(-3n), { user_id: -3n, role: 'ADMIN' });
  assert.deepEqual(prisma.users.findUnique.mock.calls[0].arguments[0], {
    where: { user_id: -3n }, select: { user_id: true, role: true },
  });
});

test('Scopes idempotency lookup to the owner even when another account supplies the same key', async () => {
  const { prisma, repository } = setup();
  prisma.complaintTickets.findUnique.mock.mockImplementation(async ({ where }) => (
    where.idempotency_key === createInput.idempotencyKey
    && where.created_by_user_id === ticket.created_by_user_id
    && where.relation_shipment_id && 'user_id' in where.relation_shipment_id
    && where.relation_shipment_id.user_id === ticket.created_by_user_id ? ticket : null
  ));

  assert.deepEqual(await repository.findByIdempotencyKey(createInput.idempotencyKey, -2n), ticket);
  assert.equal(await repository.findByIdempotencyKey(createInput.idempotencyKey, -99n), null);
  assert.deepEqual(prisma.complaintTickets.findUnique.mock.calls[0].arguments[0].where, {
    idempotency_key: createInput.idempotencyKey, ...ownerScope,
  });
});

test('Lists USER tickets in owner scope with default pagination and deterministic ordering', async () => {
  const { prisma, repository } = setup();

  assert.deepEqual(await repository.listForUser(-2n), { items: [ticket], page: 1, pageSize: 20, total: 1 });
  const [query] = prisma.complaintTickets.findMany.mock.calls[0].arguments;
  assert.deepEqual(query.where, ownerScope);
  assert.deepEqual(prisma.complaintTickets.count.mock.calls[0].arguments[0].where, ownerScope);
  assert.deepEqual(query.orderBy, [{ created_at: 'desc' }, { complaint_id: 'desc' }]);
  assert.equal(query.skip, 0);
  assert.equal(query.take, 20);
  assert.equal(prisma.$transaction.mock.calls[0].arguments[0].length, 2);
  assert.deepEqual(prisma.$transaction.mock.calls[0].arguments[1], { isolationLevel: 'RepeatableRead' });
});

test('Lists ADMIN tickets with optional status and permits a page size of 100', async () => {
  const { prisma, repository } = setup();

  await repository.listForAdmin();
  assert.deepEqual(prisma.complaintTickets.findMany.mock.calls[0].arguments[0].where, {});
  assert.deepEqual(await repository.listForAdmin({ status: 'OPEN', page: 3, pageSize: 100 }), {
    items: [ticket], page: 3, pageSize: 100, total: 1,
  });
  const [query] = prisma.complaintTickets.findMany.mock.calls[1].arguments;
  assert.deepEqual(query.where, { status: 'OPEN' });
  assert.deepEqual(prisma.complaintTickets.count.mock.calls[1].arguments[0].where, { status: 'OPEN' });
  assert.equal(query.skip, 200);
  assert.equal(query.take, 100);
});

test('Rejects invalid pagination before querying Prisma', async () => {
  const { prisma, repository } = setup();
  for (const options of [{ page: 0 }, { page: 1.5 }, { page: Number.MAX_SAFE_INTEGER }, { pageSize: 0 }, { pageSize: 101 }]) {
    await assert.rejects(repository.listForUser(-2n, options), RangeError);
  }
  assert.equal(prisma.complaintTickets.findMany.mock.callCount(), 0);
  assert.equal(prisma.complaintTickets.count.mock.callCount(), 0);
});

test('Reads ticket detail and ordered history and evidence metadata in the correct scope', async () => {
  const { prisma, repository } = setup();
  const detail = {
    ...ticket,
    complaint_history_complaint_id: [{
      history_id: -11n, actor_type: 'CUSTOMER', actor_user_id: -2n, event_type: 'CREATED',
      from_status: null, to_status: 'OPEN', message: null, event_metadata: null, occurred_at: createdAt,
    }],
    complaint_evidence_complaint_id: [{
      evidence_id: -12n, file_name: 'claim.pdf', mime_type: 'application/pdf',
      file_size_bytes: 500n, evidence_note: null, uploaded_at: createdAt,
    }],
  };
  prisma.complaintTickets.findUnique.mock.mockImplementationOnce(async () => detail);
  assert.deepEqual(await repository.findDetailForUser(-81n, -2n), detail);
  assert.equal(await repository.findDetailForUser(-81n, -99n), null);
  prisma.complaintTickets.findUnique.mock.mockImplementationOnce(async () => detail);
  assert.deepEqual(await repository.findDetailForAdmin(-81n), detail);

  const [[ownedQuery], [otherQuery], [adminQuery]] = prisma.complaintTickets.findUnique.mock.calls.map(({ arguments: args }) => args);
  assert.deepEqual(ownedQuery.where, { complaint_id: -81n, ...ownerScope });
  assert.deepEqual(otherQuery.where, { complaint_id: -81n, created_by_user_id: -99n, relation_shipment_id: { user_id: -99n } });
  assert.deepEqual(adminQuery.where, { complaint_id: -81n });
  assert.deepEqual(ownedQuery.select?.complaint_evidence_complaint_id, {
    orderBy: [{ uploaded_at: 'asc' }, { evidence_id: 'asc' }],
    select: { evidence_id: true, file_name: true, mime_type: true, file_size_bytes: true, evidence_note: true, uploaded_at: true },
  });
  const history = ownedQuery.select?.complaint_history_complaint_id;
  assert.ok(history && typeof history === 'object');
  assert.deepEqual(history.orderBy, [{ occurred_at: 'asc' }, { history_id: 'asc' }]);
});

test('Creates OPEN + NOT_SENT and CREATED in one nested write without writing evidence, shipment, or COD', async () => {
  const { prisma, repository } = setup();

  assert.deepEqual(await repository.create(createInput), { kind: 'created', ticket });
  assert.equal(prisma.complaintTickets.create.mock.callCount(), 1);
  assert.deepEqual(prisma.complaintTickets.create.mock.calls[0].arguments[0].data, {
    relation_shipment_id: { connect: { shipment_id: -41n, user_id: -2n } },
    relation_created_by_user_id: { connect: { user_id: -2n } },
    complaint_code: 'VG-C-81',
    idempotency_key: 'complaint-request-81',
    category: 'DELAYED',
    subject: 'Giao hàng chậm',
    description: 'Đơn hàng chậm giao',
    status: 'OPEN',
    forwarding_method: 'GHN_API',
    forwarding_status: 'NOT_SENT',
    complaint_history_complaint_id: {
      create: { actor_user_id: -2n, actor_type: 'CUSTOMER', event_type: 'CREATED', from_status: null, to_status: 'OPEN' },
    },
  });
  assert.equal(prisma.shipments.findUnique.mock.callCount(), 0);
  assert.equal(prisma.complaintTickets.findUnique.mock.callCount(), 0);
});

test('Returns the unique-conflict kind without returning any ticket or probing the unscoped key', async () => {
  const { prisma, repository } = setup();
  const conflicts = [
    { meta: { driverAdapterError: { cause: { constraint: { index: 'complaint_tickets_idempotency_key_key' } } } }, key: 'idempotencyKey' },
    { meta: { target: ['complaint_code'] }, key: 'complaintCode' },
    { meta: undefined, key: 'unknown' },
  ];

  for (const { meta, key } of conflicts) {
    prisma.complaintTickets.create.mock.mockImplementationOnce(async () => {
      throw new Prisma.PrismaClientKnownRequestError('Unique constraint violation', { code: 'P2002', clientVersion: 'test', meta });
    });
    assert.deepEqual(await repository.create(createInput), { kind: 'unique-conflict', key });
  }
  assert.equal(prisma.complaintTickets.findUnique.mock.callCount(), 0);
});

test('Propagates a nested write failure without a second write or a success result', async () => {
  const { prisma, repository } = setup();
  const failure = new Prisma.PrismaClientKnownRequestError('History insert failed', { code: 'P2003', clientVersion: 'test' });
  prisma.complaintTickets.create.mock.mockImplementationOnce(async () => { throw failure; });

  await assert.rejects(repository.create(createInput), (error) => error === failure);
  assert.equal(prisma.complaintTickets.create.mock.callCount(), 1);
});
