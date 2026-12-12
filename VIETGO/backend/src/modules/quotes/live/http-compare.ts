import 'dotenv/config';
import { readFileSync } from 'node:fs';

// Requires an actual existing USER session; no self-issued token. Writes quote records only.
// Backend must be running separately. Never send bearer to arbitrary remote origins.
try {
  const token = process.env.VIETGO_LIVE_USER_TOKEN;
  if (!token || !process.argv[2]) throw new Error();
  const input = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  const base = new URL(process.env.VIETGO_LIVE_API_BASE_URL ?? 'http://127.0.0.1:3000/api/v1/');
  if (!['127.0.0.1', 'localhost'].includes(base.hostname) || base.protocol !== 'http:' || base.username || base.password || base.search || base.hash) throw new Error();
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const response = await fetch(new URL('quotes', base.toString().replace(/\/?$/, '/')), { method: 'POST', headers, body: JSON.stringify(input), signal: AbortSignal.timeout(25000), redirect: 'error' });
  console.log(JSON.stringify({ type: 'vietgo-http', method: 'POST', path: '/api/v1/quotes', httpStatus: response.status }));
  if (!response.ok) { process.exitCode = 2; } else {
    const quote = await response.json() as { id: string; rates: Array<{ id: string; carrier: string; totalFee: string | null }>; attempts: Array<{ carrier: string; status: string; isMock: boolean }> };
    console.log(JSON.stringify({ quoteId: quote.id, attempts: quote.attempts.map(a => ({ carrier: a.carrier, status: a.status, isMock: a.isMock })), rates: quote.rates.map(r => ({ rateId: r.id, carrier: r.carrier, totalFee: r.totalFee })) }));
    const get = await fetch(new URL(`quotes/${encodeURIComponent(quote.id)}`, base.toString().replace(/\/?$/, '/')), { headers, signal: AbortSignal.timeout(10000), redirect: 'error' });
    console.log(JSON.stringify({ type: 'vietgo-http', method: 'GET', path: '/api/v1/quotes/{id}', httpStatus: get.status }));
    if (!get.ok || quote.attempts.some(a => a.isMock) || !['GHN', 'GHTK'].every(carrier => quote.rates.some(r => r.carrier === carrier && r.totalFee !== null))) process.exitCode = 2;
  }
} catch { console.error('Live HTTP comparison not executed: check local input, running backend and USER session. No bearer/raw response logged.'); process.exitCode = 2; }
