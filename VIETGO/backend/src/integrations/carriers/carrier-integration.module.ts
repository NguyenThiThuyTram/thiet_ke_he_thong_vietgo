import { Module } from '@nestjs/common';
import { EnvService } from '../../config/env.service.js';
import { DemoCarrierAdapter } from './demo-carrier.adapter.js';
import { CarrierHttpClient } from './carrier-http.client.js';
import { GhnAdapter } from './ghn/ghn.adapter.js';
import { GhtkAdapter } from './ghtk/ghtk.adapter.js';
import { CarrierQuoteCatalog } from './quote-catalog.js';

@Module({
  providers: [
    CarrierHttpClient,
    CarrierQuoteCatalog,
    {
      provide: GhnAdapter,
      inject: [EnvService, CarrierHttpClient, CarrierQuoteCatalog],
      useFactory: (env: EnvService, http: CarrierHttpClient, catalog: CarrierQuoteCatalog) =>
        env.carrierMode === 'demo' ? new DemoCarrierAdapter('GHN') : new GhnAdapter(env, http, catalog),
    },
    {
      provide: GhtkAdapter,
      inject: [EnvService, CarrierHttpClient, CarrierQuoteCatalog],
      useFactory: (env: EnvService, http: CarrierHttpClient, catalog: CarrierQuoteCatalog) =>
        env.carrierMode === 'demo' ? new DemoCarrierAdapter('GHTK') : new GhtkAdapter(env, http, catalog),
    },
  ],
  exports: [CarrierHttpClient, CarrierQuoteCatalog, GhnAdapter, GhtkAdapter],
})
export class CarrierIntegrationModule {}
