import { readFileSync } from 'node:fs';
import { parse } from 'dotenv';
import { sandboxProfile } from './sandbox-profile.mts';
const file = process.argv[2] ?? '.env';
const profile = parse(readFileSync(file)), production = parse(readFileSync('.env'));
Object.assign(process.env, file === '.env' ? profile : sandboxProfile(profile, production, true));
const { EnvService } = await import('../../../config/env.service.js');
const { PrismaService } = await import('../../../database/prisma.service.js');
const { CarrierQuoteCatalog } = await import('../../../integrations/carriers/quote-catalog.js');
const env = new EnvService();
if (!['127.0.0.1', 'localhost'].includes(new URL(env.databaseUrl).hostname)) throw new Error('Local catalogue audit only');
const catalog = new CarrierQuoteCatalog(env).load(), db = new PrismaService(env);
try {
  const services = await Promise.all(catalog.services.map(async s => {
    const row = await db.carrierServices.findFirst({ where: { service_code: s.serviceCode, relation_carrier_id: { carrier_code: s.carrier } },
      select: { is_active: true, relation_carrier_id: { select: { is_active: true } } } });
    return { carrier: s.carrier, serviceCode: s.serviceCode, serviceTypeId: s.serviceTypeId ?? null, transport: s.transport ?? null,
      provenancePresent: !!s.evidence.trim(), activeInDatabase: !!(row?.is_active && row.relation_carrier_id.is_active) };
  }));
  console.log(JSON.stringify({ checkedAt: new Date().toISOString(), environment: file === '.env' ? 'PRODUCTION_PROFILE_LOCAL_DATABASE_READ_ONLY' : 'SANDBOX_PROFILE',
    scope: catalog.addresses.map(a => ({ provinceCode: a.provinceCode, wardCode: a.wardCode, province: a.provinceName, ward: a.wardName,
      ghnMapping: !!a.ghn, ghtkMapping: !!a.ghtk, verifiedStreetCount: a.ghtk?.streets?.length ?? 0, provenancePresent: !!a.evidence.trim() })),
    services, configuredPickupFingerprints: catalog.ghtkRegisteredPickups?.length ?? 0,
    nationwideCoverage: false, carrierNetworkRequests: 0, databaseMutated: false,
    caveat: 'Structural provenance and DB catalogue audit only; does not newly verify carrier delivery coverage or sandbox warehouse IDs' }));
  if (services.some(s => !s.activeInDatabase)) process.exitCode = 2;
} catch { console.log(JSON.stringify({ status: 'CATALOG_DATABASE_AUDIT_BLOCKED', databaseMutated: false })); process.exitCode = 2; }
finally { await db.$disconnect(); }
