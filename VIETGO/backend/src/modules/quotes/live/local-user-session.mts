import 'reflect-metadata';
import 'dotenv/config';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { JwtService } from '@nestjs/jwt';
import { EnvService } from '../../../config/env.service.js';
import { PrismaService } from '../../../database/prisma.service.js';
import { CarrierQuoteCatalog } from '../../../integrations/carriers/quote-catalog.js';
import { localSessionUserId } from './local-session-policy.mts';

// Explicit, user-authorized diagnostic process. Not imported by AppModule/build entry.
// No production login route, token file, auth guard override or user mutation.
const userId = localSessionUserId(process.env.NODE_ENV, process.argv, process.env.QUOTES_LOCAL_USER_ID);
const origin = process.env.QUOTES_LOCAL_FRONTEND_ORIGIN ?? 'http://127.0.0.1:5179';
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin)) throw new Error('Frontend origin must be localhost');
const env = new EnvService();
if (!['127.0.0.1', 'localhost'].includes(new URL(env.databaseUrl).hostname)) throw new Error('Development database must be localhost');
const db = new PrismaService(env);
const user = await db.users.findUnique({ where: { user_id: userId }, select: { user_id: true, role: true } });
if (!user || user.role !== 'USER') { await db.$disconnect(); throw new Error('Designated existing development USER required'); }
const jwt = new JwtService({ secret: env.jwtSecret });
const token = jwt.sign({ sub: user.user_id.toString() }, { issuer: 'vietgo', audience: 'vietgo-api', expiresIn: '15m' });
const expiresAt = new Date(Date.now() + 900000).toISOString();
const addresses = new CarrierQuoteCatalog(env).load().addresses.map(({ provinceCode, wardCode, provinceName, wardName }) => ({ provinceCode, wardCode, provinceName, wardName }));
const inputIndex = process.argv.indexOf('--input');
const initialInput: unknown = inputIndex >= 0 ? JSON.parse(readFileSync(process.argv[inputIndex + 1], 'utf8')) : undefined;
const server = createServer((request, response) => {
  response.setHeader('Cache-Control', 'no-store'); response.setHeader('X-Content-Type-Options', 'nosniff');
  if (request.headers.host !== '127.0.0.1:3031' || request.headers.origin !== origin || request.url !== '/session' || !['GET', 'OPTIONS'].includes(request.method ?? '')) {
    response.writeHead(403).end(); return;
  }
  response.setHeader('Access-Control-Allow-Origin', origin); response.setHeader('Vary', 'Origin');
  if (request.method === 'OPTIONS') { response.writeHead(204).end(); return; }
  if (Date.now() >= Date.parse(expiresAt)) { response.writeHead(401).end(); return; }
  response.setHeader('Content-Type', 'application/json');
  response.end(JSON.stringify({ token, expiresAt, addresses, initialInput, authenticationMode: 'LOCAL_TEST_SESSION' }));
});
server.listen(3031, '127.0.0.1', () => console.log(JSON.stringify({ status: 'LOCAL_TEST_SESSION_READY', origin, expiresAt, tokenStorage: 'memory only', guards: 'unchanged' })));
let closing = false;
const close = () => { if (closing) return; closing = true; server.close(() => { void db.$disconnect().then(() => process.exit(0)); }); };
setTimeout(close, 900000).unref(); process.on('SIGINT', close); process.on('SIGTERM', close);
