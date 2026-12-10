import { Module } from '@nestjs/common';
import { CarrierHttpClient } from './carrier-http.client.js';
import { GhnAdapter } from './ghn/ghn.adapter.js';
import { GhtkAdapter } from './ghtk/ghtk.adapter.js';

@Module({
  providers: [CarrierHttpClient, GhnAdapter, GhtkAdapter],
  exports: [CarrierHttpClient, GhnAdapter, GhtkAdapter],
})
export class CarrierIntegrationModule {}
