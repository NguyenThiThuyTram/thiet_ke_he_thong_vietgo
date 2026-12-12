import 'reflect-metadata';
import 'dotenv/config';
import { writeFileSync } from 'node:fs';
import { EnvService } from '../../../config/env.service.js';
import { CarrierQuoteCatalog } from '../../../integrations/carriers/quote-catalog.js';

try {
  if (!process.argv[2]) throw new Error();
  const catalog = new CarrierQuoteCatalog(new EnvService()).load();
  const addresses = catalog.addresses.map(({ provinceCode, wardCode, provinceName, wardName }) => ({ provinceCode, wardCode, provinceName, wardName }));
  writeFileSync(process.argv[2], JSON.stringify(addresses, null, 2), { flag: 'wx', mode: 0o600 });
  console.log(`Exported ${addresses.length} public address entries; no credentials or warehouse PII.`);
} catch { console.error('Address export failed. Check verified catalog and provide a new output file path.'); process.exitCode = 2; }
