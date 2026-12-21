import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EnvService } from '../../../config/env.service.js';
import type { CarrierHttpClient } from '../carrier-http.client.js';
import type { CarrierQuoteCatalog } from '../quote-catalog.js';
import { GhtkAdapter } from './ghtk.adapter.js';

function adapterFor(payload: unknown) {
  let requested = '';
  const env = { ghtkBaseUrl: 'https://services.giaohangtietkiem.vn', ghtkToken: 'test-token' } as EnvService;
  const http = { requestJson: async (url: string) => { requested = url; return payload; } } as unknown as CarrierHttpClient;
  return { adapter: new GhtkAdapter(env, http, {} as CarrierQuoteCatalog), requested: () => requested };
}

test('reads the matching GHTK order and preserves the raw status and time', async () => {
  const state = adapterFor({ success: true, order: { label_id: 'S1.A1.123', status: '4', modified: '2026-12-20 09:30:00' } });
  const result = await state.adapter.getTracking('S1.A1.123');
  assert.equal(state.requested(), 'https://services.giaohangtietkiem.vn/services/shipment/v2/S1.A1.123');
  assert.equal(result.events[0].rawStatus, '4');
  assert.equal(result.events[0].eventTime, '2026-12-20T02:30:00.000Z');
});

test('rejects mismatched or unsuccessful GHTK responses', async () => {
  for (const payload of [{ success: false }, { success: true, order: { label_id: 'other', status: '5' } }]) {
    await assert.rejects(adapterFor(payload).adapter.getTracking('S1.A1.123'));
  }
});
