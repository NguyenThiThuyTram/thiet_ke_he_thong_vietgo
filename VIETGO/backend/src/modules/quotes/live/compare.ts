import 'reflect-metadata';
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { EnvService } from '../../../config/env.service.js';
import { CarrierHttpClient, CarrierTransportError } from '../../../integrations/carriers/carrier-http.client.js';
import { CarrierQuoteCatalog } from '../../../integrations/carriers/quote-catalog.js';
import { GhnAdapter } from '../../../integrations/carriers/ghn/ghn.adapter.js';
import { GhtkAdapter } from '../../../integrations/carriers/ghtk/ghtk.adapter.js';
import type { NormalizedRateRequest } from '../../../integrations/carriers/interfaces/carrier-adapter.js';
import { QuoteInputDto } from '../quote-input.dto.js';

// Run from backend: node --import tsx src/modules/quotes/live/compare.ts <local-input.json>
// Quotes only: no Booking call, no persistence, no invented JWT. HTTP persistence probe is separate.
try {
  if (!process.argv[2]) throw new Error();
  const input = plainToInstance(QuoteInputDto, JSON.parse(readFileSync(process.argv[2], 'utf8')));
  if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) throw new Error();
  const request: NormalizedRateRequest = { sender: input.sender, receiver: input.receiver, payer: input.payer, codAmountVnd: input.codAmount,
    parcel: { description: input.parcel.description ?? '', weightGrams: input.parcel.weightGrams, lengthCm: input.parcel.lengthCm ?? null,
      widthCm: input.parcel.widthCm ?? null, heightCm: input.parcel.heightCm ?? null, declaredValueVnd: input.parcel.declaredValue ?? null,
      items: (input.parcel.items ?? []).map(i => ({ name: i.name, quantity: i.quantity })) } };
  const env = new EnvService();
  class TraceClient extends CarrierHttpClient {
    override async requestJson<T>(url: string, init: RequestInit = {}): Promise<T> {
      const began = Date.now(), path = new URL(url).pathname;
      try {
        const data = await super.requestJson<T>(url, init);
        console.log(JSON.stringify({ type: 'carrier-read', path, method: init.method ?? 'GET', startedAt: new Date(began).toISOString(), elapsedMs: Date.now() - began, transport: 'HTTP_2XX' }));
        return data;
      } catch (error) {
        console.log(JSON.stringify({ type: 'carrier-read', path, elapsedMs: Date.now() - began, httpStatus: error instanceof CarrierTransportError ? error.status : undefined,
          transport: error instanceof CarrierTransportError ? error.kind : 'FAILED' }));
        throw error;
      }
    }
  }
  const http = new TraceClient(env), catalog = new CarrierQuoteCatalog(env);
  // Force mapping validation before any network request.
  catalog.load();
  const adapters = [new GhnAdapter(env, http, catalog), new GhtkAdapter(env, http, catalog)];
  await Promise.all(adapters.map(async adapter => {
    const r = await adapter.getRates(request);
    console.log(JSON.stringify({ type: 'normalized-quote', carrier: adapter.carrier, source: 'configured-carrier-api', ...r }));
    if (r.status !== 'SUCCESS' || !r.rates.some(rate => rate.available && rate.totalFeeVnd !== null)) process.exitCode = 2;
  }));
} catch { console.error('Live comparison not executed: provide valid local QuoteInput, backend configuration and verified quote catalog. No raw input/error logged.'); process.exitCode = 2; }
