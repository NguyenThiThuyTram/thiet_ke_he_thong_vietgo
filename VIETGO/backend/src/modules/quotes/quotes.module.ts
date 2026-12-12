import { Module } from '@nestjs/common';
import { CarrierIntegrationModule } from '../../integrations/carriers/carrier-integration.module.js';
import { QuotesController } from './quotes.controller.js';
import { QuotesService } from './quotes.service.js';

@Module({ imports: [CarrierIntegrationModule], controllers: [QuotesController], providers: [QuotesService], exports: [QuotesService] })
export class QuotesModule {}
