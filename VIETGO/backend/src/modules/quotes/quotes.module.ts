import { Module } from '@nestjs/common';
import { CarrierIntegrationModule } from '../../integrations/carriers/carrier-integration.module.js';
import { QuotesController } from './quotes.controller.js';
import { QuotesService } from './quotes.service.js';
import { QuoteAddressPolicy } from './catalog/quote-address-policy.js';

@Module({ imports: [CarrierIntegrationModule], controllers: [QuotesController], providers: [QuotesService, QuoteAddressPolicy], exports: [QuotesService] })
export class QuotesModule {}
