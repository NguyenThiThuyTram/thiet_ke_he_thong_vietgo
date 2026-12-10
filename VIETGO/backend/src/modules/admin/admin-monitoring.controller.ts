import { Controller, Get, Inject, Query } from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { ContractPipe, PageQuery } from '../complaints/presentation/contract-validation.js';
import { AdminMonitoringRepository } from './infrastructure/admin-monitoring.repository.js';

@Controller('admin')
@Roles('ADMIN')
export class AdminMonitoringController {
  constructor(@Inject(AdminMonitoringRepository) private readonly monitoring: AdminMonitoringRepository) {}

  @Get('shipments')
  shipments(@Query(new ContractPipe(PageQuery)) page: PageQuery) {
    return this.monitoring.shipments(page);
  }

  @Get('integration-issues')
  issues(@Query(new ContractPipe(PageQuery)) page: PageQuery) {
    return this.monitoring.issues(page);
  }
}
