import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { ContractPipe, dbId, invalid } from '../../common/pipes/contract-validation.js';
import { AdminMonitoringRepository } from './infrastructure/admin-monitoring.repository.js';

import { ShipmentQuery, IssueQuery } from './monitoring.dto.js';

@Controller('admin')
@Roles('ADMIN')
export class AdminMonitoringController {
  constructor(@Inject(AdminMonitoringRepository) private readonly monitoring: AdminMonitoringRepository) {}

  @Get('shipments')
  shipments(@Query(new ContractPipe(ShipmentQuery)) page: ShipmentQuery) {
    return this.monitoring.shipments(page);
  }

  @Get('shipments/:shipmentId/monitoring')
  @Reflect.metadata('design:paramtypes', [String])
  context(@Param('shipmentId') id: string) {
    return this.monitoring.context(dbId(id, 'shipmentId'));
  }

  @Get('integration-issues')
  issues(@Query(new ContractPipe(IssueQuery)) page: IssueQuery) {
    if (page.from && page.to && page.from > page.to) throw invalid('to', 'Ngày kết thúc phải từ ngày bắt đầu');
    return this.monitoring.issues(page);
  }
}
