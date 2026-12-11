import { Module } from '@nestjs/common';
import { CarrierIntegrationModule } from '../../integrations/carriers/carrier-integration.module.js';
import { ShipmentsService } from './application/shipments.service.js';
import { ShipmentsRepository } from './infrastructure/shipments.repository.js';
import { AdminShipmentsController, ShipmentsController } from './presentation/shipments.controller.js';

@Module({
  imports: [CarrierIntegrationModule],
  controllers: [ShipmentsController, AdminShipmentsController],
  providers: [ShipmentsRepository, ShipmentsService],
})
export class ShipmentsModule {}
