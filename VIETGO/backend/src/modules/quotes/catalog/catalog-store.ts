import { renameSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { catalogIndex, validateCatalog, type QuoteCatalog } from '../../../integrations/carriers/quote-catalog.js';

export function publishCatalog(path: string, value: QuoteCatalog, rename = renameSync) {
  const json = JSON.stringify(value);
  const index = catalogIndex(validateCatalog(JSON.parse(json)));
  if (!index.wards.size) throw new Error('EMPTY_ADDRESS_CATALOG');
  const temporary = path + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(temporary, json, { flag: 'wx', mode: 0o600 });
    rename(temporary, path);
  } finally { rmSync(temporary, { force: true }); }
}
