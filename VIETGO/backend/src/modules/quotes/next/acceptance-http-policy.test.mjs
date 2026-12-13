import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { productionQuoteRequestAllowed } from './acceptance-http-policy.mts';

test('production harness allowlist permits Auth/Quotes only, including no tracking reads or alternate write methods', () => {
  assert.equal(productionQuoteRequestAllowed('POST', '/api/v1/quotes'), true);
  assert.equal(productionQuoteRequestAllowed('GET', '/api/v1/quotes/123'), true);
  assert.equal(productionQuoteRequestAllowed('GET', '/api/v1/users/me'), true);
  assert.equal(productionQuoteRequestAllowed('POST', '/api/v1/users/me'), false);
  for (const path of ['/api/v1/shipments/bookings', '/api/v1/shipments/1/cancel', '/api/v1/tracking/1', '/api/v1/cod', '/api/v1/quotes/123/booking']) {
    for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) assert.equal(productionQuoteRequestAllowed(method, path), false);
  }
});
test('real HTTP rejects both carrier booking payloads before any carrier dispatch', async () => {
  let dispatches = 0;
  const server = createServer((req, res) => {
    if (!productionQuoteRequestAllowed(req.method, req.url)) { res.writeHead(403); res.end(); return; }
    dispatches++; res.end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    for (const carrier of ['GHTK', 'GHN']) {
      const response = await fetch(base + '/api/v1/shipments/bookings', { method: 'POST', body: JSON.stringify({ carrier, rateId: '1' }) });
      assert.equal(response.status, 403);
    }
    assert.equal((await fetch(base + '/api/v1/tracking/1')).status, 403);
    assert.equal(dispatches, 0);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});
