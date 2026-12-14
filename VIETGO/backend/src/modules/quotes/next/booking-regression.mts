import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { setTimeout } from 'node:timers/promises';

// Run Giang's unmodified tests on a fresh disposable PostgreSQL, never the dev DB.
const docker = 'C:/Program Files/Docker/Docker/resources/bin/docker.exe';
let container = '';
let password = '', databaseUrl = '';
const evidence = `src/modules/quotes/evidence/${process.argv.includes('--nationwide') ? 'nationwide' : 'acceptance-scope'}-booking.txt`;
try {
  password = randomBytes(30).toString('hex');
  container = execFileSync(docker, ['run', '--rm', '-d', '-p', '127.0.0.1::5432', '-e', 'POSTGRES_USER=shipment_test',
    '-e', 'POSTGRES_DB=shipment_test', '-e', `POSTGRES_PASSWORD=${password}`, 'postgres:16-alpine'], { encoding: 'utf8' }).trim();
  if (!/^[a-f0-9]{64}$/.test(container)) throw new Error();
  let ready = false;
  for (let i = 0; i < 30; i++) {
    try { execFileSync(docker, ['exec', container, 'pg_isready', '-U', 'shipment_test'], { stdio: 'pipe' }); ready = true; break; }
    catch { await setTimeout(1000); }
  }
  if (!ready) throw new Error();
  const port = execFileSync(docker, ['port', container, '5432/tcp'], { encoding: 'utf8' }).trim().split(':').at(-1)!;
  if (!/^\d+$/.test(port) || port === '5433') throw new Error();
  const url = `postgresql://shipment_test:${password}@127.0.0.1:${port}/shipment_test`;
  databaseUrl = url;
  const env = { ...process.env, DATABASE_URL: url, SHIPMENTS_TEST_DATABASE_URL: url, GHN_TOKEN: '', GHTK_TOKEN: '' };
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], { env, stdio: 'pipe' });
  const log = execFileSync(process.execPath, ['--import', 'tsx', '--test', 'src/modules/shipments/tests/booking-rules.test.ts',
    'src/modules/shipments/tests/shipments.integration.test.ts'], { env, encoding: 'utf8', maxBuffer: 5_000_000 });
  writeFileSync(evidence, log);
  console.log('BOOKING_REGRESSION_PASSED_DISPOSABLE_POSTGRESQL_CARRIER_DOUBLES');
} catch (error) {
  const output = (error as { stdout?: Buffer | string }).stdout;
  if (output) writeFileSync(evidence, String(output).replaceAll(databaseUrl || 'NO_DATABASE_URL', '[LOCAL_TEST_DATABASE]').replaceAll(password || 'NO_PASSWORD', '[REDACTED]'));
  console.error('BOOKING_REGRESSION_FAILED_NO_CREDENTIAL_DETAILS'); process.exitCode = 1;
}
finally { if (/^[a-f0-9]{64}$/.test(container)) execFileSync(docker, ['stop', container], { stdio: 'pipe' }); }
