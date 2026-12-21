import 'reflect-metadata';
import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { ComplaintService } from '../application/complaint.service.js';
import { maxEvidenceBytes, validateEvidence } from '../application/evidence.service.js';
import type { ComplaintRepository } from '../infrastructure/complaint.repository.js';
import { CreateComplaintDto, AdminComplaintQuery } from '../presentation/complaint.dto.js';
import { ContractPipe, dbId } from '../../../common/pipes/contract-validation.js';
import { complaintDetailDto } from '../presentation/complaint.mapper.js';

test('Validates and normalizes DTOs and accepts signed PostgreSQL bigint boundaries', async () => {
  const body = new ContractPipe(CreateComplaintDto);
  const query = new ContractPipe(AdminComplaintQuery);
  const dto = await body.transform({ shipmentId: '-11', category: 'OTHER', description: '  a  ' }, { type: 'body' });
  assert.equal(dto.description, 'a');
  await assert.rejects(body.transform({ shipmentId: '-11', category: 'OTHER', description: ' ' }, { type: 'body' }));
  await assert.rejects(body.transform({ shipmentId: '-11', category: 'OTHER', description: 'a', status: 'CLOSED' }, { type: 'body' }));
  assert.equal((await query.transform({ pageSize: '100' }, { type: 'query' })).pageSize, 100);
  await assert.rejects(query.transform({ status: 'SENT' }, { type: 'query' }));
  assert.equal(dbId('-9223372036854775808'), -(2n ** 63n));
  assert.equal(dbId('0009223372036854775807'), 2n ** 63n - 1n);
  for (const value of ['-9223372036854775809', '9223372036854775808', '2e4', null]) assert.throws(() => dbId(value));
});

test('Retries only a known complaint code collision and creates a planned GHTK ticket', async () => {
  const repository = {
    findShipmentById: async () => ({
      user_id: -11n, relation_rate_id_carrier_id: { relation_quote_attempt_id_carrier_id: { relation_carrier_id: { carrier_code: 'GHTK' } } },
    }),
    create: mock.fn(async (_data: object): Promise<unknown> => ({ kind: 'created', ticket: { complaint_id: -5n } })),
    findByIdempotencyKey: async () => null,
  };
  repository.create.mock.mockImplementationOnce(async () => ({ kind: 'unique-conflict', key: 'complaintCode' }));
  const service = new ComplaintService(repository as unknown as ComplaintRepository);
  const user = { id: '-11', role: 'USER', email: 'unit@example.invalid' } as const;
  const input = { shipmentId: -11n, category: 'DAMAGED', description: ' mô tả ' } as const;
  assert.deepEqual(await service.create(user, 'key', input), { created: true, ticket: { complaint_id: -5n } });
  const codes = repository.create.mock.calls.map(({ arguments: [data] }) => {
    assert.ok('forwardingMethod' in data && data.forwardingMethod === 'GHTK_MANUAL');
    assert.ok('subject' in data && data.subject === 'Hư hỏng hàng hóa');
    assert.ok('complaintCode' in data);
    return data.complaintCode;
  });
  assert.equal(new Set(codes).size, 2);
  repository.create.mock.mockImplementationOnce(async () => { throw new Error('database connection'); });
  await assert.rejects(service.create(user, 'key', input), /database connection/);
  assert.equal(repository.create.mock.callCount(), 3);
});

test('Rejects forged formats, unsafe file names, MIME mismatch and excessive evidence size', () => {
  const originalname = 'proof.pdf';
  const mimetype = 'application/pdf';
  const buffer = Buffer.from('%PDF-1.4\nxref\n0 1\n0000000000 65535 f\nstartxref\n9\n%%EOF\n');
  assert.equal(validateEvidence({ originalname, mimetype, buffer }).name, originalname);
  assert.throws(() => validateEvidence({ originalname: '../proof.pdf', mimetype, buffer }));
  assert.throws(() => validateEvidence({ originalname, mimetype: 'image/png', buffer }));
  assert.throws(() => validateEvidence({ originalname, mimetype, buffer: Buffer.from('%PDF-1.4\nnot finished') }));
  assert.throws(() => validateEvidence({ originalname, mimetype, buffer: Buffer.from('%PDF-1.4\n%%EOF\n') }));
  assert.throws(() => validateEvidence({ originalname, mimetype, buffer: Buffer.alloc(maxEvidenceBytes + 1) }));
});

test('Maps only contract fields, converts bigint, and extracts actual forwarding channel', () => {
  const date = new Date('2026-12-09T12:00:00Z');
  const history = {
    history_id: -9n, actor_type: 'ADMIN', actor_user_id: -2n, event_type: 'FORWARDED', from_status: 'IN_REVIEW',
    to_status: 'WAITING_CARRIER', message: null, occurred_at: date,
    event_metadata: { actual_forwarding_channel: 'GHN support', hidden: 'do not expose' },
  };
  const evidence = {
    evidence_id: -5n, file_name: 'sample.pdf', file_size_bytes: 99n, mime_type: 'application/pdf',
    evidence_note: null, uploaded_at: date, storage_key: 'private', checksum_sha256: 'private',
  };
  const result = complaintDetailDto({
    updated_at: date, relation_shipment_id: {
      vietgo_tracking_code: 'VG', carrier_tracking_code: null, booking_status: 'PENDING',
      relation_rate_id_carrier_id: { relation_quote_attempt_id_carrier_id: {
        is_mock: true, relation_carrier_id: { carrier_code: 'GHN' },
      } },
    }, relation_assigned_to_user_id: null,
    complaint_id: -1n, shipment_id: -11n, created_by_user_id: -2n, assigned_to_user_id: -2n, complaint_code: 'C1',
    category: 'OTHER', subject: 'sub', description: 'description', status: 'WAITING_CARRIER', forwarding_method: 'GHN_API',
    forwarding_status: 'SENT', carrier_ticket_id: null, created_at: date,
    complaint_history_complaint_id: [history], complaint_evidence_complaint_id: [evidence],
  });
  assert.equal(result.ticket.id, '-1');
  assert.equal(result.ticket.assignedToUserId, '-2');
  assert.equal(result.history[0].actualForwardingChannel, 'GHN support');
  assert.equal(result.evidence[0].fileSizeBytes, '99');
  assert.doesNotMatch(JSON.stringify(result), /private|do not expose|created_by_user_id/);
});

test('Accepts matching PNG and both JPEG extensions, rejects mismatched bytes', () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AP//Z', 'base64');
  for (const originalname of ['claim.jpg', 'claim.jpeg']) {
    assert.equal(validateEvidence({ originalname, mimetype: 'image/jpeg', buffer: jpeg }).mimeType, 'image/jpeg');
    assert.throws(() => validateEvidence({ originalname, mimetype: 'image/jpeg', buffer: png }));
  }
  assert.equal(validateEvidence({ originalname: 'test.png', mimetype: 'image/png', buffer: png }).mimeType, 'image/png');
});
