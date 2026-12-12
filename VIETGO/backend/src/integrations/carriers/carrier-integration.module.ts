import { Module } from '@nestjs/common';
import { CarrierHttpClient } from './carrier-http.client.js';
import { GhnAdapter } from './ghn/ghn.adapter.js';
import { GhtkAdapter } from './ghtk/ghtk.adapter.js';
import { CarrierQuoteCatalog } from './quote-catalog.js';

@Module({
  providers: [CarrierHttpClient, CarrierQuoteCatalog, GhnAdapter, GhtkAdapter],
  exports: [CarrierHttpClient, CarrierQuoteCatalog, GhnAdapter, GhtkAdapter],
})
export class CarrierIntegrationModule {}
