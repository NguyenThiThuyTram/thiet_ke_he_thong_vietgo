import { Controller, Get, Inject, Module } from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { AdminMonitoringModule } from '../admin/admin-monitoring.module.js';
import { AdminMonitoringRepository } from '../admin/infrastructure/admin-monitoring.repository.js';

@Controller('admin/dashboard')
@Roles('ADMIN')
class AdminDashboardController {
  constructor(@Inject(AdminMonitoringRepository) private readonly monitoring: AdminMonitoringRepository) {}

  @Get()
  summary() {
    return this.monitoring.dashboard();
  }
}

@Module({ imports: [AdminMonitoringModule], controllers: [AdminDashboardController] })
export class AdminDashboardModule {}
