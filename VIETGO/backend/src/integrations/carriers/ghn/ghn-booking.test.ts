import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';
import { Logger } from '@nestjs/common';
import type { EnvService } from '../../../config/env.service.js';
import { CarrierHttpClient } from '../carrier-http.client.js';
import type { NormalizedBookingRequest } from '../interfaces/carrier-adapter.js';
import { CarrierQuoteCatalog, validateCatalog, type QuoteCatalog } from '../quote-catalog.js';
import { GhnAdapter } from './ghn.adapter.js';

const sandbox = 'https://dev-online-gateway.ghn.vn';
const createUrl = `${sandbox}/shiip/public-api/v2/shipping-order/create`;
const env = { ghnBaseUrl: sandbox, ghnToken: 'synthetic-test-token', ghnShopId: '123', ghnSandboxBookingEnabled: true,
  carrierRequestTimeoutMs: 500 } as EnvService;

function booking(): NormalizedBookingRequest {
  return {
    bookingKey: '550e8400-e29b-41d4-a716-446655440000', rateId: '1', serviceCode: 'GHN-TYPE-2', carrierReference: 'prior-reference',
    snapshot: {
      sender: { name: 'Người gửi', phone: '0000000001', address: 'Địa chỉ gửi', provinceCode: 'P1', wardCode: 'W1' },
      receiver: { name: 'Người nhận', phone: '0000000002', address: 'Địa chỉ nhận', provinceCode: 'P2', wardCode: 'W2' },
      payer: 'RECEIVER', codAmountVnd: '285000',
      parcel: { description: 'Áo thun', weightGrams: 600, lengthCm: 24.5, widthCm: 20, heightCm: 8, declaredValueVnd: '300000',
        items: [{ name: 'Áo thun size M', quantity: 2 }] },
    },
  };
}

function catalog(): QuoteCatalog {
  return {
    version: 1,
    addresses: [
      { provinceCode: 'P1', wardCode: 'W1', provinceName: 'Tỉnh mới', wardName: 'Phường mới', evidence: 'TEST ONLY', ghn: { wardId: 101 } },
      { provinceCode: 'P2', wardCode: 'W2', provinceName: 'Tỉnh cũ', wardName: 'Phường cũ', districtName: 'Quận cũ',
        evidence: 'TEST ONLY', ghn: { districtId: 202, wardCode: 'LEGACY-W2' } },
    ],
    services: [
      { carrier: 'GHN', serviceCode: 'GHN-TYPE-2', serviceName: 'Synthetic type 2', serviceTypeId: 2, evidence: 'TEST ONLY' },
      { carrier: 'GHN', serviceCode: 'GHN-TYPE-5', serviceName: 'Synthetic type 5', serviceTypeId: 5, evidence: 'TEST ONLY' },
    ],
  };
}

function adapter(config: QuoteCatalog = catalog(), overrides: Partial<EnvService> = {}): GhnAdapter {
  const settings = { ...env, ...overrides } as EnvService;
  const verified = new CarrierQuoteCatalog(settings);
  verified.load = () => validateCatalog(config);
  return new GhnAdapter(settings, new CarrierHttpClient(settings), verified);
}

function created(eta?: string) {
  return Response.json({ code: 200, message: 'Success', data: {
    order_code: 'TEST01', fee: { main_service: 20900 }, total_fee: 22000, expected_delivery_time: eta,
  } });
}

test('create maps contacts, mixed address models, items, COD and the selected GHN service', async t => {
  const http = t.mock.method(globalThis, 'fetch', async () => created('2033-05-06T17:00:00+07:00'));
  const input = booking();
  const result = await adapter(catalog(), { ghnBaseUrl: `${sandbox}/` }).createBooking(input);

  assert.equal(http.mock.callCount(), 1);
  const [url, init] = http.mock.calls[0].arguments;
  const headers = new Headers(init?.headers);
  assert.equal(url, createUrl);
  assert.equal(init?.method, 'POST');
  assert.equal(init?.redirect, 'error');
  assert.equal(headers.get('Token'), env.ghnToken);
  assert.equal(headers.get('ShopId'), env.ghnShopId);
  assert.equal(headers.get('Content-Type'), 'application/json');
  assert.deepEqual(JSON.parse(String(init?.body)), {
    from_name: 'Người gửi', from_phone: '0000000001', from_address: 'Địa chỉ gửi, Phường mới, Tỉnh mới',
    from_ward_name: 'Phường mới', from_province_name: 'Tỉnh mới', is_new_from_address: true,
    to_name: 'Người nhận', to_phone: '0000000002', to_address: 'Địa chỉ nhận, Phường cũ, Quận cũ, Tỉnh cũ',
    to_ward_name: 'Phường cũ', to_province_name: 'Tỉnh cũ', to_district_name: 'Quận cũ', is_new_to_address: false,
    client_order_code: input.bookingKey, service_type_id: 2, payment_type_id: 2, required_note: 'KHONGCHOXEMHANG',
    weight: 600, length: 25, width: 20, height: 8, cod_amount: 285000, insurance_value: 300000,
    content: 'Áo thun', items: [{ name: 'Áo thun size M', quantity: 2 }],
  });
  assert.deepEqual(result, {
    status: 'SUCCESS', carrierTrackingCode: 'TEST01', carrierReference: input.bookingKey,
    confirmedShippingFeeVnd: '20900', confirmedTotalFeeVnd: '22000', confirmedEtaExpectedAt: '2033-05-06T10:00:00.000Z',
    rawStatus: null, errorCode: null,
  });
});

test('missing or invalid GHN ETA does not downgrade a confirmed Create Order', async t => {
  for (const eta of [undefined, '0001-01-01T00:00:00Z', '2033-02-30T00:00:00Z', '2033-05-06T17:00:00']) {
    const http = t.mock.method(globalThis, 'fetch', async () => created(eta));
    const result = await adapter().createBooking(booking());
    assert.equal(result.status, 'SUCCESS');
    assert.equal(result.confirmedEtaExpectedAt, null);
    http.mock.restore();
  }
});

test('legacy pickup and new delivery map independently, with optional fields omitted', async t => {
  const http = t.mock.method(globalThis, 'fetch', async () => created());
  const input = booking();
  const { snapshot } = input;
  [snapshot.sender, snapshot.receiver] = [snapshot.receiver, snapshot.sender];
  snapshot.payer = 'SHOP';
  snapshot.codAmountVnd = '0';
  snapshot.parcel.declaredValueVnd = null;
  snapshot.parcel.items = [];
  assert.equal((await adapter().createBooking(input)).status, 'SUCCESS');

  const body = JSON.parse(String(http.mock.calls[0].arguments[1]?.body));
  assert.equal(body.is_new_from_address, false);
  assert.equal(body.from_district_name, 'Quận cũ');
  assert.equal(body.is_new_to_address, true);
  assert.equal(body.to_district_name, undefined);
  assert.equal(body.payment_type_id, 1);
  assert.equal(body.cod_amount, 0);
  assert.equal(body.insurance_value, undefined);
  assert.equal(body.items, undefined);
});

test('items alone satisfy the content requirement and the booking key is stable across explicit calls', async t => {
  const http = t.mock.method(globalThis, 'fetch', async () => created());
  const input = booking();
  input.snapshot.parcel.description = '';
  const ghn = adapter();
  for (let i = 0; i < 2; i++) assert.equal((await ghn.createBooking(input)).carrierTrackingCode, 'TEST01');
  assert.equal(http.mock.callCount(), 2);
  const bodies = http.mock.calls.map(call => JSON.parse(String(call.arguments[1]?.body)));
  assert.equal(bodies[0].content, undefined);
  assert.equal(bodies[0].client_order_code, input.bookingKey);
  assert.deepEqual(bodies[0], bodies[1]);
});

test('only documented GHN rejections are FAILED and raw messages are discarded', async t => {
  const http = t.mock.method(globalThis, 'fetch', async () => Response.json({
    code: 400, message: 'private details', data: null, code_message: 'PHONE_INVALID',
  }, { status: 400 }));
  const input = booking();
  assert.deepEqual(await adapter().createBooking(input), {
    status: 'FAILED', carrierTrackingCode: null, carrierReference: input.bookingKey,
    confirmedShippingFeeVnd: null, confirmedTotalFeeVnd: null, rawStatus: null, errorCode: 'PHONE_INVALID',
    apiDiagnostic: { httpStatus: 400, responseCode: 400 },
  });
  http.mock.mockImplementation(async () => Response.json({
    code: 400, message: 'calculate fee error: calculate service fee error: route not found service', data: null,
  }, { status: 400 }));
  assert.equal((await adapter().createBooking(input)).errorCode, 'ROUTE_NOT_FOUND_SERVICE');
  assert.equal(http.mock.callCount(), 2);
});

test('timeout and network error each send one attempt and preserve the reference for lookup', async t => {
  const http = t.mock.method(globalThis, 'fetch', async (_url: Parameters<typeof fetch>[0], init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
    const guard = setTimeout(() => reject(new Error('test guard')), 500);
    init?.signal?.addEventListener('abort', () => { clearTimeout(guard); reject(new Error('aborted')); }, { once: true });
  }));
  const input = booking();
  const ghn = adapter(catalog(), { carrierRequestTimeoutMs: 15 });
  const timeout = await ghn.createBooking(input);
  assert.equal(timeout.status, 'UNKNOWN');
  assert.equal(timeout.errorCode, 'CARRIER_TIMEOUT');
  assert.equal(timeout.carrierReference, input.bookingKey);
  assert.equal(http.mock.callCount(), 1);

  http.mock.mockImplementation(async () => { throw new TypeError('simulated lost connection'); });
  const network = await ghn.createBooking(input);
  assert.equal(network.status, 'UNKNOWN');
  assert.equal(network.errorCode, 'CARRIER_NETWORK_ERROR');
  assert.equal(network.carrierReference, input.bookingKey);
  assert.equal(http.mock.callCount(), 2);
});

test('malformed, conflicting, duplicate and server replies stay UNKNOWN', async t => {
  const input = booking();
  const cases = [
    () => new Response('not JSON'),
    () => new Response('<html>proxy error</html>', { status: 400 }),
    () => Response.json({ code: 200, data: [] }),
    () => Response.json({ code: 200, data: {} }),
    () => Response.json({ code: 200, data: { order_code: '  ' } }),
    () => Response.json({ code: 200, data: { order_code: 'TEST01\n' } }),
    () => Response.json({ code: 200, data: { order_code: 123 } }),
    () => Response.json({ code: 200, data: { order_code: 'A'.repeat(101) } }),
    () => Response.json({ code: 200, data: { order_code: 'TEST01' } }, { status: 201 }),
    () => Response.json({ code: 400, data: null, code_message: 'PHONE_INVALID' }),
    () => Response.json({ code: 400, data: { order_code: 'TEST01' }, code_message: 'PHONE_INVALID' }, { status: 400 }),
    () => Response.json({ code: 400, data: null, code_message: 'DUPLICATE_ORDER' }, { status: 400 }),
    () => Response.json({ code: 500, data: null, code_message: 'SERVER_ERROR_COMMON' }, { status: 500 }),
    () => Response.json({ code: 429, data: null }, { status: 429 }),
  ];
  const http = t.mock.method(globalThis, 'fetch', async () => created());
  for (const response of cases) {
    http.mock.mockImplementation(async () => response());
    const result = await adapter().createBooking(input);
    assert.equal(result.status, 'UNKNOWN');
    assert.equal(result.carrierTrackingCode, null);
    assert.equal(result.carrierReference, input.bookingKey);
  }
  assert.equal(http.mock.callCount(), cases.length);
});

test('confirmed order remains SUCCESS when optional fees are absent or invalid', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ code: 200, data: { order_code: 'TEST01', total_fee: -1 } }));
  const result = await adapter().createBooking(booking());
  assert.equal(result.status, 'SUCCESS');
  assert.equal(result.confirmedShippingFeeVnd, null);
  assert.equal(result.confirmedTotalFeeVnd, null);
});

test('production, lookalike origins and missing credentials are blocked before HTTP', async t => {
  const http = t.mock.method(globalThis, 'fetch', async () => created());
  const configurations = [
    { ghnSandboxBookingEnabled: false },
    { ghnBaseUrl: 'https://online-gateway.ghn.vn' },
    { ghnBaseUrl: `${sandbox}.example.invalid` },
    { ghnBaseUrl: `${sandbox}/other-path` },
    { ghnBaseUrl: '' },
    { ghnToken: '' },
    { ghnToken: 'malformed\ntoken' },
    { ghnShopId: '0' },
  ];
  for (const configuration of configurations) {
    const result = await adapter(catalog(), configuration).createBooking(booking());
    assert.equal(result.status, 'UNKNOWN');
    assert.equal(result.errorCode, 'CARRIER_CONFIG_ERROR');
    assert.equal(result.carrierReference, null);
  }
  assert.equal(http.mock.callCount(), 0);
});

test('unverified addresses, missing legacy district and unsupported selected service never reach HTTP', async t => {
  const http = t.mock.method(globalThis, 'fetch', async () => created());
  const input = booking();
  const noAddress = { ...input, snapshot: { ...input.snapshot, receiver: { ...input.snapshot.receiver, wardCode: 'UNKNOWN' } } };
  const noDistrict = catalog();
  delete noDistrict.addresses[1].districtName;
  for (const result of [await adapter().createBooking(noAddress), await adapter(noDistrict).createBooking(input),
    await adapter().createBooking({ ...input, serviceCode: 'UNMAPPED' }), await adapter().createBooking({ ...input, serviceCode: 'GHN-TYPE-5' })]) {
    assert.equal(result.status, 'UNKNOWN');
    assert.equal(result.errorCode, 'BOOKING_MAPPING_ERROR');
    assert.equal(result.carrierReference, null);
  }
  assert.equal(http.mock.callCount(), 0);
});

test('out-of-contract key, missing dimensions and invalid monetary amounts never reach HTTP', async t => {
  const http = t.mock.method(globalThis, 'fetch', async () => created());
  const input = booking();
  const noLength = { ...input, snapshot: { ...input.snapshot, parcel: { ...input.snapshot.parcel, lengthCm: null } } };
  const excessiveCod = { ...input, snapshot: { ...input.snapshot, codAmountVnd: '50000001' } };
  const excessiveInsurance = { ...input, snapshot: { ...input.snapshot, parcel: { ...input.snapshot.parcel, declaredValueVnd: '5000001' } } };
  for (const invalid of [{ ...input, bookingKey: 'X'.repeat(51) }, { ...input, bookingKey: '' }, noLength, excessiveCod, excessiveInsurance]) {
    const result = await adapter().createBooking(invalid);
    assert.equal(result.status, 'UNKNOWN');
    assert.equal(result.errorCode, 'BOOKING_INVALID_INPUT');
    assert.equal(result.carrierReference, null);
  }
  assert.equal(http.mock.callCount(), 0);
});

test('create accepts GHN type 2 limits without inventing a return address or rounding down dimensions', async t => {
  const http = t.mock.method(globalThis, 'fetch', async () => created());
  const input = booking();
  input.bookingKey = 'X'.repeat(50);
  input.snapshot.codAmountVnd = '50000000';
  Object.assign(input.snapshot.parcel, { weightGrams: 19_999, lengthCm: 200, widthCm: 199.1, heightCm: 199.01, declaredValueVnd: '5000000' });
  assert.equal((await adapter().createBooking(input)).status, 'SUCCESS');
  const body = JSON.parse(String(http.mock.calls[0].arguments[1]?.body));
  assert.deepEqual([body.length, body.width, body.height, body.weight], [200, 200, 200, 19_999]);
  assert.equal(body.cod_amount, 50_000_000);
  assert.equal(body.insurance_value, 5_000_000);
  assert.equal(body.client_order_code, input.bookingKey);
  assert.equal(Object.keys(body).some(key => key.startsWith('return_') || key === 'is_new_return_address'), false);
});

test('invalid dimensions, weight, contacts and items stop before create HTTP', async t => {
  const http = t.mock.method(globalThis, 'fetch', async () => created());
  const invalidInputs: Array<(input: NormalizedBookingRequest) => void> = [
    input => { input.snapshot.parcel.widthCm = null; },
    input => { input.snapshot.parcel.heightCm = 0; },
    input => { input.snapshot.parcel.lengthCm = 200.01; },
    input => { input.snapshot.parcel.weightGrams = 20_000; },
    input => { input.snapshot.parcel.weightGrams = 500.5; },
    input => { input.snapshot.sender.name = ' '; },
    input => { input.snapshot.receiver.phone = ''; },
    input => { input.snapshot.receiver.address = 'x'.repeat(1024); },
    input => { input.snapshot.parcel.description = 'x'.repeat(2001); },
    input => { input.snapshot.parcel.items[0].name = 'x'.repeat(513); },
    input => { input.snapshot.parcel.items[0].quantity = 0; },
    input => { input.snapshot.parcel.description = ''; input.snapshot.parcel.items = []; },
  ];
  for (const change of invalidInputs) {
    const input = booking();
    change(input);
    const result = await adapter().createBooking(input);
    assert.equal(result.status, 'UNKNOWN');
    assert.equal(result.carrierReference, null);
  }
  assert.equal(http.mock.callCount(), 0);
});

test('create diagnostics record the HTTP envelope and known hints without logging request or response details', async t => {
  const input = booking();
  const token = 'synthetic-token-do-not-log';
  const shopId = '898765432109';
  const password = 'synthetic-password-do-not-log';
  const privateText = [token, shopId, password, input.snapshot.sender.address, input.snapshot.sender.phone, input.bookingKey];
  const log = t.mock.method(Logger.prototype, 'log', (_: unknown) => {});
  const http = t.mock.method(globalThis, 'fetch', async () => Response.json({
    code: '422',
    code_message: 'WARD_IS_INVALID',
    code_message_value: `invalid address ${privateText.join(' ')}`,
    message: `return address ${privateText.join(' ')}`,
    data: { order_code: 'PRIVATE-ORDER-CODE', client_order_code: input.bookingKey, fee: { secret: password },
      [token]: privateText, sender_phone: input.snapshot.sender.phone },
  }, { status: 422 }));

  const result = await adapter(catalog(), { ghnToken: token, ghnShopId: shopId }).createBooking(input);
  assert.equal(result.status, 'UNKNOWN');
  assert.equal(result.errorCode, 'WARD_IS_INVALID');
  assert.deepEqual(result.apiDiagnostic, { httpStatus: 422, responseCode: 422 });
  assert.equal(http.mock.callCount(), 1);
  assert.equal(log.mock.callCount(), 1);
  const entry = String(log.mock.calls[0].arguments[0]);
  const { elapsedMs, ...diagnostic } = JSON.parse(entry);
  assert.ok(Number.isSafeInteger(elapsedMs) && elapsedMs >= 0);
  assert.deepEqual(diagnostic, {
    event: 'GHN_CREATE_ORDER_RESPONSE', httpStatus: 422, bodyType: 'object', code: '422', code_message: 'WARD_IS_INVALID',
    code_message_value: 'invalid address', message: 'return address',
    data: { type: 'object', fields: { order_code: 'string', client_order_code: 'string', fee: 'object' }, otherFieldCount: 2 },
    bookingStatus: 'UNKNOWN', bookingErrorCode: 'WARD_IS_INVALID',
  });
  for (const privateValue of [...privateText, 'PRIVATE-ORDER-CODE', 'sender_phone']) {
    assert.equal(entry.includes(privateValue), false);
  }
});

test('create diagnostics retain status on malformed JSON and keep arbitrary carrier strings out', async t => {
  const log = t.mock.method(Logger.prototype, 'log', (_: unknown) => {});
  const http = t.mock.method(globalThis, 'fetch', async () => new Response('synthetic private HTML', { status: 502 }));
  const ghn = adapter();
  const malformed = await ghn.createBooking(booking());
  assert.equal(malformed.status, 'UNKNOWN');
  assert.equal(malformed.errorCode, 'GHN_HTTP_502');
  assert.deepEqual(malformed.apiDiagnostic, { httpStatus: 502, responseCode: null });
  const malformedEntry = String(log.mock.calls[0].arguments[0]);
  const malformedDiagnostic = JSON.parse(malformedEntry);
  assert.equal(malformedDiagnostic.httpStatus, 502);
  assert.equal(malformedDiagnostic.transportError, 'INVALID_RESPONSE');
  assert.deepEqual(malformedDiagnostic.data, { type: 'missing' });
  assert.equal(malformedEntry.includes('synthetic private HTML'), false);

  http.mock.mockImplementation(async () => Response.json({ code: 400, code_message: 'synthetic-test-token',
    code_message_value: { account: env.ghnShopId }, message: 'an unrecognized message', data: null }, { status: 400 }));
  const unknown = await ghn.createBooking(booking());
  assert.equal(unknown.errorCode, 'GHN_HTTP_400');
  assert.deepEqual(unknown.apiDiagnostic, { httpStatus: 400, responseCode: 400 });
  const unknownDiagnostic = JSON.parse(String(log.mock.calls[1].arguments[0]));
  assert.equal(unknownDiagnostic.code_message, '[redacted]');
  assert.equal(unknownDiagnostic.code_message_value, '[redacted]');
  assert.equal(unknownDiagnostic.message, '[redacted]');
  assert.deepEqual(unknownDiagnostic.data, { type: 'null' });
  assert.equal(log.mock.callCount(), 2);
});

test('receiver ward response keeps UNKNOWN and can be traced to the shipment without exposing the booking key', async t => {
  const log = t.mock.method(Logger.prototype, 'log', (_: unknown) => {});
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    code: 400, code_message: 'RECEIVER_WARD_BLOCKED', data: null,
    code_message_value: 'Phường/xã người nhận không hỗ trợ nhận hàng. Hãy chọn lại địa chỉ thử nghiệm.',
    message: 'GHN chưa hỗ trợ giao hàng tới phường thử nghiệm. Thời gian mở lại chưa xác định.',
  }, { status: 400 }));

  const input = booking();
  const prepared = adapter().prepareBooking(input);
  assert.equal(prepared.kind, 'ready');
  const result = await prepared.dispatch('22');
  assert.equal(result.status, 'UNKNOWN');
  assert.equal(result.errorCode, 'RECEIVER_WARD_BLOCKED');
  assert.deepEqual(result.apiDiagnostic, { httpStatus: 400, responseCode: 400 });
  const entry = String(log.mock.calls[0].arguments[0]);
  const diagnostic = JSON.parse(entry);
  assert.equal(diagnostic.shipmentId, '22');
  assert.equal(diagnostic.code_message, 'RECEIVER_WARD_BLOCKED');
  assert.equal(diagnostic.message, 'chưa hỗ trợ giao hàng | chưa xác định');
  assert.equal(diagnostic.code_message_value, 'phường/xã người nhận | không hỗ trợ nhận hàng');
  assert.equal(entry.includes('phường thử nghiệm'), false);
  assert.equal(entry.includes(input.bookingKey), false);
});
