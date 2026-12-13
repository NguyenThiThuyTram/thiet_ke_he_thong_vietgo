import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { parse } from 'dotenv';
import { sandboxProfile, requiredSandboxKeys } from './sandbox-profile.mts';

// Read-only launcher: account checks and quotes ONLY. No Booking/Order creation command.
const command = process.argv[2] ?? 'readiness';
const profilePath = process.argv[3] ?? '.env.sandbox.local';
const profile = existsSync(profilePath) ? parse(readFileSync(profilePath)) : {};
const production = existsSync('.env') ? parse(readFileSync('.env')) : {};
try {
  const env = sandboxProfile(profile, production, command === 'compare');
  if (!['readiness', 'account', 'compare'].includes(command)) throw new Error('READ_ONLY_COMMAND_REQUIRED');
  if (command === 'readiness') {
    console.log(JSON.stringify({ environment: 'SANDBOX', status: 'CONFIGURED_NOT_API_VERIFIED', requestsSent: 0 }));
  } else {
    const script = command === 'account' ? 'src/modules/quotes/live/check-connection.ts' : 'src/modules/quotes/live/compare.ts';
    if (command === 'compare' && !process.argv[4]) throw new Error('LOCAL_VERIFIED_INPUT_REQUIRED');
    execFileSync(process.execPath, ['--import', 'tsx', script, ...(command === 'compare' ? [process.argv[4]] : [])], {
      // OS lookup variables only. dotenv cannot fill removed optional values from production.
      env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, TMP: process.env.TMP, ...env }, stdio: 'inherit',
    });
  }
} catch (error) {
  // Child errors may contain command/process details; never serialize the Error object.
  const safe = error instanceof Error && /^[A-Z_]+$/.test(error.message) ? error.message : 'SANDBOX_PROBE_NOT_VERIFIED';
  console.log(JSON.stringify({ environment: 'SANDBOX', status: 'BLOCKED', code: safe,
    missingKeys: requiredSandboxKeys.filter(k => !profile[k]?.trim()), productionFallback: false, bookingSupportedByLauncher: false }));
  process.exitCode = 2;
}
