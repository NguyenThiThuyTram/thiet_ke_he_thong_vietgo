import 'reflect-metadata';
import 'dotenv/config';
import { EnvService } from '../../../config/env.service.js';
import { PrismaService } from '../../../database/prisma.service.js';
import { CarrierQuoteCatalog } from '../../../integrations/carriers/quote-catalog.js';

// One-time local catalog administration, separate from read-only QuotesService.
// No upsert, no mutation of existing entries, no schema/seed changes.
if (!process.argv.includes('--apply-development-catalog')) throw new Error('Explicit local catalog opt-in required');
const env = new EnvService();
if (!['127.0.0.1', 'localhost'].includes(new URL(env.databaseUrl).hostname)) throw new Error('Local development database required');
const db = new PrismaService(env);
try {
  const mappings = new CarrierQuoteCatalog(env).load().services;
  let created = 0;
  for (const mapping of mappings) {
    const carrier = await db.carriers.findUniqueOrThrow({ where: { carrier_code: mapping.carrier } });
    if (!carrier.is_active) throw new Error('Carrier must already be active');
    const key = { carrier_id: carrier.carrier_id, service_code: mapping.serviceCode };
    const existing = await db.carrierServices.findUnique({ where: { carrier_id_service_code: key } });
    if (!existing) { await db.carrierServices.create({ data: { ...key, service_name: mapping.serviceName, is_active: true } }); created++; }
    else if (!existing.is_active || existing.service_name !== mapping.serviceName) throw new Error('Existing catalogue entry requires owner reconciliation');
  }
  console.log(JSON.stringify({ status: 'DEVELOPMENT_SERVICE_CATALOG_READY', created, quoteServiceStillReadOnly: true }));
} finally { await db.$disconnect(); }
