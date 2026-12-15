import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { parse } from 'dotenv';
const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', cwd: root }).trim();
const staged = process.argv.includes('--staged');
const paths = [...new Set((staged ? git('diff', '--cached', '--name-only') :
  git('diff', '--name-only') + '\n' + git('ls-files', '--others', '--exclude-standard')).split(/\r?\n/).filter(Boolean))];
const secrets: string[] = [];
for (const path of ['.env', '.env.sandbox.local', '.env.quotes-hybrid.local', root + '/.env.local', root + '/VIETGO/.env.local']) {
  if (!existsSync(path)) continue;
  const env = parse(readFileSync(path));
  for (const key of ['GHN_TOKEN', 'GHTK_TOKEN', 'JWT_SECRET', 'DATABASE_URL', 'POSTGRES_PASSWORD']) if (env[key]?.length >= 8) secrets.push(env[key]);
  if (env.DATABASE_URL) { const password = new URL(env.DATABASE_URL).password; if (password.length >= 8) secrets.push(password); }
}
const violations: { path: string; reason: string }[] = [];
const approvedShared = process.argv.includes('--implementation') ? [
  'VIETGO/backend/src/integrations/carriers/ghtk/ghtk.adapter.ts',
  'VIETGO/backend/src/integrations/carriers/ghtk/ghtk-address-resolver.ts',
  'VIETGO/backend/src/integrations/carriers/quote-catalog.ts',
  'VIETGO/backend/src/integrations/carriers/quotes-live.test.ts',
] : [];
for (const path of paths) {
  if (!/^VIETGO\/(backend\/src\/modules\/quotes|frontend\/src\/features\/quotes)\//.test(path) && !approvedShared.includes(path)) violations.push({ path, reason: 'OUTSIDE_APPROVED_QUOTES_SCOPE' });
  if (/(^|\/)(\.env(?:\.|$)|node_modules\/|dist\/|build\/)/.test(path)) violations.push({ path, reason: 'FORBIDDEN_PATH' });
  const buffer = staged ? execFileSync('git', ['show', `:${path}`], { cwd: root, maxBuffer: 20_000_000 }) : readFileSync(root + '/' + path);
  const value = buffer[0] === 255 && buffer[1] === 254 ? buffer.subarray(2).toString('utf16le') : buffer.toString('utf8');
  if (secrets.some(secret => value.includes(secret)) || /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(value) || /-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(value)) violations.push({ path, reason: 'SECRET_PATTERN' });
}
const proof = { checkedAt: new Date().toISOString(), scope: staged ? 'STAGED_BLOBS' : 'TRACKED_AND_UNTRACKED_DIFF', filesScanned: paths.length,
  violations, knownCredentialValuesPrinted: false, sharedSourceChanged: paths.some(p => !p.includes('/quotes/')), approvedSharedFiles: paths.filter(p => approvedShared.includes(p)), dotenvIgnored: git('check-ignore', 'VIETGO/backend/.env.sandbox.local').endsWith('.env.sandbox.local') };
writeFileSync(`src/modules/quotes/evidence/${process.argv.includes('--hybrid') ? 'hybrid' : process.argv.includes('--implementation') ? 'implementation' : process.argv.includes('--final-review') ? 'final-review' : process.argv.includes('--nationwide') ? 'nationwide' : process.argv.includes('--acceptance') ? 'acceptance-scope' : 'ni-current'}-security.json`, JSON.stringify(proof, null, 2));
console.log(JSON.stringify(proof)); if (violations.length) process.exitCode = 1;
