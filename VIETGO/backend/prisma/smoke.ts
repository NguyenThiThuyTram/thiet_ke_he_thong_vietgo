import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { prisma } from "./client";

const rollback = new Error("Rollback smoke transaction");

try {
  const counts = await prisma.$queryRaw<Array<{ tables: number; columns: number; foreign_keys: number; checks: number }>>`
    SELECT
      (SELECT count(*)::int FROM information_schema.tables
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations') AS tables,
      (SELECT count(*)::int FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name <> '_prisma_migrations') AS columns,
      count(*) FILTER (WHERE c.contype = 'f')::int AS foreign_keys,
      count(*) FILTER (WHERE c.contype = 'c')::int AS checks
    FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
    WHERE n.nspname = 'public'
  `;
  assert.deepEqual(counts, [{ tables: 18, columns: 215, foreign_keys: 27, checks: 11 }]);

  const expectedStatuses = new Map([
    ["WAITING_PICKUP", false],
    ["PICKED_UP", false],
    ["IN_TRANSIT", false],
    ["OUT_FOR_DELIVERY", false],
    ["DELIVERY_FAILED", false],
    ["REDELIVERY", false],
    ["RETURNING", false],
    ["NEEDS_ATTENTION", false],
    ["DELIVERED", true],
    ["RETURNED", true],
    ["CANCELLED", true],
  ]);
  const statuses = await prisma.shipmentStatuses.findMany({
    select: { status_code: true, is_final: true },
  });
  assert.deepEqual(new Map(statuses.map(({ status_code, is_final }) => [status_code, is_final])), expectedStatuses);

  const shipment = await prisma.shipments.findUniqueOrThrow({
    where: { booking_key: "VIETGO-FOUNDATION-DEMO" },
    include: { relation_rate_id_carrier_id: true },
  });
  assert.equal(shipment.relation_rate_id_carrier_id.carrier_id, shipment.carrier_id);
  assert.equal(shipment.booking_status, "SUCCESS");
  assert.equal(shipment.carrier_tracking_code, "GHN-DEMO-VIETGO-001");

  const email = `smoke-${randomUUID()}@example.invalid`;
  try {
    await prisma.$transaction(async (db) => {
      const result = await db.users.create({
        data: { full_name: "Smoke test", email, password_hash: "fixture-disabled" },
      });
      const updated = await db.users.update({
        where: { user_id: result.user_id },
        data: { full_name: "Smoke test updated" },
      });
      const actual = await db.users.findUniqueOrThrow({ where: { email } });
      assert.equal(actual.full_name, updated.full_name);
      assert.equal(actual.role, "USER");
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
  assert.equal(await prisma.users.findUnique({ where: { email } }), null);
  console.log("VietGo migration and Prisma read/write smoke checks passed.");
} finally {
  await prisma.$disconnect();
}
