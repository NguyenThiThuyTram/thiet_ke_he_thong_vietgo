import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { PrismaService } from '../../../database/prisma.service.js';
import { adminId, otherId, ownerId } from './shipment-test-app.js';

export const shipmentTestAddress = {
  sender_name: 'Shop thử nghiệm', sender_phone: '0900000001', sender_address: 'Điểm gửi giả lập', sender_province_code: '79', sender_ward_code: '1',
  receiver_name: 'Người nhận thử nghiệm', receiver_phone: '0900000002', receiver_address: 'Điểm nhận giả lập', receiver_province_code: '48', receiver_ward_code: '2',
};

const address = shipmentTestAddress;
export const shipmentTestDraft = {
  sender: { name: address.sender_name, phone: address.sender_phone, address: address.sender_address, provinceCode: '79', wardCode: '1' },
  receiver: { name: address.receiver_name, phone: address.receiver_phone, address: address.receiver_address, provinceCode: '48', wardCode: '2' },
  parcel: { description: 'Cà phê', weightGrams: 550, lengthCm: 24.5, declaredValue: '180000',
    items: [{ name: 'Cà phê', quantity: 2, price: '90000', code: 'CF' }] },
  payer: 'RECEIVER', codAmount: '180000',
};
const draft = shipmentTestDraft;

export async function seedShipmentTests(db: PrismaService) {
  assert.equal(await db.users.count(), 0, 'Use a fresh PostgreSQL test database');
  await db.users.createMany({ data: [ownerId, otherId, adminId].map((userId) => ({
    user_id: userId, email: `shipment-test-${userId}@example.invalid`, full_name: 'Tester', password_hash: 'test-login-disabled',
    role: userId === adminId ? 'ADMIN' : 'USER',
  })) });
  await db.shipmentStatuses.createMany({ data: [
    { status_code: 'WAITING_PICKUP', status_name: 'Chờ lấy hàng' }, { status_code: 'DELIVERED', status_name: 'Đã giao', is_final: true },
  ] });
  for (const carrier of ['GHN', 'GHTK']) {
    await db.carriers.create({ data: { carrier_code: carrier, carrier_name: `${carrier} fixture`,
      carrier_services_carrier_id: { create: { service_code: 'STANDARD', service_name: 'Tiêu chuẩn' } } } });
  }
}

export async function createQuote(db: PrismaService, userId = ownerId) {
  return db.rateRequests.create({ data: {
    ...address, user_id: userId, payer: 'RECEIVER', cod_amount: 180_000n,
    parcels_rate_request_id: { create: { item_description: 'Cà phê', weight_grams: 550, length_cm: '24.50', declared_value: 180_000n,
      parcel_items_parcel_id: { create: { item_name: 'Cà phê', quantity: 2, item_price: 90_000n, item_code: 'CF' } } } },
  } });
}

export async function createRate(db: PrismaService, options: {
  owner?: bigint; quoteId?: bigint; carrier?: 'GHN' | 'GHTK'; available?: boolean; mock?: boolean; quotedAt?: Date; expiresAt?: Date | null; id?: bigint;
} = {}) {
  const quoteId = options.quoteId ?? (await createQuote(db, options.owner)).rate_request_id;
  const service = await db.carrierServices.findFirstOrThrow({ where: { relation_carrier_id: { carrier_code: options.carrier ?? 'GHN' } } });
  const attempt = await db.quoteAttempts.create({ data: { carrier_id: service.carrier_id, rate_request_id: quoteId,
    request_status: 'SUCCESS', is_mock: options.mock ?? false } });
  return db.rates.create({ data: { rate_id: options.id, quote_attempt_id: attempt.quote_attempt_id, carrier_id: service.carrier_id, service_id: service.service_id,
    shipping_fee: 30_000n, surcharge_fee: 5_000n, total_fee: 35_000n, fee_data_status: 'PARTIAL',
    is_available: options.available ?? true, quoted_at: options.quotedAt, expires_at: options.expiresAt === undefined ? new Date(Date.now() + 60_000) : options.expiresAt } });
}

export async function createOccurrence(db: PrismaService, quoteId: bigint, options: { owner?: bigint; changeDraft?: boolean } = {}) {
  const userId = options.owner ?? ownerId;
  const template = await db.shipmentTemplates.create({ data: { ...address, user_id: userId, template_name: 'Mẫu thử',
    weight_grams: 550, payer: 'RECEIVER', cod_amount: 180_000n, items_snapshot: draft.parcel.items } });
  const plan = await db.repeatPlans.create({ data: { template_id: template.template_id, user_id: userId, plan_name: 'Lịch thử',
    frequency: 'WEEKLY', day_of_week: 4, start_date: new Date('2026-12-01') } });
  return db.repeatOccurrences.create({ data: { repeat_plan_id: plan.repeat_plan_id, scheduled_for: new Date('2026-12-11'), rate_request_id: quoteId,
    draft_snapshot: options.changeDraft ? { ...draft, parcel: { ...draft.parcel, weightGrams: 999 } } : draft } });
}

export async function legacyShipment(db: PrismaService, shipmentId = -92n) {
  const rate = await createRate(db, { id: -91n });
  return db.shipments.create({ data: {
    ...address, shipment_id: shipmentId, user_id: ownerId, rate_id: rate.rate_id, carrier_id: rate.carrier_id,
    booking_key: 'LEGACY-BOOKING-KEY', vietgo_tracking_code: 'VG-LEGACY', carrier_tracking_code: 'CARRIER-LEGACY',
    booking_status: 'SUCCESS', shipment_status: 'DELIVERED', payer: 'SHOP',
    parcel_snapshot: { weight_grams: 500, items: [{ item_name: 'Kiện cũ', quantity: 1 }] },
    booking_attempts_shipment_id: { create: { attempt_no: 1, attempt_status: 'SUCCESS', error_message: randomUUID() } },
  } });
}

export async function agePending(db: PrismaService, id: string, age: number) {
  const old = new Date(Date.now() - age);
  await db.$transaction([
    db.shipments.update({ where: { shipment_id: BigInt(id) }, data: { created_at: old } }),
    db.bookingAttempts.updateMany({ where: { shipment_id: BigInt(id) }, data: { attempted_at: old } }),
  ]);
}
