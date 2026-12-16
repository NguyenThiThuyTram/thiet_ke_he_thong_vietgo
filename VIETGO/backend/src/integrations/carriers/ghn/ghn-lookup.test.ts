import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';
import type { EnvService } from '../../../config/env.service.js';
import { CarrierHttpClient } from '../carrier-http.client.js';
import { CarrierQuoteCatalog } from '../quote-catalog.js';
import { GhnAdapter } from './ghn.adapter.js';
import { lookupBookingResult } from './ghn-booking.js';

const sandbox = 'https://dev-online-gateway.ghn.vn';
const reference = 'TEST /đơn+&?=#';
const settings = { ghnBaseUrl: sandbox, ghnToken: 'synthetic-test-token', ghnShopId: '123', carrierRequestTimeoutMs: 500 } as EnvService;

function adapter(overrides: Partial<EnvService> = {}) {
  const env = { ...settings, ...overrides } as EnvService;
  const catalog = new CarrierQuoteCatalog(env);
  catalog.load = () => assert.fail('Lookup should use the saved reference without loading the quote catalog');
  return new GhnAdapter(env, new CarrierHttpClient(env), catalog);
}

function order(overrides: Record<string, unknown> = {}) {
  return { client_order_code: reference, order_code: 'TEST01', shop_id: 123, status: 'ready_to_pick', ...overrides };
}

test('lookup uses only the Sandbox GET endpoint, exactly one encoded reference and ShopId', async t => {
  const http = t.mock.method(globalThis, 'fetch', async () => Response.json({ code: 200, data: order() }));
  const result = await adapter({ ghnBaseUrl: `${sandbox}/` }).findBooking(reference);
  assert.equal(http.mock.callCount(), 1);
  const [url, init] = http.mock.calls[0].arguments;
  assert.equal(String(url), `${sandbox}/shiip/public-api/v2/shipping-order/detail-by-client-code?client_order_code=TEST+%2F%C4%91%C6%A1n%2B%26%3F%3D%23`);
  assert.equal(new URL(String(url)).searchParams.get('client_order_code'), reference);
  assert.equal(init?.method, 'GET');
  assert.equal(init?.redirect, 'error');
  assert.equal(init?.body, undefined);
  const headers = new Headers(init?.headers);
  assert.equal(headers.get('Token'), settings.ghnToken);
  assert.equal(headers.get('ShopId'), settings.ghnShopId);
  assert.deepEqual(result, { status: 'SUCCESS', carrierReference: reference, carrierTrackingCode: 'TEST01', rawStatus: 'ready_to_pick',
    confirmedShippingFeeVnd: null, confirmedTotalFeeVnd: null, errorCode: null });
});

test('lookup cannot confirm an order with a different reference or shop', async t => {
  const http = t.mock.method(globalThis, 'fetch', async () => new Response());
  for (const mismatch of [{ client_order_code: 'OTHER' }, { client_order_code: `${reference} ` }, { shop_id: 456 }]) {
    http.mock.mockImplementation(async () => Response.json({ code: 200, data: order(mismatch) }));
    const result = await adapter().findBooking(reference);
    assert.equal(result.status, 'UNKNOWN');
    assert.equal(result.errorCode, 'BOOKING_LOOKUP_REFERENCE_MISMATCH');
    assert.equal(result.carrierTrackingCode, null);
    assert.equal(result.carrierReference, reference);
  }
  assert.equal(http.mock.callCount(), 3);
});

test('missing or malformed lookup evidence leaves the booking UNKNOWN', async t => {
  const http = t.mock.method(globalThis, 'fetch', async () => new Response());
  const replies = [
    () => new Response('invalid JSON'),
    () => Response.json({ code: 200, data: [order()] }),
    () => Response.json({ code: 200, data: order({ client_order_code: undefined }) }),
    () => Response.json({ code: 200, data: order({ order_code: undefined }) }),
    () => Response.json({ code: 200, data: order({ order_code: 123 }) }),
    () => Response.json({ code: 200, data: order({ order_code: '  ' }) }),
    () => Response.json({ code: 200, data: order({ order_code: 'TEST01\n' }) }),
  ];
  for (const response of replies) {
    http.mock.mockImplementation(async () => response());
    const result = await adapter().findBooking(reference);
    assert.equal(result.status, 'UNKNOWN');
    assert.equal(result.errorCode, 'BOOKING_INVALID_RESPONSE');
    assert.equal(result.carrierReference, reference);
  }
  assert.equal(http.mock.callCount(), replies.length);
});

test('not found, carrier access errors and contradictory HTTP replies cannot confirm absence or creation', async t => {
  const http = t.mock.method(globalThis, 'fetch', async () => new Response());
  const replies = [
    { status: 400, body: { code: 400, message: 'Đơn hàng không tồn tại', data: null }, error: 'BOOKING_LOOKUP_NOT_FOUND' },
    { status: 400, body: { code: 400, code_message: 'CLIENT_NOT_OWNER_OF_SHOP', data: null }, error: 'CARRIER_LOOKUP_ACCESS_DENIED' },
    { status: 401, body: { code: 401, message: 'private carrier detail' }, error: 'CARRIER_LOOKUP_ACCESS_DENIED' },
    { status: 403, body: { code: 403, message: 'private carrier detail' }, error: 'CARRIER_LOOKUP_ACCESS_DENIED' },
    { status: 404, body: { code: 404 }, error: 'BOOKING_LOOKUP_UNCONFIRMED' },
    { status: 500, body: { code: 200, data: order() }, error: 'BOOKING_LOOKUP_UNCONFIRMED' },
    { status: 200, body: { code: 400, data: order() }, error: 'BOOKING_LOOKUP_UNCONFIRMED' },
  ];
  for (const reply of replies) {
    http.mock.mockImplementation(async () => Response.json(reply.body, { status: reply.status }));
    const result = await adapter().findBooking(reference);
    assert.equal(result.status, 'UNKNOWN');
    assert.equal(result.carrierTrackingCode, null);
    assert.equal(result.errorCode, reply.error);
    assert.equal(JSON.stringify(result).includes('private carrier detail'), false);
  }
  assert.equal(http.mock.callCount(), replies.length);
});

test('classifies the observed Sandbox client-code lookup reply without resolving the booking', () => {
  const body = { code: 400, data: null, message: 'Lỗi gọi API: corev2_tenant_order_detail_by_client_order_code - Đơn hàng không tồn tại' };
  const result = lookupBookingResult(400, body, reference, 123);
  assert.equal(result.status, 'UNKNOWN');
  assert.equal(result.errorCode, 'BOOKING_LOOKUP_NOT_FOUND');
  assert.equal(result.carrierTrackingCode, null);
  assert.equal(result.carrierReference, reference);

  for (const [httpStatus, reply] of [
    [500, body],
    [400, { ...body, data: order() }],
    [400, { ...body, code_message: 'SERVER_ERROR_COMMON' }],
    [400, { ...body, message: `Unrecognized failure: ${body.message}` }],
  ] as const) {
    const unconfirmed = lookupBookingResult(httpStatus, reply, reference, 123);
    assert.equal(unconfirmed.status, 'UNKNOWN');
    assert.equal(unconfirmed.errorCode, 'BOOKING_LOOKUP_UNCONFIRMED');
  }
});

test('timeout and network failure preserve the reference and each call GET once', async t => {
  const http = t.mock.method(globalThis, 'fetch', async (_url: Parameters<typeof fetch>[0], init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      const guard = setTimeout(() => reject(new Error('test guard')), 500);
      init?.signal?.addEventListener('abort', () => { clearTimeout(guard); reject(new Error('aborted')); }, { once: true });
    }));
  const ghn = adapter({ carrierRequestTimeoutMs: 15 });
  const timedOut = await ghn.findBooking(reference);
  assert.equal(timedOut.status, 'UNKNOWN');
  assert.equal(timedOut.errorCode, 'CARRIER_TIMEOUT');
  assert.equal(timedOut.carrierReference, reference);
  assert.equal(http.mock.callCount(), 1);

  http.mock.mockImplementation(async () => { throw new TypeError('test network failure'); });
  const network = await ghn.findBooking(reference);
  assert.equal(network.status, 'UNKNOWN');
  assert.equal(network.errorCode, 'CARRIER_NETWORK_ERROR');
  assert.equal(network.carrierReference, reference);
  assert.deepEqual(http.mock.calls.map(call => call.arguments[1]?.method), ['GET', 'GET']);
});

test('non-Sandbox URLs, malformed credentials and invalid saved references stop before HTTP', async t => {
  const http = t.mock.method(globalThis, 'fetch', async () => new Response());
  for (const overrides of [{ ghnBaseUrl: 'https://online-gateway.ghn.vn' }, { ghnBaseUrl: `${sandbox}/other` },
    { ghnBaseUrl: `${sandbox}.example.invalid` }, { ghnToken: '' }, { ghnToken: 'invalid\ntoken' }, { ghnShopId: '0' }, { ghnShopId: '1.5' }]) {
    const result = await adapter(overrides).findBooking(reference);
    assert.equal(result.status, 'UNKNOWN');
    assert.equal(result.errorCode, 'CARRIER_CONFIG_ERROR');
    assert.equal(result.carrierReference, null);
  }
  for (const invalid of ['', ' ', 'A'.repeat(51), 'AB\u0000CD']) {
    const result = await adapter().findBooking(invalid);
    assert.equal(result.status, 'UNKNOWN');
    assert.equal(result.errorCode, 'BOOKING_INVALID_INPUT');
    assert.equal(result.carrierReference, null);
  }
  assert.equal(http.mock.callCount(), 0);
});
