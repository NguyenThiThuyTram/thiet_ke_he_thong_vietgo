import { Module } from '@nestjs/common';
import { AdminMonitoringController } from './admin-monitoring.controller.js';
import { AdminMonitoringRepository } from './infrastructure/admin-monitoring.repository.js';

@Module({
  controllers: [AdminMonitoringController],
  providers: [AdminMonitoringRepository],
  exports: [AdminMonitoringRepository],
})
export class AdminMonitoringModule {}
