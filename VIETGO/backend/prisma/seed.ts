import { prisma } from "./client";

const address = {
  sender_name: "VietGo Demo Sender",
  sender_phone: "0000000001",
  sender_address: "Demo pickup",
  sender_province_code: "DEMO-S",
  sender_ward_code: "DEMO-S1",
  receiver_name: "VietGo Demo Receiver",
  receiver_phone: "0000000002",
  receiver_address: "Demo delivery",
  receiver_province_code: "DEMO-R",
  receiver_ward_code: "DEMO-R1",
};
const id = -1n;
const key = "VIETGO-FOUNDATION-DEMO";
const item = { item_name: "Demo parcel item", quantity: 1 };
const templateItems = [{ name: item.item_name, quantity: item.quantity }];
const scheduledFor = new Date("2026-12-14T00:00:00.000Z");

try {
  await prisma.$transaction(async (db) => {
    const user = await db.users.upsert({
      where: { email: "foundation.customer@example.invalid" },
      update: {},
      create: {
        email: "foundation.customer@example.invalid",
        full_name: "VietGo Demo Customer",
        password_hash: "fixture-disabled",
      },
    });
    const ghn = await db.carriers.upsert({
      where: { carrier_code: "GHN" },
      update: {},
      create: { carrier_code: "GHN", carrier_name: "Giao Hàng Nhanh" },
    });
    await db.carriers.upsert({
      where: { carrier_code: "GHTK" },
      update: {},
      create: { carrier_code: "GHTK", carrier_name: "Giao Hàng Tiết Kiệm" },
    });
    const service = await db.carrierServices.upsert({
      where: { carrier_id_service_code: { carrier_id: ghn.carrier_id, service_code: key } },
      update: {},
      create: { carrier_id: ghn.carrier_id, service_code: key, service_name: "Demo service", is_active: false },
    });
    const status = await db.shipmentStatuses.upsert({
      where: { status_code: "DELIVERED" },
      update: {},
      create: { status_code: "DELIVERED", status_name: "Đã giao hàng", is_final: true },
    });
    await db.rateRequests.upsert({
      where: { rate_request_id: id }, update: {},
      create: { ...address, rate_request_id: id, user_id: user.user_id },
    });
    await db.parcels.upsert({
      where: { parcel_id: id }, update: {},
      create: { parcel_id: id, rate_request_id: id, weight_grams: 500 },
    });
    await db.parcelItems.upsert({
      where: { parcel_item_id: id }, update: {},
      create: { ...item, parcel_item_id: id, parcel_id: id },
    });
    await db.quoteAttempts.upsert({
      where: { quote_attempt_id: id }, update: {},
      create: { quote_attempt_id: id, rate_request_id: id, carrier_id: ghn.carrier_id, request_status: "SUCCESS", is_mock: true },
    });
    await db.rates.upsert({
      where: { rate_id: id }, update: {},
      create: { rate_id: id, quote_attempt_id: id, carrier_id: ghn.carrier_id, service_id: service.service_id,
        shipping_fee: 25000n, surcharge_fee: 0n, service_fee: 0n, total_fee: 25000n, fee_data_status: "COMPLETE", is_available: true },
    });
    await db.shipments.upsert({
      where: { booking_key: key }, update: {},
      create: { ...address, shipment_id: id, booking_key: key, user_id: user.user_id, rate_id: id, carrier_id: ghn.carrier_id,
        vietgo_tracking_code: key, booking_status: "SUCCESS", shipment_status: status.status_code,
        payer: "SHOP", parcel_snapshot: { weight_grams: 500, items: [item] } },
    });
    await db.bookingAttempts.upsert({
      where: { attempt_id: id }, update: {},
      create: { attempt_id: id, shipment_id: id, attempt_no: 1, attempt_status: "SUCCESS" },
    });
    await db.trackingEvents.upsert({
      where: { tracking_event_id: id }, update: {},
      create: { tracking_event_id: id, shipment_id: id, event_fingerprint: key,
        carrier_status: "delivered", normalized_status: status.status_code },
    });
    await db.shipmentTemplates.upsert({
      where: { template_id: id }, update: {},
      create: { ...address, template_id: id, user_id: user.user_id, template_name: "Demo weekly shipment",
        weight_grams: 500, items_snapshot: templateItems },
    });
    await db.repeatPlans.upsert({
      where: { repeat_plan_id: id }, update: {},
      create: { repeat_plan_id: id, template_id: id, user_id: user.user_id, plan_name: "Demo weekly plan",
        frequency: "WEEKLY", day_of_week: 1, start_date: scheduledFor, next_run_date: scheduledFor },
    });
    await db.repeatOccurrences.upsert({
      where: { occurrence_id: id }, update: {},
      create: { occurrence_id: id, repeat_plan_id: id, scheduled_for: scheduledFor,
        draft_snapshot: { ...address, weight_grams: 500, items: templateItems } },
    });
    await db.complaintTickets.upsert({
      where: { complaint_id: id }, update: {},
      create: { complaint_id: id, shipment_id: id, created_by_user_id: user.user_id, complaint_code: key,
        category: "DAMAGED", subject: "Demo damage complaint", description: "Synthetic database fixture.",
        forwarding_method: "GHN_API", idempotency_key: key },
    });
    await db.complaintEvidence.upsert({
      where: { evidence_id: id }, update: {},
      create: { evidence_id: id, complaint_id: id, uploaded_by_user_id: user.user_id, file_name: "fixture.png",
        mime_type: "image/png", file_size_bytes: 1n, storage_key: "fixtures/vietgo/foundation/fixture.png" },
    });
    await db.complaintHistory.upsert({
      where: { history_id: id }, update: {},
      create: { history_id: id, complaint_id: id, actor_user_id: user.user_id,
        actor_type: "CUSTOMER", event_type: "CREATED", to_status: "OPEN" },
    });
  });
  console.log("VietGo fixtures ready.");
} finally {
  await prisma.$disconnect();
}
