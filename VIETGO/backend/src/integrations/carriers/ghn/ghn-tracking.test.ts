import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EnvService } from '../../../config/env.service.js';
import type { CarrierHttpClient } from '../carrier-http.client.js';
import type { CarrierQuoteCatalog } from '../quote-catalog.js';
import { GhnAdapter } from './ghn.adapter.js';

function adapter(order: Record<string, unknown>, requests: string[]) {
  const env = {
    ghnBaseUrl: 'https://dev-online-gateway.ghn.vn', ghnToken: 'test-token', ghnShopId: '123',
  } as EnvService;
  const http = {
    requestJson: async (url: string) => {
      requests.push(url);
      return { code: 200, data: order };
    },
  } as unknown as CarrierHttpClient;
  return new GhnAdapter(env, http, {} as CarrierQuoteCatalog);
}

test('reads the current GHN order status and its update time', async () => {
  const requests: string[] = [];
  const result = await adapter({
    order_code: 'GHN123', shop_id: 123, status: 'picked', updated_date: '2026-12-19T01:00:00Z',
  }, requests).getTracking('GHN123');
  assert.equal(result.rawStatus, 'picked');
  assert.equal(result.events[0].eventTime, '2026-12-19T01:00:00.000Z');
  assert.match(requests[0], /shipping-order\/detail\?order_code=GHN123$/);
});

test('rejects a different order or shop', async () => {
  await assert.rejects(adapter({ order_code: 'OTHER', shop_id: 123, status: 'picked' }, []).getTracking('GHN123'));
  await assert.rejects(adapter({ order_code: 'GHN123', shop_id: 456, status: 'picked' }, []).getTracking('GHN123'));
});
