import { prisma } from './client';
import { randomUUID } from 'node:crypto';

const address = {
  sender_name: 'Shop demo COD', sender_phone: '0000000001', sender_address: 'Địa chỉ giả lập gửi',
  sender_province_code: 'DEMO-S', sender_ward_code: 'DEMO-S1',
  receiver_name: 'Người nhận demo COD', receiver_phone: '0000000002', receiver_address: 'Địa chỉ giả lập nhận',
  receiver_province_code: 'DEMO-R', receiver_ward_code: 'DEMO-R1',
};
const fixtures = [
  { code: 'NO-COD', amount: 0n, data: 'NOT_APPLICABLE', state: null, shipment: 'WAITING_PICKUP', carrier: 'GHN' },
  { code: 'PENDING', amount: 180000n, data: 'PENDING', state: null, shipment: 'DELIVERED', carrier: 'GHN' },
  { code: 'COLLECTED', amount: 250000n, data: 'AVAILABLE', state: 'COLLECTED', shipment: 'DELIVERED', carrier: 'GHN' },
  { code: 'NOT-COLLECTED', amount: 320000n, data: 'AVAILABLE', state: 'NOT_COLLECTED', shipment: 'WAITING_PICKUP', carrier: 'GHN' },
  { code: 'UNSUPPORTED', amount: 90000n, data: 'UNSUPPORTED', state: null, shipment: 'DELIVERED', carrier: 'GHTK' },
  { code: 'ERROR', amount: 120000n, data: 'ERROR', state: 'COLLECTED', shipment: 'DELIVERED', carrier: 'GHN' },
] as const;

try {
  const email = process.env.COD_DEMO_OWNER_EMAIL?.trim().toLowerCase();
  if (!email) throw new Error('Set COD_DEMO_OWNER_EMAIL to a registered local USER. Run the foundation seed first.');
  const owner = await prisma.users.findUnique({ where: { email } });
  if (!owner || owner.role !== 'USER') throw new Error('Register the demo USER first; do not use the ADMIN account.');
  await prisma.$transaction(async db => {
    for (const item of fixtures) {
      const code = 'DEMO-COD-' + String(owner.user_id) + '-' + item.code;
      const existing = await db.shipments.findUnique({ where: { vietgo_tracking_code: code } });
      if (existing) {
        if (existing.user_id !== owner.user_id || existing.cod_source !== 'DEMO') throw new Error('Demo code conflict');
        console.log(code + ' (already seeded)');
        continue;
      }
      const carrier = await db.carriers.findUniqueOrThrow({ where: { carrier_code: item.carrier } });
      const service = await db.carrierServices.upsert({
        where: { carrier_id_service_code: { carrier_id: carrier.carrier_id, service_code: 'COD-DEMO' } },
        create: { carrier_id: carrier.carrier_id, service_code: 'COD-DEMO', service_name: 'Dịch vụ giả lập COD', is_active: false },
        update: {},
      });
      const quote = await db.rateRequests.create({ data: { ...address, user_id: owner.user_id, cod_amount: item.amount,
        parcels_rate_request_id: { create: { weight_grams: 500, item_description: 'Kiện hàng giả lập' } },
      } });
      const attempt = await db.quoteAttempts.create({ data: { rate_request_id: quote.rate_request_id, carrier_id: carrier.carrier_id,
        request_status: 'SUCCESS', is_mock: true } });
      const rate = await db.rates.create({ data: { quote_attempt_id: attempt.quote_attempt_id, carrier_id: carrier.carrier_id,
        service_id: service.service_id, shipping_fee: 25000n, total_fee: 25000n, fee_data_status: 'COMPLETE', is_available: false } });
      await db.shipments.create({ data: { ...address, user_id: owner.user_id, rate_id: rate.rate_id, carrier_id: carrier.carrier_id,
        booking_key: randomUUID(), vietgo_tracking_code: code, carrier_tracking_code: code,
        booking_status: 'SUCCESS', shipment_status: item.shipment, payer: 'SHOP',
        parcel_snapshot: { description: 'Kiện hàng giả lập', weightGrams: 500 },
        cod_amount: item.amount, cod_data_status: item.data, cod_status: item.state, cod_source: 'DEMO',
        cod_carrier_status: item.state ? 'DEMO_' + item.state : null, cod_updated_at: item.state ? new Date() : null,
        confirmed_shipping_fee: 25000n, confirmed_total_fee: 25000n, tracking_sync_status: 'DEMO',
        booking_attempts_shipment_id: { create: { attempt_no: 1, attempt_status: 'SUCCESS', carrier_reference: code } },
      } });
      console.log(code);
    }
  });
} finally { await prisma.$disconnect(); }
